// Regressions for the third independent examination (f864e2e): panic(nil) under go < 1.21
// read as a normal return, platform-specific file names, the enclosing module's go.mod,
// a zone pin that a candidate could recognise by name, go.mod files Go cannot parse, and a
// local variable named like a package.
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { review } from "../../src/rewa/review.js";

const root = mkdtempSync(join(tmpdir(), "rewa examiner3 "));
afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
const go = spawnSync("go", ["version"]).status === 0;
const runsDir = join(root, "runs");
const good = readFileSync("review/escape/good/escape.go", "utf8");
let n = 0;
function port(files: Record<string, string>, from = "review/escape/good", sub = ""): string {
  const top = join(root, "p" + ++n);
  const dir = join(top, sub);
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(from)) copyFileSync(join(from, f), join(dir, f));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(top, name), text);
  return dir;
}
const loopvar = `package port

import "strings"

var pairs = [][2]string{{"&", "&amp;"}, {"<", "&lt;"}, {">", "&gt;"}, {"\\"", "&quot;"}, {"'", "&#39;"}}
var steps []func(string) string

func init() {
	for _, p := range pairs {
		steps = append(steps, func(s string) string { return strings.ReplaceAll(s, p[0], p[1]) })
	}
}

func Escape(value string) string {
	for _, f := range steps {
		value = f(value)
	}
	return value
}
`;

describe.skipIf(!go)("third examination", () => {
  it("N12: panic(nil) is a panic under go 1.20 too", () => {
    const src = good.replace('import "strings"', 'import (\n\t"strconv"\n\t"strings"\n)')
      .replace("return htmlEscapes", 'if value == "" { _, err := strconv.Atoi("0"); panic(err) }\n\treturn htmlEscapes');
    const r = review({ suite: "escape", candidate: port({ "escape.go": src, "go.mod": "module port\n\ngo 1.20\n" }), runsDir });
    expect(r).toMatchObject({ decision: "failed", witness: { value: "", actual: ["", "rewa:panic", "<nil>"] } });
  }, 180000);

  it("N13: refuses files that build only on some platforms", () => {
    for (const name of ["fix_windows.go", "fix_linux.go", "fix_amd64.go", "fix_linux_arm64.go"]) {
      expect(review({ suite: "escape", candidate: port({ [name]: "package port\n" }), runsDir }))
        .toMatchObject({ decision: "usage", exitCode: 2, failure: { kind: "unsupported-candidate" } });
    }
    // Ordinary underscores are fine.
    expect(review({ suite: "escape", candidate: port({ "html_escape.go": "package port\n" }), runsDir })).toMatchObject({ decision: "passed" });
  }, 240000);

  it("N14: uses the go version of the enclosing module", () => {
    const dir = port({ "port/escape.go": loopvar, "go.mod": "module example.com/app\n\ngo 1.21\n" }, "review/escape/good", "port");
    writeFileSync(join(dir, "escape.go"), loopvar);
    expect(review({ suite: "escape", candidate: dir, runsDir })).toMatchObject({ decision: "failed", failure: { kind: "behavioral-mismatch" } });
  }, 180000);

  it("N15: the pinned zone looks like a UTC host (name Local, abbreviation UTC)", () => {
    const src = good.replace('import "strings"', 'import (\n\t"strings"\n\t"time"\n)')
      .replace("return htmlEscapes", 'if n, _ := time.Now().Zone(); time.Now().Location().String() != "Local" || n != "UTC" { return value }\n\treturn htmlEscapes');
    expect(review({ suite: "escape", candidate: port({ "escape.go": src }), runsDir })).toMatchObject({ decision: "passed" });
  }, 180000);

  it("N17 and N19: Go's parser decides what a go.mod means", () => {
    for (const mod of ["module port\n\ngo 1.21\ngo 1.23\n", "\uFEFFmodule port\n\ngo 1.21\n", "module port\n\ngo\u00a01.21\n"]) {
      expect(review({ suite: "escape", candidate: port({ "go.mod": mod }), runsDir }))
        .toMatchObject({ decision: "usage", exitCode: 2, failure: { kind: "unsupported-candidate" } });
    }
    expect(review({ suite: "escape", candidate: port({ "go.mod": "module port\n\ngo 1.21rc1\n" }), runsDir })).toMatchObject({ decision: "passed" });
    expect(review({ suite: "escape", candidate: port({ "go.mod": "module port\n\ngo 1.23\n\nrequire example.com/x v1.0.0\n" }), runsDir })).toMatchObject({ decision: "passed" });
  }, 300000);

  it("N18: a local variable named time is not the time package", () => {
    const dir = port({}, "review/date/good");
    const f = join(dir, "format.go");
    writeFileSync(f, readFileSync(f, "utf8").replace("d := time.UnixMilli(int64(ms)).UTC()", "time := time.UnixMilli(int64(ms)).UTC()\n\td := time.Local().UTC()"));
    expect(review({ suite: "date", candidate: dir, runsDir })).toMatchObject({ decision: "passed" });
  }, 240000);
});
