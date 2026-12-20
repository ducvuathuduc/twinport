import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { expect, test, vi } from "vitest";
import { checkHook, hookOutput, hookTargets } from "../../src/setup/hooks.js";

test("review hooks ignore edits outside port and use a short schedule after a port edit", () => {
  const project = resolve("dummy");
  const review = vi.fn(() => ({ decision: "failed" }));
  expect(checkHook("post-edit", { tool_input: { file_path: "notes.txt" } }, project, review)).toBeUndefined();
  expect(checkHook("post-edit", { file_path: "port-other/example.go" }, project, review)).toBeUndefined();
  expect(review).not.toHaveBeenCalled();
  expect(checkHook("post-edit", { tool_input: { file_path: "port/example.go" } }, project, review)).toContain("REWA failed");
  expect(review).toHaveBeenCalledWith(expect.arrayContaining(["--budget", "12"]));
  expect(checkHook("post-edit", {
    tool_name: "apply_patch", tool_input: "*** Begin Patch\n*** Update File: port/example.go\n*** End Patch",
  }, project, review)).toContain("REWA failed");
});

test("the stop hook requires a passing review and a successful receipt replay", () => {
  const project = resolve("dummy");
  const review = vi.fn()
    .mockReturnValueOnce({ decision: "passed", receipt: "runs/test/receipt.json" })
    .mockReturnValueOnce({ decision: "passed", verified: true })
    .mockReturnValueOnce({ decision: "passed", receipt: "runs/test/receipt.json" })
    .mockReturnValueOnce({ decision: "invalid" })
    .mockReturnValueOnce({ decision: "passed" });
  expect(checkHook("stop", {}, project, review)).toBeUndefined();
  expect(review).toHaveBeenNthCalledWith(1, ["--schedule", "full"]);
  expect(review).toHaveBeenNthCalledWith(2, ["--schedule", "full", "--verify", "runs/test/receipt.json"]);
  expect(checkHook("stop", {}, project, review)).toContain("did not replay");
  expect(checkHook("stop", {}, project, review)).toContain("without a receipt");
});

test("configuration targets use the client protocol and preserve foreign hooks", () => {
  const root = mkdtempSync(join(tmpdir(), "rewa-hook-test-"));
  try {
    const cwd = join(root, "project test");
    const home = join(root, "isolated home");
    const env = { ...process.env, HOME: home, USERPROFILE: home };
    mkdirSync(home);
    mkdirSync(join(cwd, ".claude"), { recursive: true });
    const file = join(cwd, ".claude", "settings.local.json");
    const existing = '{"permissions":{"allow":["Read"]}}\n';
    writeFileSync(file, existing);
    const cli = resolve("dist/rewa-cli.js");
    const invoke = (args: string[], expected: number) => {
      const result = spawnSync(process.execPath, [cli, ...args], { cwd, env, encoding: "utf8" });
      expect(result.status, result.stdout + result.stderr).toBe(expected);
    };
    const install = ["setup", "--agent", "claude-code", "--hook-suite", "escape"];
    invoke(install, 0);
    const config = JSON.parse(readFileSync(file, "utf8"));
    expect(config.permissions).toEqual({ allow: ["Read"] });
    const launch = config.hooks.PostToolUse[0].hooks[0];
    const review = spawnSync(launch.command, launch.args, { cwd, env, input: '{"tool_input":{"file_path":"abc.txt"}}', encoding: "utf8", timeout: 10000 });
    expect(review.status, review.stderr + review.stdout).toBe(0);
    invoke(["setup", "--uninstall"], 0);
    expect(readFileSync(file, "utf8")).toBe(existing);
    const foreign = '{"hooks":{"Stop":[{"hooks":[{"type":"command","command":"my-hook"}]}]}}\n';
    writeFileSync(file, foreign);
    invoke(install, 1);
    expect(readFileSync(file, "utf8")).toBe(foreign);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }

  const ctx = { home: resolve("home"), cwd: resolve("project"), platform: process.platform, env: {} };
  expect(hookTargets(ctx, "codex", "escape")[0].file).toBe(join(ctx.cwd, ".codex", "hooks.json"));
  expect(hookTargets(ctx, "cursor", "escape")[0].file).toBe(join(ctx.cwd, ".cursor", "hooks.json"));
  expect(hookTargets(ctx, "gemini-cli", "escape")[0].file).toBe(join(ctx.cwd, ".gemini", "settings.json"));
  expect(hookTargets(ctx, "kiro", "escape")[0].file).toBe(join(ctx.cwd, ".kiro", "hooks", "rewa.json"));
  expect(JSON.parse(hookOutput("claude-code", "stop", "repair"))).toEqual({ decision: "block", reason: "repair" });
  expect(JSON.parse(hookOutput("codex", "stop", "repair"))).toEqual({ decision: "block", reason: "repair" });
  expect(JSON.parse(hookOutput("cursor", "stop", "repair"))).toEqual({ followup_message: "repair" });
  expect(JSON.parse(hookOutput("gemini-cli", "stop", "repair"))).toEqual({ decision: "deny", reason: "repair" });
  expect(hookOutput("kiro", "stop", "repair")).toBe("repair");
}, 20000);
