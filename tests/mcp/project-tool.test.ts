// MCP project tool: the same owner-pinned verification as `rewa project`, over stdio.
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "..", "..");
const TSX = pathToFileURL(createRequire(join(ROOT, "package.json")).resolve("tsx")).href;
const ready = spawnSync("go", ["version"]).status === 0 && existsSync(join(ROOT, "examples/second/.cache/es-toolkit/src/math/mean.ts"));
const runsDir = mkdtempSync(join(tmpdir(), "rewa mcp project "));
const pin = (f: string) => createHash("sha256").update(readFileSync(join(ROOT, f))).digest("hex");

async function connect(approve: boolean) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ["--import", TSX, join(ROOT, "src", "mcp", "main.ts"), "--runs-dir", runsDir, ...(approve ? ["--approve"] : [])],
    cwd: ROOT, stderr: "pipe",
  });
  const c = new Client({ name: "project-tool", version: "0.0.0" });
  await c.connect(transport);
  return c;
}
let client: Client;
const call = async (args: Record<string, unknown>, c = client) =>
  (await c.callTool({ name: "project", arguments: args })).structuredContent as Record<string, unknown>;

beforeAll(async () => { client = await connect(true); }, 60_000);
afterAll(async () => { await client?.close(); rmSync(runsDir, { recursive: true, force: true, maxRetries: 3 }); });

describe("project over MCP", () => {
  it("publishes manifest and sha256 as required fields", async () => {
    const t = (await client.listTools()).tools.find(x => x.name === "project")!;
    expect(t.inputSchema.required).toEqual(["manifest", "sha256"]);
    expect((t.inputSchema as { additionalProperties?: unknown }).additionalProperties).toBe(false);
  });

  it.skipIf(!ready)("fails the regression manifest on mean([]) and passes the correct one after a rerun", async () => {
    const bad = "examples/second/project-regression.json";
    expect(await call({ manifest: bad, sha256: pin(bad) })).toMatchObject({ status: "ok", decision: "failed", exitCode: 1 });
    const good = "examples/second/project-correct.json";
    const r = await call({ manifest: good, sha256: pin(good) });
    expect(r).toMatchObject({ status: "ok", decision: "passed", exitCode: 0 });
    expect((r.contracts as { verified: boolean }[]).every(c => c.verified)).toBe(true);
  }, 300_000);

  it("treats a digest that differs from the owner's pin as a usage error", async () => {
    expect(await call({ manifest: "examples/second/project-correct.json", sha256: "0".repeat(64) }))
      .toMatchObject({ status: "ok", decision: "usage", exitCode: 2 });
  });

  it("rejects unknown fields, malformed digests and manifests outside the workspace", async () => {
    expect(await call({ manifest: "examples/second/project-correct.json", sha256: "0".repeat(64), only: "sum" })).toMatchObject({ status: "invalid arguments" });
    expect(await call({ manifest: "examples/second/project-correct.json", sha256: "ABC" })).toMatchObject({ status: "invalid arguments" });
    const outside = join(runsDir, "outside.json");
    writeFileSync(outside, "{}");
    expect(await call({ manifest: outside, sha256: "0".repeat(64) })).toMatchObject({ status: "denied" });
  });

  it("requires --approve", async () => {
    const plain = await connect(false);
    try {
      expect(await call({ manifest: "examples/second/project-correct.json", sha256: "0".repeat(64) }, plain)).toMatchObject({ status: "approval required" });
    } finally {
      await plain.close();
    }
  }, 60_000);
});
