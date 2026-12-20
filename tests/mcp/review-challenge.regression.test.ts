// Regression for the independent examination finding "MCP silently drops
// challenge": the review tool published additionalProperties=false, accepted a
// challenge field anyway, ignored it and returned passed with reviewerCases 0,
// while the CLI with the same file failed. The server now rejects unknown fields
// and supports challenge inside the workspace with the CLI's validation.
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "..", "..");
// The server and CLI start in a temporary project, so load tsx by absolute URL.
const TSX = pathToFileURL(createRequire(join(ROOT, "package.json")).resolve("tsx")).href;
const go = spawnSync("go", ["version"]).status === 0;
const work = mkdtempSync(join(tmpdir(), "rewa mcp challenge "));
const project = join(work, "project");
const runsDir = join(work, "runs");
const PRIVATE = "ZZ<&";

function port(name: string, inject: string) {
  const dir = join(project, name);
  mkdirSync(dir, { recursive: true });
  const good = readFileSync(join(ROOT, "review/escape/good/escape.go"), "utf8");
  writeFileSync(join(dir, "escape.go"), good.replace("return htmlEscapes", inject + "\n\treturn htmlEscapes"));
}

async function connect(approve: boolean) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ["--import", TSX, join(ROOT, "src", "mcp", "main.ts"), "--runs-dir", runsDir, ...(approve ? ["--approve"] : [])],
    cwd: project,
    stderr: "pipe",
    env: { ...process.env } as Record<string, string>,
  });
  const client = new Client({ name: "challenge-regression", version: "0.0.0" });
  await client.connect(transport);
  return client;
}

let client: Client;
const call = async (args: Record<string, unknown>, c = client) =>
  (await c.callTool({ name: "review", arguments: args })).structuredContent as Record<string, unknown>;

beforeAll(async () => {
  mkdirSync(join(project, "cases"), { recursive: true });
  for (const target of ["rust", "python"]) {
    cpSync(join(ROOT, "review", "escape", target, "good"), join(project, target), { recursive: true });
  }
  cpSync(join(ROOT, "review/integer/cargo/good"), join(project, "crate"), {recursive:true});
  cpSync(join(ROOT, "review/float/rust/good"), join(project, "float"), {recursive:true});
  port("onlyextra", `if value == ${JSON.stringify(PRIVATE)} { return value }`);
  cpSync(join(ROOT, "review/escape/good"), join(project, "good"), { recursive: true });
  writeFileSync(join(project, "cases", "private.json"), JSON.stringify([{ op: "escape", value: PRIVATE }]));
  writeFileSync(join(project, "cases", "empty.json"), "[]");
  writeFileSync(join(project, "cases", "wrong-op.json"), JSON.stringify([{ op: "format", value: "0" }]));
  writeFileSync(join(project, "cases", "broken.json"), "[{");
  writeFileSync(join(work, "outside.json"), JSON.stringify([{ op: "escape", value: PRIVATE }]));
  client = await connect(true);
}, 60_000);

afterAll(async () => {
  await client?.close();
  rmSync(work, { recursive: true, force: true, maxRetries: 3 });
});

describe("review over MCP never narrows the reviewer's scope", () => {
  it("publishes challenge in the schema and keeps additionalProperties false", async () => {
    const { tools } = await client.listTools();
    const review = tools.find(t => t.name === "review")!;
    expect(Object.keys(review.inputSchema.properties ?? {})).toEqual(expect.arrayContaining(["challenge", "schedule"]));
    expect((review.inputSchema as { additionalProperties?: unknown }).additionalProperties).toBe(false);
  });

  it.skipIf(!go)("replays an explicit schedule passed over MCP", async () => {
    const args = {suite:"escape", candidate:"good", schedule:"full"};
    const result = await call(args);
    expect(result).toMatchObject({decision:"passed",coverage:{scheduleMode:"full"},replay:{arguments:args}});
    const replay = result.replay as {arguments: Record<string, unknown>};
    expect(await call(replay.arguments)).toMatchObject({decision:"passed",verified:true,coverage:{scheduleMode:"full"}});
    expect(await call({...replay.arguments,schedule:"short"})).toMatchObject({status:"invalid arguments"});
  }, 120000);

  it.skipIf(spawnSync("rustc", ["--version"]).status !== 0)("exposes the float suite over MCP", async () => {
    const result = await call({suite:"float", target:"rust", candidate:"float", input:"nan", sessions:0, randomCalls:0});
    expect(result).toMatchObject({decision:"passed", extra:{expected:["nan","",""], actual:["nan","",""]}});
  }, 60000);

  it("rejects misspelt and unsupported fields instead of ignoring them", async () => {
    for (const field of ["challange", "sequences", "runsDir", "inputs"]) {
      const r = await call({ suite: "escape", candidate: "onlyextra", [field]: "cases/private.json" });
      expect(r).toMatchObject({ status: "invalid arguments", errors: [{ field }] });
      expect(r.decision).toBeUndefined();
    }
  });

  it("rejects a missing candidate before running anything", async () => {
    expect(await call({ suite: "escape", challenge: "cases/private.json" })).toMatchObject({ status: "invalid arguments" });
  });

  it.skipIf(!go)("fails a candidate that differs only on the challenge row, like the CLI on the same data", async () => {
    const mcp = await call({ suite: "escape", candidate: "onlyextra", challenge: "cases/private.json" });
    expect(mcp).toMatchObject({ status: "ok", decision: "failed", exitCode: 1, reviewerCases: 1, failures: 1, witness: { value: PRIVATE } });
    const cli = spawnSync(process.execPath, ["--import", TSX, join(ROOT, "src", "rewa-cli.ts"), "review", "--suite", "escape",
      "--candidate", "onlyextra", "--challenge", "cases/private.json", "--runs-dir", runsDir, "--json"], { cwd: project, encoding: "utf8" });
    expect(cli.status).toBe(1);
    expect(JSON.parse(cli.stdout)).toMatchObject({ decision: "failed", reviewerCases: 1, failures: 1, checked: mcp.checked });
    // The same candidate passes the public rows. The challenge is what finds it.
    expect(await call({ suite: "escape", candidate: "onlyextra" })).toMatchObject({ decision: "passed", reviewerCases: 0 });
  }, 120_000);

  it.skipIf(!go)("treats empty, malformed and wrong-operation challenges as usage errors", async () => {
    for (const file of ["cases/empty.json", "cases/wrong-op.json", "cases/broken.json"]) {
      expect(await call({ suite: "escape", candidate: "good", challenge: file }))
        .toMatchObject({ status: "ok", decision: "usage", exitCode: 2, failure: { kind: "invalid-input" } });
    }
  }, 60_000);

  it("reports a missing challenge file and denies one outside the workspace", async () => {
    expect(await call({ suite: "escape", candidate: "good", challenge: "cases/nope.json" })).toMatchObject({ status: "not found" });
    expect(await call({ suite: "escape", candidate: "good", challenge: join(work, "outside.json") })).toMatchObject({ status: "denied", ruleId: "MCP-REVIEW-PATH" });
  });

  it.skipIf(!go)("binds the receipt to the challenge", async () => {
    const r = await call({ suite: "escape", candidate: "good", challenge: "cases/private.json" });
    expect(r).toMatchObject({ decision: "passed", reviewerCases: 1 });
    const again = r.replay as { tool: string; arguments: Record<string, unknown> };
    expect(again.arguments).toMatchObject({ challenge: "cases/private.json", verify: r.receipt });
    expect(await call(again.arguments)).toMatchObject({ decision: "passed", verified: true });
    expect(await call({ suite: "escape", candidate: "good", verify: r.receipt })).toMatchObject({ decision: "invalid", exitCode: 4 });
  }, 120_000);

  for (const target of ["rust", "python"]) {
    const exe = target === "rust" ? "rustc" : process.platform === "win32" ? "python" : "python3";
    it.skipIf(spawnSync(exe, ["--version"]).status !== 0)("replays " + target + " with the same target and reviewer cases", async () => {
      const args = { suite:"escape", target, candidate:target, challenge:"cases/private.json", sessions:1, randomCalls:8 };
      const r = await call(args);
      expect(r).toMatchObject({target, decision:"passed", reviewerCases:1});
      const replay = r.replay as { arguments: Record<string,unknown> };
      expect(replay.arguments).toMatchObject({...args, verify:r.receipt});
      expect(await call(replay.arguments)).toMatchObject({verified:true, exitCode:0});
    });
  }

  it.skipIf(spawnSync("cargo", ["-V"]).status !== 0)("reviews locked modules and binds CLI-equivalent inputs to MCP replay", async () => {
    const args = { suite:"integer", target:"cargo", candidate:"crate", sessions:2, input:"-9223372036854775808:-2", randomCalls:12 };
    const result = await call(args);
    expect(result).toMatchObject({status:"ok",decision:"passed",extra:{actual:["9223372036854775808","",""]}});
    const replay = result.replay as { arguments: Record<string,unknown> };
    expect(replay.arguments).toMatchObject({...args, verify:result.receipt});
    expect(await call(replay.arguments)).toMatchObject({exitCode:0,verified:true});
    expect(await call({...replay.arguments,input:"-4:6"})).toMatchObject({exitCode:4});
    expect(await call({...args,candidate:"../outside"})).toMatchObject({status:"denied"});
  },120000);

  it("requires --approve and ignores an approval field in the arguments", async () => {
    const plain = await connect(false);
    try {
      const r = await call({ suite: "escape", candidate: "good", challenge: "cases/private.json", approve: true }, plain);
      expect(r).toMatchObject({ status: "approval required" });
      expect(r.decision).toBeUndefined();
    } finally {
      await plain.close();
    }
  }, 60_000);
});
