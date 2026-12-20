import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { expect, it } from "vitest";

const root = resolve(__dirname, "../..");
const env = process.env as Record<string, string>;
const tsx = pathToFileURL(createRequire(join(root, "package.json")).resolve("tsx")).href;
const hasGo = spawnSync("go", ["version"], {windowsHide: true}).status === 0;

it.skipIf(!hasGo)("scores trusted Go candidates through CLI and MCP and retains the same stored candidate", async () => {
  const work = mkdtempSync(join(tmpdir(), "rewa-guard-entrypoints-"));
  const cwd = join(work, "project"), runs = join(work, "runs");
  const store = join(runs, "repair-guard", "port");
  mkdirSync(join(cwd, "good"), {recursive: true});
  mkdirSync(join(cwd, "bad"));
  const good = readFileSync(join(root, "review/escape/good/escape.go"));
  const bad = Buffer.from('package port\nfunc Escape(value string) string { return value }\n');
  writeFileSync(join(cwd, "good", "escape.go"), good);
  writeFileSync(join(cwd, "bad", "escape.go"), bad);
  const invoke = (name: string) => spawnSync(process.execPath,
    ["--import", "tsx", join(root, "src/rewa-cli.ts"), "guard", "accept", join(cwd, name), "--suite", "escape", "--store", store],
    {cwd: root, env, encoding: "utf8", timeout: 25000, windowsHide: true});
  const connect = async (approve: boolean) => {
    const client = new Client({name: "guard-test", version: "1.0.0"});
    await client.connect(new StdioClientTransport({
      command: process.execPath, args: ["--import", tsx,
        join(root, "src/mcp/rewa-mcp.ts"), "--runs-dir", runs, ...(approve ? ["--approve"] : [])],
      cwd, env, stderr: "pipe",
    }));
    return client;
  };
  const call = (client: Client, candidate: string) => client.callTool({
    name: "guard", arguments: {candidate, suite: "escape", pool: "port"},
  });
  let client: Client | undefined;
  try {
    const accepted = invoke("good");
    expect(accepted.status, accepted.stderr + accepted.stdout).toBe(0);
    const baseline = JSON.parse(accepted.stdout).best;
    client = await connect(false);
    const blocked = await call(client, "bad");
    expect(blocked.structuredContent).toMatchObject({status: "approval required"});
    await client.close();

    client = await connect(true);
    const rejected = await call(client, "bad");
    expect(rejected.structuredContent).toMatchObject({
      status: "ok", accepted: false, best: {digest: baseline.digest}, reason: expect.stringMatching(/regressed/),
    });
    const tied = invoke("good");
    expect(tied.status, tied.stderr + tied.stdout).toBe(0);
    expect(JSON.parse(tied.stdout)).toMatchObject({accepted: true, best: {digest: baseline.digest}});
    expect(readFileSync(join(baseline.path, "escape.go"))).toEqual(good);
  } finally {
    await client?.close();
    rmSync(work, {recursive: true, force: true, maxRetries: 3});
  }
}, 60000);
