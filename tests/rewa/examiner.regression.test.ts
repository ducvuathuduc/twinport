// Regressions for the independent examination of 6913aca (examiner/REPORT.md in the
// coordination folder): F5 delayed background output passed and verified, F1 a U+FEFF
// input produced a regression test that did not compile, F2b a copied test blocked the
// next review, F3 large output was a crash, F4 Go ignored TZ on Windows, F7 a file as
// runs dir ran the whole review, F8 a __proto__ argument was dropped, F11 an uppercase
// pin was refused, F12 cases:null was accepted.
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { validateArgs } from "../../src/mcp/tools.js";
import { projectPin } from "../../src/rewa/project.js";
import { review } from "../../src/rewa/review.js";
import { sha256Hex } from "../../src/rewa/canonical.js";

const root = mkdtempSync(join(tmpdir(), "rewa examiner "));
afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
const go = spawnSync("go", ["version"]).status === 0;
const runsDir = join(root, "runs");
const good = readFileSync("review/escape/good/escape.go", "utf8");
let n = 0;
function port(source: string, from = "review/escape/good"): string {
  const dir = join(root, "p" + ++n);
  mkdirSync(dir);
  for (const f of readdirSync(from)) copyFileSync(join(from, f), join(dir, f));
  if (source) writeFileSync(join(dir, "escape.go"), source);
  return dir;
}

describe.skipIf(!go)("examiner findings on review", () => {
  it("F5: fails a candidate whose goroutine prints after the calls, and its receipt stays failed", () => {
    const dir = port(good.replace('import "strings"', 'import (\n\t"fmt"\n\t"strings"\n\t"time"\n)')
      .replace("func Escape", "var started bool\n\nfunc Escape")
      .replace("return htmlEscapes", 'if !started { started = true; go func() { time.Sleep(300 * time.Millisecond); fmt.Println("escape called") }() }\n\treturn htmlEscapes'));
    const r = review({ suite: "escape", candidate: dir, runsDir });
    expect(r).toMatchObject({ decision: "failed", exitCode: 1, failure: { kind: "side-effect" }, failures: 0 });
    expect((r.sideEffects as { stream: string }[]).map(e => e.stream)).toContain("goroutines");
    expect(r.sideEffectCount as number).toBeGreaterThanOrEqual((r.sideEffects as unknown[]).length);
    expect(review({ suite: "escape", candidate: dir, runsDir, verify: r.receipt })).toMatchObject({ decision: "failed", verified: true });
  }, 240000);

  it("F1: emits a compiling Go test for an input that contains U+FEFF", () => {
    const dir = port(good.replace("return htmlEscapes", 'if strings.ContainsRune(value, 0xFEFF) { return value }\n\treturn htmlEscapes'));
    const challenge = join(root, "bom.json");
    writeFileSync(challenge, JSON.stringify([{ op: "escape", value: "a\uFEFF<" }]));
    const r = review({ suite: "escape", candidate: dir, runsDir, challenge });
    expect(r).toMatchObject({ decision: "failed", regressionCheck: "fails on this candidate" });
    expect(readFileSync(r.regression!, "utf8")).toContain("\\ufeff");
  }, 180000);

  it("F2b: ignores test and module files beside the package, so the documented fix loop works", () => {
    const dir = port("", "review/escape/cache");
    const first = review({ suite: "escape", candidate: dir, runsDir });
    copyFileSync(first.regression!, join(dir, "rewa_regression_test.go"));
    writeFileSync(join(dir, "go.mod"), "module port\n\ngo 1.23\n");
    const t = spawnSync("go", ["test", "-count=1", "-run", "^TestREWASequence$", "."], { cwd: dir, encoding: "utf8", env: { ...process.env, GOPROXY: "off", GOTOOLCHAIN: "local" } });
    expect(t.stdout).toContain("--- FAIL: TestREWASequence");
    const again = review({ suite: "escape", candidate: dir, runsDir });
    expect(again).toMatchObject({ decision: "failed", candidateSha256: first.candidateSha256 });
  }, 240000);

  it("F3: reports more than 1 MiB of output as a side effect, not a crash", () => {
    const dir = port(good.replace('import "strings"', 'import (\n\t"fmt"\n\t"strings"\n)').replace("func Escape", "var printed bool\n\nfunc Escape")
      .replace("return htmlEscapes", 'if !printed { printed = true; fmt.Print(strings.Repeat("x", 2<<20)) }\n\treturn htmlEscapes'));
    const r = review({ suite: "escape", candidate: dir, runsDir, sessions: 2, randomCalls: 0 });
    expect(r).toMatchObject({ decision: "failed", failure: { kind: "side-effect" } });
  }, 180000);

  it("F4: pins Go's local time zone to UTC, like the oracle, on every host", () => {
    const dir = port("", "review/date/good");
    const f = join(dir, "format.go");
    writeFileSync(f, readFileSync(f, "utf8").replace("time.UnixMilli(int64(ms)).UTC()", "time.UnixMilli(int64(ms)).Local()"));
    expect(review({ suite: "date", candidate: dir, runsDir, challenge: "review/more.json", input: "-1" })).toMatchObject({ decision: "passed", extra: { expected: ["1969-12-31", "", ""] } });
  }, 240000);

  it("F7 and F12: a file as runs dir and cases:null are usage errors", () => {
    const file = join(root, "a-file.txt");
    writeFileSync(file, "x");
    expect(review({ suite: "escape", candidate: "review/escape/good", runsDir: file })).toMatchObject({ decision: "usage", exitCode: 2, failure: { kind: "invalid-input" } });
    const nul = join(root, "null.json");
    writeFileSync(nul, JSON.stringify({ cases: null, sequences: [[{ op: "escape", value: "a" }]] }));
    expect(review({ suite: "escape", candidate: "review/escape/good", runsDir, challenge: nul })).toMatchObject({ decision: "usage", exitCode: 2 });
  }, 60000);
});

describe("examiner findings on MCP arguments and project pins", () => {
  it("F8: refuses arguments that smuggle fields through __proto__", () => {
    const parsed = JSON.parse('{"suite":"escape","candidate":"c","__proto__":{"challenge":"x.json"}}');
    expect(validateArgs("review", parsed)).toMatchObject({ ok: false });
    const proto = Object.create({ challenge: "x.json" });
    Object.assign(proto, { suite: "escape", candidate: "c" });
    expect(validateArgs("review", proto)).toMatchObject({ ok: false });
    expect(validateArgs("review", { suite: "escape", candidate: "c" })).toMatchObject({ ok: true });
  });

  it("F11: accepts the owner's pin in either letter case, and only 64 hex digits", () => {
    const bytes = Buffer.from(JSON.stringify({ schema: "rewa.project/1", contracts: [] }));
    const hex = sha256Hex(bytes);
    expect(projectPin(bytes, hex.toUpperCase())).toEqual([]);
    expect(() => projectPin(bytes, hex.slice(1))).toThrow(/64 hexadecimal/);
  });
});
