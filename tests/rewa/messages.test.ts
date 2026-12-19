import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fileSha256 } from "../../src/rewa/digest.js";
import { REWA } from "../../src/product.js";
import { REWA_COMMANDS, run } from "../../src/toolkit-cli.js";

const root = mkdtempSync(join(tmpdir(), "rewa-messages-"));
const source = join(root, "source");
const runsDir = join(root, "runs");
const unit = "label.js#label";
const id = "LABEL-ERROR-001";
let sequence = 0;
let sourceCommit: string;
let trace: string;

function git(...args: string[]): string {
  const result = spawnSync("git", args, { cwd: source, encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.error?.message ?? result.stderr);
  return result.stdout.trim();
}

async function cli(...args: string[]) {
  let stdout = "";
  let stderr = "";
  const code = await run([...args, "--runs-dir", runsDir], {
    out: (value) => { stdout += value; },
    err: (value) => { stderr += value; },
  }, REWA, undefined, {
    commands: REWA_COMMANDS,
    context: { cwd: root, runsDir, newRunId: () => `messages-${++sequence}` },
  });
  return { code, stdout, stderr };
}

beforeAll(async () => {
  mkdirSync(source);
  writeFileSync(join(source, "label.js"), `/** @param {string} value */
export function label(value) {
  if (value === "") throw new RangeError("Label is required");
  return value.trim();
}
`);
  const fixture = join(root, "inputs.jsonl");
  writeFileSync(fixture, '{"origin":"real","args":[{"t":"str","v":""}]}\n{"origin":"real","args":[{"t":"str","v":" Hi "}]}\n');
  git("init", "--quiet");
  git("add", "label.js");
  git("-c", "user.name=REWA Test", "-c", "user.email=rewa@example.invalid", "-c", "core.hooksPath=.git", "commit", "--quiet", "-m", "Source");
  sourceCommit = git("rev-parse", "HEAD");
  const recorded = await cli("record", "--pair", "javascript->typescript", "--unit", unit, "--repo", source, "--fixture", fixture, "--budget", "0", "--approve");
  expect(recorded.code, recorded.stderr || recorded.stdout).toBe(0);
  trace = /^trace: (.+)$/m.exec(recorded.stdout)?.[1] ?? "";
  expect(trace).not.toBe("");
}, 60_000);

afterAll(() => rmSync(root, { recursive: true, force: true }));

function inputs(
  throwStatement: string,
  messages: "exact" | "ignore",
  errorMap: "pair-default" | { source: string; target: string }[] = "pair-default",
) {
  const candidate = join(root, `candidate-${++sequence}`);
  mkdirSync(candidate);
  writeFileSync(join(candidate, "label.ts"), `export function label(value: string): string {
  if (value === "") ${throwStatement}
  return value.trim();
}
`);
  const contract = join(root, `contract-${sequence}.json`);
  writeFileSync(contract, JSON.stringify({
    schema: "rewa.contract/1",
    id: "message-parity",
    version: 1,
    job: "port",
    owner: { name: "REWA Test", may: [] },
    source: { repo: source, commit: sourceCommit, language: "javascript" },
    target: { language: "typescript", toolchain: { name: "tsc", min: "5" } },
    replaceSource: true,
    env: { zones: ["UTC"], locales: ["en-US"], clock: "fixed:2026-12-19T00:00:00Z", seed: 1 },
    policy: {
      id: "message-parity",
      version: 1,
      setOn: "2026-12-19",
      numeric: { mode: "exact", nanEqualsNan: true, signedZero: true, typeTagObservable: true },
      errorMap,
      messages,
      rationale: "The public error text is a required behavior.",
    },
    obligations: [{
      id,
      criticality: "required",
      surface: "function",
      entry: unit,
      observe: ["return.value", "throw.class", "throw.message"],
      oracle: { kind: "trace", path: trace, sha256: fileSha256(trace) },
      check: "replay",
    }],
    exclude: [],
    deltas: [],
  }));
  return { candidate, contract };
}

describe("replaying exact error messages", () => {
  it.each([
    ['throw new RangeError("Label is required");', 0, "passed"],
    ['throw new RangeError("Label is required.");', 1, "failed"],
    ['throw new TypeError("Label is required");', 1, "failed"],
    ['return "";', 1, "failed"],
  ] as const)("replays the source with %s", async (statement, exit, status) => {
    const { contract, candidate } = inputs(statement, "exact");
    const checked = await cli("check", "--contract", contract, "--candidate", candidate, "--json");
    expect(checked.code, checked.stderr || checked.stdout).toBe(exit);
    const result = JSON.parse(checked.stdout);
    const obligation = result.obligations[0];
    expect(obligation).toMatchObject({ id, status });
    expect(obligation.passed).toBeGreaterThan(0);
    expect(obligation.passed + obligation.failed).toBe(obligation.cases);
    if (exit === 0) expect(obligation.failed).toBe(0);
    else expect(obligation.failed).toBeGreaterThan(0);
    if (statement.includes("required.")) {
      expect(result.witnesses[0]).toMatchObject({
        expected: { kind: "throw", error: { kind: "RangeError", message: "Label is required" } },
        actual: { kind: "throw", error: { kind: "RangeError", message: "Label is required." } },
      });
    }
    const verified = await cli("verify", "--receipt", join(root, result.receipt), "--contract", contract, "--candidate", candidate, "--json");
    expect(verified.code, verified.stderr || verified.stdout).toBe(exit);
    expect(JSON.parse(verified.stdout).decision).toBe(status);
  }, 60_000);

  it("requires exact comparison when the obligation observes the error message", async () => {
    const { contract, candidate } = inputs('throw new RangeError("Label is required.");', "ignore");
    const checked = await cli("check", "--contract", contract, "--candidate", candidate, "--json");
    expect(checked.code, checked.stderr || checked.stdout).toBe(3);
    const result = JSON.parse(checked.stdout);
    expect(result.obligations[0]).toMatchObject({ id, status: "incomplete", reasons: ["refused"] });
  }, 60_000);

  it("still enforces the message for a contract-mapped error class", async () => {
    const { contract, candidate } = inputs(
      'throw new TypeError("Label is required.");',
      "exact",
      [{ source: "RangeError", target: "TypeError" }],
    );
    const checked = await cli("check", "--contract", contract, "--candidate", candidate, "--json");
    expect(checked.code, checked.stderr || checked.stdout).toBe(1);
    expect(JSON.parse(checked.stdout).witnesses[0]).toMatchObject({
      class: "port-behavior",
      expected: { error: { message: "Label is required" } },
      actual: { error: { message: "Label is required." } },
    });
  }, 60_000);
});
