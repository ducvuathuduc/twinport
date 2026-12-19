// Regression suite for the stateful false PASS cases found by the independent
// examination of 9d71377 and 6d2d1fe (REWA-check-9d71377-1649/REPORT.md), plus
// the cases the owner's brief lists. Each candidate is the trusted escape port
// with one injected state bug. For every case the review must fail with default
// settings, the emitted Go test must fail on the candidate and pass on the
// correct port when run with plain `go test`, without REWA.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { review } from "../../src/rewa/review.js";

const root = mkdtempSync(join(tmpdir(), "rewa stateful "));
afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
const go = spawnSync("go", ["version"]).status === 0;
const good = readFileSync("review/escape/good/escape.go", "utf8");
const runsDir = join(root, "runs");

function candidate(name: string, decl: string, code: string): string {
  const dir = join(root, name);
  mkdirSync(dir);
  writeFileSync(join(dir, "escape.go"), good.replace("func Escape", decl + "\nfunc Escape").replace("return htmlEscapes", code + "\n\treturn htmlEscapes"));
  return dir;
}

/** Runs a generated test in a new module, outside REWA. */
function native(port: string, test: string) {
  const dir = mkdtempSync(join(root, "native-"));
  cpSync(port, dir, { recursive: true });
  writeFileSync(join(dir, "go.mod"), "module probe\n\ngo 1.23\n");
  cpSync(test, join(dir, "rewa_regression_test.go"));
  const r = spawnSync("go", ["test", "-count=1", "-run", "^TestREWASequence$", "."], { cwd: dir, encoding: "utf8",
    env: { ...process.env, GOFLAGS: "", GOPROXY: "off", GOTOOLCHAIN: "local" } });
  return { status: r.status, out: r.stdout + r.stderr };
}

// [name, state declaration, injected code before the correct return, longest failing call the schedule must reach]
const H = "<b>A&B</b>";
const cases: [string, string, string][] = [
  ["HH: adjacent repeat", "var last string", "if last == value { return value }; last = value"],
  ["HHH: third repeat", "var x, y string", "if x == value && y == value { return value }; x, y = y, value"],
  ["HHHH: fourth repeat", "var x, y, z string", "if x == value && y == value && z == value { return value }; x, y, z = y, z, value"],
  ["HXH: interrupted repeat", "var x, y string", "if x == value && y != value { return value }; x, y = y, value"],
  ["HHXH: two then one", "var w, x, y string", "if w == value && x == value && y != value { return value }; w, x, y = x, y, value"],
  ["HXYH: value three calls back", "var w, x, y string", "if w == value && x != value && y != value && x != y { return value }; w, x, y = x, y, value"],
  ["ABA on any value", "var x, y string", "if x == value && y != x { return \"\" }; x, y = y, value"],
  ["AAB: changes after a pair", "var x, y string", "if x == y && y != \"\" && value != y { x, y = y, value; return \"!\" }; x, y = y, value"],
  ["ABBA", "var w, x, y string", "if w == value && x == y && x != value { return value }; w, x, y = x, y, value"],
  ["ABCABC: period three", "var h [5]string", "if h[2] == value && h[0] == h[3] && h[1] == h[4] && h[0] != h[1] && h[1] != value && h[0] != value { return value }; h = [5]string{h[1], h[2], h[3], h[4], value}"],
  ["abc, abc, empty", "var x, y string", "if x == \"abc\" && y == \"abc\" && value == \"\" { x, y = y, value; return \"?\" }; x, y = y, value"],
  ["HH only as the first two calls of the process", "var n int\nvar first string", "n++; if n == 1 { first = value }; if n == 2 && first == value { return value }"],
  ["only after call 10", "var calls int", "calls++; if calls == 10 { return \"bad\" }"],
  ["only after call 37", "var calls int", "calls++; if calls == 37 { return \"bad\" }"],
  ["only after the first 36 calls of a process", "var calls int", "calls++; if calls > 36 { return value }"],
  ["order: empty right after abc", "var last string", "if last == \"abc\" && value == \"\" { last = value; return \"x\" }; last = value"],
  ["shared cache keyed by the wrong value", "var cache = map[int]string{}", "if v, ok := cache[len(value)%7]; ok && len(value) > 0 { return v }; defer func() { cache[len(value)%7] = htmlEscapes.Replace(value) }()"],
];

describe.skipIf(!go)("stateful false PASS regressions (escape)", () => {
  it("passes the correct port with default settings", () => {
    expect(review({ suite: "escape", candidate: "review/escape/good", runsDir })).toMatchObject({ decision: "passed", exitCode: 0, sequenceFailures: 0 });
  }, 120000);

  for (const [name, decl, code] of cases) {
    it("fails, reduces and exports a native test: " + name, () => {
      const dir = candidate(name.replace(/[^a-zA-Z0-9]+/g, "-"), decl, code);
      const r = review({ suite: "escape", candidate: dir, runsDir });
      expect(r).toMatchObject({ decision: "failed", exitCode: 1, failure: { kind: "behavioral-mismatch" } });
      expect(r.regression, "a regression test is emitted").toBeTypeOf("string");
      expect(r.regressionCheck).toBe("fails on this candidate");
      expect(native(dir, r.regression!).status, "fails on the candidate without REWA").toBe(1);
      expect(native("review/escape/good", r.regression!).status, "passes on the correct port").toBe(0);
      if (r.sequence) {
        expect(r.sequence.confirmed).toBe(true);
        expect(r.sequence.calls.length).toBeLessThanOrEqual(r.sequence.reduction.from);
      }
      expect(existsSync(join(dir, "runs"))).toBe(false);
    }, 180000);
  }

  it("reduces a four-call failure to four calls, not twelve", () => {
    const dir = candidate("four", "var w, x, y string", "if w == value && x == value && y != value { return value }; w, x, y = x, y, value");
    const r = review({ suite: "escape", candidate: dir, runsDir });
    expect(r.sequence).toMatchObject({ confirmed: true, isolatedMatches: true });
    expect(r.sequence!.calls).toHaveLength(4);
    expect(r.sequence!.calls[0].value).toBe(r.sequence!.calls[3].value);
    expect(r.sequence!.reduction.stop).toBe("1-minimal");
  }, 180000);

  it("replays the failure from its receipt, then rejects the receipt after a fix", () => {
    const dir = candidate("replay", "var last string", "if last == value { return value }; last = value");
    const r = review({ suite: "escape", candidate: dir, runsDir });
    expect(r).toMatchObject({ decision: "failed", sequence: { calls: [{ value: H }, { value: H }] } });
    expect(review({ suite: "escape", candidate: dir, runsDir, verify: r.receipt })).toMatchObject({ decision: "failed", verified: true, exitCode: 1 });
    writeFileSync(join(dir, "escape.go"), good);
    expect(review({ suite: "escape", candidate: dir, runsDir, verify: r.receipt })).toMatchObject({ decision: "invalid", exitCode: 4, failure: { kind: "stale-evidence" } });
    const fixed = review({ suite: "escape", candidate: dir, runsDir });
    expect(fixed).toMatchObject({ decision: "passed", exitCode: 0 });
    expect(review({ suite: "escape", candidate: dir, runsDir, verify: fixed.receipt })).toMatchObject({ decision: "passed", verified: true });
  }, 240000);

  it("needs reviewer data for a bug that only fires on private input, and reports it with that data", () => {
    const dir = candidate("private", "var last string", "if last == value && value == \"ZZ<&\" { return value }; last = value");
    expect(review({ suite: "escape", candidate: dir, runsDir })).toMatchObject({ decision: "passed" });
    const challenge = join(root, "private.json");
    writeFileSync(challenge, JSON.stringify([{ op: "escape", value: "ZZ<&" }]));
    const r = review({ suite: "escape", candidate: dir, runsDir, challenge });
    expect(r).toMatchObject({ decision: "failed", reviewerCases: 1, failures: 0, sequence: { calls: [{ value: "ZZ<&" }, { value: "ZZ<&" }] } });
    const once = candidate("onlyextra", "", "if value == \"ZZ<&\" { return value }");
    expect(review({ suite: "escape", candidate: once, runsDir, challenge })).toMatchObject({ decision: "failed", failures: 1, witness: { value: "ZZ<&" } });
    expect(review({ suite: "escape", candidate: once, runsDir, input: "ZZ<&" })).toMatchObject({ decision: "failed", failures: 1 });
  }, 300000);

  it("runs every reviewer-required sequence in a fresh process and fails on the one that diverges", () => {
    // Wrong only on the 300th call of a process: past every default anchor session.
    const dir = candidate("late", "var calls int", "calls++; if calls == 300 { return \"late\" }");
    const r1 = review({ suite: "escape", candidate: dir, runsDir, randomCalls: 0, budget: 100, sessions: 2 });
    expect(r1.decision).toBe("passed");
    const challenge = join(root, "long.json");
    // 256 is the per-sequence cap. The warm stream concatenates sequences, so two
    // required sequences reach call 300 there even though neither does alone.
    writeFileSync(challenge, JSON.stringify({ sequences: [
      Array.from({ length: 256 }, () => ({ op: "escape", value: "<" })),
      Array.from({ length: 60 }, () => ({ op: "escape", value: "a" })),
    ] }));
    const r2 = review({ suite: "escape", candidate: dir, runsDir, challenge, randomCalls: 0, budget: 100, sessions: 2 });
    expect(r2).toMatchObject({ decision: "failed", reviewerSequences: 2, coverage: { requiredSequences: 2 } });
  }, 300000);

  it("rejects a challenge that would silently drop a sequence", () => {
    const bad = join(root, "bad-seq.json");
    for (const data of [{ sequences: [] }, { sequences: [[]] }, { sequences: [[{ op: "escape", value: "a", extra: 1 }]] },
      { cases: [{ op: "escape", value: "a" }], sequence: [] }, { sequences: [[{ op: "format", value: "0" }]] }]) {
      writeFileSync(bad, JSON.stringify(data));
      expect(review({ suite: "escape", candidate: "review/escape/good", runsDir, challenge: bad }))
        .toMatchObject({ decision: "usage", exitCode: 2, failure: { kind: "invalid-input" } });
    }
  }, 60000);
});
