/**
 * Guard tool path boundary at the handler level. `handleCall` runs the same
 * guard handler as stdio `tools/call`, and the candidate snapshot is read
 * before any review runs, so these path decisions need no Go toolchain.
 * The alias case asserts the path decision only, never a review result.
 */
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type TwinportMcp, createTwinportMcp } from "../../src/mcp/server.js";

const escapeGo = "package port\n\nfunc Escape(value string) string { return value }\n";
const link = (target: string, path: string) =>
  symlinkSync(target, path, process.platform === "win32" ? "junction" : "dir");

let work: string;
let project: string;
let outside: string;
let mcp: TwinportMcp;

function open(cwd: string): void {
  mcp = createTwinportMcp({ approved: true, runsDir: join(work, "runs"), cwd, keyValues: [], log: () => {} });
}

async function call(args: unknown): Promise<Record<string, unknown>> {
  return (await mcp.handleCall("guard", args)).structuredContent as Record<string, unknown>;
}

const decision = (body: Record<string, unknown>) => ({ status: body.status, ruleId: body.ruleId, reason: body.reason });

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), "twinport-mcp-guard-"));
  project = join(work, "project");
  outside = join(work, "outside");
  mkdirSync(join(project, "bad"), { recursive: true });
  writeFileSync(join(project, "bad", "escape.go"), escapeGo);
  mkdirSync(outside);
  writeFileSync(join(outside, "escape.go"), escapeGo);
});

afterEach(async () => {
  await mcp?.close();
  rmSync(work, { recursive: true, force: true, maxRetries: 3 });
});

describe("guard tool path boundary", () => {
  it("reads a guard candidate inside a working directory reached through a junction", { timeout: 120_000 }, async () => {
    const alias = join(work, "alias");
    link(project, alias);
    open(alias);
    const body = await call({ candidate: "bad", suite: "escape", pool: "port" });
    const outcome = decision(body);
    expect(outcome, JSON.stringify(outcome)).not.toMatchObject({ status: "denied" });
  });

  it("denies a guard candidate outside the working directory", async () => {
    open(project);
    const body = await call({ candidate: outside, suite: "escape", pool: "port" });
    expect(body).toMatchObject({ status: "denied", ruleId: "MCP-REVIEW-PATH" });
  });

  it("denies a guard candidate that links to an outside directory", async () => {
    open(project);
    link(outside, join(project, "linked"));
    const linked = await call({ candidate: "linked", suite: "escape", pool: "port" });
    expect(linked).toMatchObject({ status: "denied", ruleId: "MCP-REVIEW-PATH" });
  });

  it("denies an outside file linked inside the guard candidate", async ctx => {
    open(project);
    mkdirSync(join(project, "leaky"));
    writeFileSync(join(project, "leaky", "escape.go"), escapeGo);
    try {
      symlinkSync(join(outside, "escape.go"), join(project, "leaky", "leak.go"), "file");
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (process.platform !== "win32" || (code !== "EPERM" && code !== "EACCES")) throw error;
      ctx.skip(); // Windows without the symbolic link privilege; reported as skipped.
      return;
    }
    const leaky = await call({ candidate: "leaky", suite: "escape", pool: "port" });
    expect(leaky).toMatchObject({ status: "denied", ruleId: "MCP-REVIEW-PATH" });
  });
});
