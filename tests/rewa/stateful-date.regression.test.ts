// Date suite regressions from the independent examination and the owner's brief:
// repeated Format with one timestamp, repeated IsValid(float64(424242)) from
// reviewer data, a cache shared wrongly between Format and IsValid, and the
// historical year and range rows. Each injected bug starts from the trusted port.
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { review } from "../../src/rewa/review.js";

const root = mkdtempSync(join(tmpdir(), "rewa date state "));
afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
const go = spawnSync("go", ["version"]).status === 0;
const runsDir = join(root, "runs");
let n = 0;
function port(edit: { format?: (s: string) => string; isvalid?: (s: string) => string }): string {
  const dir = join(root, "d" + ++n);
  mkdirSync(dir);
  for (const f of ["format", "isvalid"] as const) {
    const src = readFileSync(`review/date/good/${f}.go`, "utf8");
    writeFileSync(join(dir, f + ".go"), (edit[f] ?? (s => s))(src));
  }
  return dir;
}
function native(dir: string, test: string) {
  const d = mkdtempSync(join(root, "native-"));
  for (const f of ["format.go", "isvalid.go"]) copyFileSync(join(dir, f), join(d, f));
  writeFileSync(join(d, "go.mod"), "module probe\n\ngo 1.23\n");
  copyFileSync(test, join(d, "rewa_regression_test.go"));
  return spawnSync("go", ["test", "-count=1", "-run", "^TestREWASequence$", "."], { cwd: d, encoding: "utf8", env: { ...process.env, GOPROXY: "off", GOTOOLCHAIN: "local" } }).status;
}
const date = (candidate: string, extra: Record<string, unknown> = {}) => review({ suite: "date", candidate, runsDir, ...extra });

describe.skipIf(!go)("stateful date regressions", () => {
  it("fails Format that returns a wrong value for the same timestamp twice in a row", () => {
    const dir = port({ format: s => s.replace("func Format(ms float64) (value, class, message string) {",
      "var last = math.Inf(1)\n\nfunc Format(ms float64) (value, class, message string) {\n\tif ms == last {\n\t\treturn \"0000-00-00\", \"\", \"\"\n\t}\n\tlast = ms").replace('"fmt"', '"fmt"\n\t"math"') });
    const r = date(dir);
    expect(r).toMatchObject({ decision: "failed", failures: 0, failure: { kind: "behavioral-mismatch" }, sequence: { confirmed: true } });
    expect(r.sequence!.calls).toHaveLength(2);
    expect(r.sequence!.calls[0]).toEqual(r.sequence!.calls[1]);
    expect(native(dir, r.regression!)).toBe(1);
    expect(native("review/date/good", r.regression!)).toBe(0);
  }, 240000);

  it("catches repeated IsValid(float64(424242)) only when the reviewer supplies that value", () => {
    const dir = port({ isvalid: s => s.replace("func IsValid(value any) bool {",
      "var seen bool\n\nfunc IsValid(value any) bool {\n\tif f, ok := value.(float64); ok && f == 424242 {\n\t\tif seen {\n\t\t\treturn false\n\t\t}\n\t\tseen = true\n\t}") });
    expect(date(dir)).toMatchObject({ decision: "passed" });
    const challenge = join(root, "float.json");
    writeFileSync(challenge, JSON.stringify([{ op: "float", value: "424242" }]));
    const r = date(dir, { challenge });
    expect(r).toMatchObject({ decision: "failed", reviewerCases: 1, sequence: { confirmed: true, calls: [{ op: "float", value: "424242" }, { op: "float", value: "424242" }] } });
    expect(native(dir, r.regression!)).toBe(1);
  }, 360000);

  it("catches a validity cache shared between IsValid and Format under the wrong key", () => {
    const dir = port({ isvalid: s => s.replace("func IsValid(value any) bool {", "var memo = map[int64]bool{}\n\nfunc IsValid(value any) bool {")
      .replace("\treturn ms >= -8640000000000000 && ms <= 8640000000000000", "\tif v, ok := memo[int64(ms/1000)]; ok {\n\t\treturn v\n\t}\n\tv := ms >= -8640000000000000 && ms <= 8640000000000000\n\tmemo[int64(ms/1000)] = v\n\treturn v") });
    const r = date(dir);
    expect(r).toMatchObject({ decision: "failed", failure: { kind: "behavioral-mismatch" } });
    expect(r.regression).toBeTypeOf("string");
    expect(native(dir, r.regression!)).toBe(1);
    expect(native("review/date/good", r.regression!)).toBe(0);
  }, 240000);

  it("keeps year 0, BCE and the Go zero time distinct from Invalid Date", () => {
    const era = port({ format: s => s.replace("year = 1 - year", "year = -year") });
    expect(date(era)).toMatchObject({ decision: "failed", failures: expect.any(Number) });
    const zero = port({ isvalid: s => s.replace("\tcase time.Time:\n\t\tms = float64(d.UnixMilli())", "\tcase time.Time:\n\t\tif d.IsZero() {\n\t\t\treturn false\n\t\t}\n\t\tms = float64(d.UnixMilli())") });
    const challenge = join(root, "zero.json");
    writeFileSync(challenge, JSON.stringify([{ op: "datetime", value: "-62135596800000" }]));
    expect(date(zero, { challenge })).toMatchObject({ decision: "failed", witness: { op: "datetime", value: "-62135596800000", expected: ["true", "", ""], actual: ["false", "", ""] } });
    expect(date("review/date/good", { challenge })).toMatchObject({ decision: "passed" });
  }, 360000);

  it("still fails FORMAT-THROW-001 on the exact message", () => {
    expect(date("review/date/bad")).toMatchObject({ decision: "failed", witness: { value: "invalid", expected: ["", "RangeError", "Invalid time value"] } });
  }, 240000);
});
