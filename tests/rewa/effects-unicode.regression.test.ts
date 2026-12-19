// Observation, side-effect, error-taxonomy and Unicode regressions for review.
// Before protocol 2 a candidate that printed on stdout broke the JSON protocol
// (incomplete), one that printed on stderr passed, and a panic looked like a
// toolchain problem. Each case here names the decision and the reason kind.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { review } from "../../src/rewa/review.js";

const root = mkdtempSync(join(tmpdir(), "rewa effects "));
afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
const go = spawnSync("go", ["version"]).status === 0;
const good = readFileSync("review/escape/good/escape.go", "utf8");
const runsDir = join(root, "runs");
let n = 0;
function port(code: string, imports = "", decl = ""): string {
  const dir = join(root, "p" + ++n);
  mkdirSync(dir);
  writeFileSync(join(dir, "escape.go"), good.replace('import "strings"', 'import (\n\t"strings"\n' + imports + "\n)")
    .replace("func Escape", decl + "\nfunc Escape").replace("return htmlEscapes", code + "\n\treturn htmlEscapes"));
  return dir;
}
const escape = (candidate: string, extra: Record<string, unknown> = {}) => review({ suite: "escape", candidate, runsDir, ...extra });

describe.skipIf(!go)("observations and side effects", () => {
  it("fails a candidate that prints on stdout, with the protocol intact", () => {
    const r = escape(port('fmt.Print("trace ")', '\t"fmt"'));
    expect(r).toMatchObject({ decision: "failed", exitCode: 1, failures: 0, failure: { kind: "side-effect" } });
    expect(r.sideEffects![0]).toMatchObject({ stream: "stdout", sample: expect.stringContaining("trace") });
  }, 120000);

  it("fails a candidate that prints on stderr with the builtin println", () => {
    const r = escape(port('println("debug")'));
    expect(r).toMatchObject({ decision: "failed", failure: { kind: "side-effect" } });
    expect(r.sideEffects![0].stream).toBe("stderr");
  }, 120000);

  it("records a recovered panic as a behavioral difference on that input", () => {
    const r = escape(port('if value == "abc" { panic("boom") }'));
    expect(r).toMatchObject({ decision: "failed", exitCode: 1, failure: { kind: "behavioral-mismatch" }, witness: { value: "abc", actual: ["", "rewa:panic", "boom"] } });
  }, 120000);

  it("reports an unrecoverable crash as a candidate failure, not a toolchain problem", () => {
    const r = escape(port('if value == "abc" { var f func(int) int; f = func(i int) int { return f(i+1) + 1 }; return fmt.Sprint(f(0)) }', '\t"fmt"'), { sessions: 4, randomCalls: 0 });
    expect(r).toMatchObject({ decision: "failed", exitCode: 1, failure: { kind: "candidate-crash" } });
    expect(r.crashes!.length).toBeGreaterThan(0);
    // Crash details are normalized, so the receipt replays.
    const dir = join(root, "p" + n);
    expect(escape(dir, { sessions: 4, randomCalls: 0, verify: r.receipt })).toMatchObject({ decision: "failed", verified: true });
  }, 180000);

  it("stops with incomplete and candidate-timeout when a call never returns", () => {
    const r = escape(port('if value == "abc" { for { } }'), { sessions: 0, randomCalls: 0 });
    expect(r).toMatchObject({ decision: "incomplete", exitCode: 3, failure: { kind: "candidate-timeout" } });
  }, 120000);

  it("fails a time-dependent candidate", () => {
    const r = escape(port('if time.Now().UnixNano()%2 == 0 && value == "abc" { return "ABC" }', '\t"time"'));
    expect(r.decision).toBe("failed");
  }, 120000);

  it("separates usage, toolchain, build and protocol reasons", () => {
    expect(escape(join(root, "missing"))).toMatchObject({ decision: "usage", exitCode: 2, failure: { kind: "unsupported-candidate" } });
    const broken = port("return 1");
    expect(escape(broken)).toMatchObject({ decision: "incomplete", exitCode: 3, failure: { kind: "build-failure" } });
    const external = join(root, "external");
    mkdirSync(external);
    writeFileSync(join(external, "escape.go"), 'package port\n\nimport "os"\n\nfunc Escape(v string) string { os.Exit(0); return v }\n');
    expect(escape(external)).toMatchObject({ decision: "usage", exitCode: 2, failure: { kind: "unsupported-candidate" } });
    const path = process.env.PATH;
    try {
      process.env.PATH = "";
      expect(escape("review/escape/good")).toMatchObject({ decision: "incomplete", exitCode: 3, failure: { kind: "toolchain-unavailable" } });
    } finally {
      process.env.PATH = path;
    }
  }, 180000);
});

describe.skipIf(!go)("Unicode and serialization", () => {
  const inputs: [string, string][] = [
    ["empty", ""], ["NUL", "a\u0000b"], ["newline", "a\nb\r\n"], ["quotes", `"double" 'single'`], ["backslash", "C:\\path\\x"],
    ["emoji", "🤝👋🏽"], ["Vietnamese", "Nguyễn Văn Việt"], ["replacement character", "\uFFFD"], ["decomposed accent", "Vie\u0302\u0323t"],
    ["1024 characters", "<".repeat(1024)],
  ];
  for (const [name, input] of inputs) {
    it("passes the correct port on " + name + " and keeps the input byte-exact", () => {
      expect(escape("review/escape/good", { input, sessions: 4 })).toMatchObject({ decision: "passed", extra: { input, actual: [expect.any(String), "", ""] } });
    }, 120000);
  }

  it("rejects 1025 characters and lone surrogates as usage errors", () => {
    expect(escape("review/escape/good", { input: "a".repeat(1025) })).toMatchObject({ decision: "usage", exitCode: 2, failure: { kind: "invalid-input" } });
    expect(escape("review/escape/good", { input: "\uD800" })).toMatchObject({ decision: "usage", exitCode: 2 });
    expect(escape("review/escape/good", { input: "x\uDFFFy" })).toMatchObject({ decision: "usage", exitCode: 2 });
  }, 60000);

  it("does not normalize: a candidate that composes accents fails on decomposed input", () => {
    const dir = port('value = strings.ReplaceAll(value, "e\\u0302\\u0323", "ệ")');
    expect(escape(dir)).toMatchObject({ decision: "passed" });
    expect(escape(dir, { input: "Vie\u0302\u0323t" })).toMatchObject({ decision: "failed", failures: 1, witness: { value: "Vie\u0302\u0323t" } });
  }, 180000);

  it("fails a candidate that returns invalid UTF-8 instead of letting JSON replace it", () => {
    const r = escape(port('if value == "abc" { return string([]byte{0xff, 0xfe}) }'));
    expect(r).toMatchObject({ decision: "failed", witness: { value: "abc", actual: ["0xfffe", "rewa:invalid-utf8", "0x 0x"] } });
  }, 120000);

  it("fails a candidate that turns NUL into nothing", () => {
    expect(escape(port('value = strings.ReplaceAll(value, "\\x00", "")'))).toMatchObject({ decision: "failed" });
  }, 120000);
});
