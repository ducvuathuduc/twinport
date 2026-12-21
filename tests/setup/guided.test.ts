import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { setupCommand } from "../../src/setup/commands.js";
import { REWA } from "../../src/product.js";
import { run } from "../../src/toolkit-cli.js";

const roots: string[] = [];

function fixture() {
  const home = mkdtempSync(join(tmpdir(), "rewa-guided-test-"));
  roots.push(home);
  const cwd = join(home, "project");
  mkdirSync(cwd);
  const env = { HOME: home, USERPROFILE: home, CODEX_HOME: join(home, ".codex") };
  const input = vi.fn<() => Promise<string | undefined>>();
  const close = vi.fn();
  const output: string[] = [];
  const prompt = { question: input, close };
  const cli = () => run(["setup"], { out: text => output.push(text), err: text => output.push(text) }, REWA, () => "test", {
    commands: [setupCommand], context: { cwd, env, services: { setupPrompt: prompt } },
  });
  return { home, cwd, env, input, close, output, cli };
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

test("guided setup previews multiple selected clients before it changes either", async () => {
  const box = fixture();
  const cursor = join(box.home, ".cursor", "mcp.json");
  const codex = join(box.home, ".codex", "config.toml");
  box.input.mockResolvedValueOnce("codex,cursor").mockImplementationOnce(async () => {
    expect(box.output.join("")).toContain(cursor);
    expect(box.output.join("")).toContain(codex);
    expect(existsSync(cursor)).toBe(false);
    expect(existsSync(codex)).toBe(false);
    return "yes";
  });
  expect(await box.cli()).toBe(0);
  expect(readFileSync(cursor, "utf8")).toContain('"rewa"');
  expect(readFileSync(codex, "utf8")).toContain('"rewa"');
  expect(box.output.join("")).toMatch(/Restart Codex CLI and Cursor.*\n/);
  expect(box.output.join("")).toContain("Use REWA to port");
  expect(box.output.join("")).toContain("Rewrite Anything");
  expect(box.output.join("")).toContain("▌ ▌");
  expect(box.close).toHaveBeenCalledOnce();
});

test("detected clients are selected by default and declining writes nothing", async () => {
  const box = fixture();
  const cursor = join(box.home, ".cursor", "mcp.json");
  const original = '{"keep":true}\n';
  mkdirSync(join(box.home, ".cursor"));
  writeFileSync(cursor, original);
  box.input.mockImplementationOnce(async () => {
    expect(box.output.join("")).not.toContain("Zed (zed)");
    return "more";
  }).mockImplementationOnce(async () => {
    expect(box.output.join("")).toContain("Zed (zed)");
    return "";
  }).mockResolvedValueOnce("");
  expect(await box.cli()).toBe(0);
  expect(box.output.join("")).toContain("1. Cursor (cursor) · detected");
  expect(box.output.join("")).toContain("Setup cancelled.");
  expect(readFileSync(cursor, "utf8")).toBe(original);
  expect(existsSync(join(box.home, ".rewa"))).toBe(false);
});

test("setup with redirected input prints script guidance and does not consume a response", () => {
  const box = fixture();
  const result = spawnSync(process.execPath, [resolve("dist/rewa-cli.js"), "setup"], {
    env: { ...process.env, ...box.env }, cwd: box.cwd, input: "cursor\nyes\n", encoding: "utf8", timeout: 10000,
  });
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain("rewa setup --agent codex");
  expect(result.stdout).not.toContain("Apply these changes?");
  expect(existsSync(join(box.home, ".cursor"))).toBe(false);
});
