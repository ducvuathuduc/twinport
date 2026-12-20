import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterAll, beforeAll, expect, it } from "vitest";

const root = resolve(__dirname, "..", "..");
const tsx = pathToFileURL(createRequire(join(root, "package.json")).resolve("tsx")).href;
const env = { ...process.env, RUSTUP_AUTO_INSTALL: "0" } as Record<string, string>;
const cargoAvailable = ["cargo", "rustc"].every(tool => spawnSync(tool, ["--version"], { env }).status === 0);
const work = mkdtempSync(join(tmpdir(), "rewa mcp workspace "));
const workspace = join(work, "workspace");
const runsDir = join(work, "runs");
const helper = join(workspace, "crates", "corelib", "src", "lib.rs");
const exact = "pub fn calculate(a: i128, b: i128) -> i128 { a * b + a }\n";
const wrapping = "pub fn calculate(a: i128, b: i128) -> i128 { (a as i64).wrapping_mul(b as i64).wrapping_add(a as i64) as i128 }\n";
const args = {
  suite: "integer",
  target: "cargo",
  candidate: "workspace",
  member: "frontend",
  input: "9223372036854775807:1",
  randomCalls: 0,
  sessions: 0,
};

function write(relativePath: string, contents: string) {
  writeFileSync(join(workspace, relativePath), contents);
}

async function connect(approved: boolean) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ["--import", tsx, join(root, "src", "mcp", "main.ts"), "--runs-dir", runsDir, ...(approved ? ["--approve"] : [])],
    cwd: work,
    env,
    stderr: "pipe",
  });
  const client = new Client({ name: "cargo-workspace-regression", version: "0.0.0" });
  await client.connect(transport);
  return client;
}

async function review(client: Client, params: Record<string, unknown>) {
  const result = await client.callTool({ name: "review", arguments: params }, undefined, { timeout: 120_000 });
  return result.structuredContent as Record<string, unknown>;
}

beforeAll(() => {
  for (const name of ["corelib", "frontend"]) {
    mkdirSync(join(workspace, "crates", name, "src"), { recursive: true });
    write(`crates/${name}/Cargo.toml`, `[package]\nname = "${name}"\nversion = "0.1.0"\nedition = "2021"\n` +
      (name === "frontend" ? '[dependencies]\ncorelib = { path = "../corelib" }\n' : ""));
  }
  write("Cargo.toml", '[workspace]\nmembers = ["crates/corelib", "crates/frontend"]\nresolver = "2"\n');
  writeFileSync(helper, exact);
  write("crates/frontend/src/lib.rs", `pub fn calculate(value: &str) -> String {
    let (left, right) = value.split_once(':').unwrap();
    corelib::calculate(left.parse().unwrap(), right.parse().unwrap()).to_string()
}
`);
  if (cargoAvailable) {
    const lock = spawnSync("cargo", ["generate-lockfile", "--offline"], {
      cwd: workspace,
      encoding: "utf8",
      env: { ...env, CARGO_HOME: join(work, "cargo-home") },
      timeout: 30_000,
    });
    expect(lock.status, lock.stderr).toBe(0);
  }
}, 35_000);

afterAll(() => rmSync(work, { recursive: true, force: true, maxRetries: 3 }));

it("requires startup approval before reviewing a workspace", async () => {
  const client = await connect(false);
  try {
    const result = await review(client, args);
    expect(result).toMatchObject({ status: "approval required" });
    expect(result.receipt).toBeUndefined();
  } finally {
    await client.close();
  }
}, 30_000);

it.skipIf(!cargoAvailable)("compares the selected Cargo member and invalidates a receipt when its sibling changes", async () => {
  const client = await connect(true);
  try {
    const { tools } = await client.listTools();
    expect(tools.find(tool => tool.name === "review")?.inputSchema.properties).toHaveProperty("member");
    const good = await review(client, args);
    expect(good).toMatchObject({
      status: "ok", decision: "passed", exitCode: 0, target: "cargo",
      extra: { actual: ["18446744073709551614", "", ""] },
    });
    const replay = good.replay as { tool: string; arguments: Record<string, unknown> };
    expect(replay).toMatchObject({ tool: "review", arguments: { ...args, verify: good.receipt } });
    expect(await review(client, replay.arguments)).toMatchObject({ decision: "passed", verified: true });

    writeFileSync(helper, wrapping);
    expect(await review(client, replay.arguments)).toMatchObject({
      decision: "invalid", exitCode: 4, failure: { kind: "stale-evidence" },
    });
    expect(await review(client, args)).toMatchObject({
      status: "ok", decision: "failed", exitCode: 1,
      failure: { kind: "behavioral-mismatch" },
      extra: { expected: ["18446744073709551614", "", ""], actual: ["-2", "", ""] },
      regressionCheck: "fails on this candidate",
    });
    expect(existsSync(join(workspace, "target"))).toBe(false);
  } finally {
    await client.close();
  }
}, 120_000);
