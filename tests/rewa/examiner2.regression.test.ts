// Regressions for the second independent examination (10a714f): background work that the
// goroutine count missed (time.AfterFunc, init workers, goroutine swaps, late exits), stdin
// reads, a go.mod whose go line changes semantics, a package-level copy of time.Local, a
// runs dir below a file, mislabelled stderr overflow, and __proto__ over raw stdio.
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { review } from "../../src/rewa/review.js";

const ROOT = resolve(__dirname, "..", "..");
const root = mkdtempSync(join(tmpdir(), "rewa examiner2 "));
afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
const go = spawnSync("go", ["version"]).status === 0;
const runsDir = join(root, "runs");
const good = readFileSync("review/escape/good/escape.go", "utf8");
let n = 0;
function port(files: Record<string, string>, from = "review/escape/good"): string {
  const dir = join(root, "p" + ++n);
  mkdirSync(dir);
  for (const f of readdirSync(from)) copyFileSync(join(from, f), join(dir, f));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return dir;
}
const withImports = (imports: string[], decl: string, code: string) => good
  .replace('import "strings"', "import (\n" + ["strings", ...imports].map(i => '\t"' + i + '"').join("\n") + "\n)")
  .replace("func Escape", decl + "\nfunc Escape").replace("return htmlEscapes", code + "\n\treturn htmlEscapes");

describe.skipIf(!go)("constructs review cannot certify are refused before the build", () => {
  const cases: [string, string][] = [
    ["N1 time.AfterFunc print after 2 s", withImports(["fmt", "time"], "var once bool", 'if !once { once = true; time.AfterFunc(2*time.Second, func() { fmt.Println("late") }) }')],
    ["N2 worker started in init", withImports(["fmt", "time"], 'var jobs = make(chan string, 64)\n\nfunc init() { go func() { for j := range jobs { time.Sleep(time.Second); fmt.Println(j) } }() }', "select { case jobs <- value: default: }")],
    ["N3 stdin read", withImports(["fmt"], "var once bool", "if !once { once = true; var s string; fmt.Scanln(&s) }")],
    ["N6 correct handoff through a goroutine", withImports([], "", "c := make(chan string, 1); go func() { c <- htmlEscapes.Replace(value) }(); return <-c")],
    ["aliased time import", good.replace('import "strings"', 'import (\n\t"strings"\n\tt "time"\n)').replace("return htmlEscapes", "t.AfterFunc(t.Hour, func() {})\n\treturn htmlEscapes")],
  ];
  for (const [name, source] of cases) {
    it(name, () => {
      expect(review({ suite: "escape", candidate: port({ "escape.go": source }), runsDir }))
        .toMatchObject({ decision: "incomplete", exitCode: 3, failure: { kind: "unsupported-construct" } });
    }, 120000);
  }

  it("N5: pins time.Local before the candidate initializes, so a zone captured at package level is UTC", () => {
    const dir = port({}, "review/date/good");
    const f = join(dir, "format.go");
    writeFileSync(f, readFileSync(f, "utf8").replace("func Format", "var zone = time.Local\nvar zone2 = time.Now().Location()\n\nfunc Format")
      .replace("time.UnixMilli(int64(ms)).UTC()", "time.UnixMilli(int64(ms)).In(zone).In(zone2)"));
    expect(review({ suite: "date", candidate: dir, runsDir, challenge: "review/more.json", input: "-1" })).toMatchObject({ decision: "passed", extra: { actual: ["1969-12-31", "", ""] } });
  }, 240000);

  it("still passes a correct port and keeps t.Local() at call time, which the runner pins to UTC", () => {
    const dir = port({}, "review/date/good");
    const f = join(dir, "format.go");
    writeFileSync(f, readFileSync(f, "utf8").replace("time.UnixMilli(int64(ms)).UTC()", "time.UnixMilli(int64(ms)).Local()"));
    expect(review({ suite: "date", candidate: dir, runsDir, input: "-1" })).toMatchObject({ decision: "passed", extra: { expected: ["1969-12-31", "", ""] } });
  }, 240000);
});

describe.skipIf(!go)("go.mod beside the package", () => {
  // Correct only with per-iteration loop variables (Go 1.22+).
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
  it("N4: builds with the module's go version and binds go.mod into the digest", () => {
    const new_ = review({ suite: "escape", candidate: port({ "escape.go": loopvar, "go.mod": "module port\n\ngo 1.23\n" }), runsDir });
    expect(new_).toMatchObject({ decision: "passed" });
    const old = review({ suite: "escape", candidate: port({ "escape.go": loopvar, "go.mod": "module port\n\ngo 1.21\n" }), runsDir });
    expect(old).toMatchObject({ decision: "failed", failure: { kind: "behavioral-mismatch" } });
    expect(old.candidateSha256).not.toBe(new_.candidateSha256);
  }, 240000);

  it("refuses godebug, go lines below 1.18 (no go line means 1.16) and go.mod files Go cannot parse", () => {
    for (const line of ["go 1.23\ngodebug panicnil=1", "go 1.17", "require example.com/x v1.0.0", "go 1.23\nbogus directive"]) {
      expect(review({ suite: "escape", candidate: port({ "go.mod": "module port\n\n" + line + "\n" }), runsDir }))
        .toMatchObject({ decision: "usage", exitCode: 2, failure: { kind: "unsupported-candidate" } });
    }
  }, 60000);
});

describe.skipIf(!go)("output and paths", () => {
  it("N8: names stderr when stderr overflows", () => {
    const dir = port({ "escape.go": withImports([], "var done bool", 'if !done { done = true; for i := 0; i < 40000; i++ { println("xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx") } }') });
    const r = review({ suite: "escape", candidate: dir, runsDir, sessions: 2, randomCalls: 0 });
    expect(r).toMatchObject({ decision: "failed", failure: { kind: "side-effect" } });
    expect((r.sideEffects as { stream: string }[])[0].stream).toBe("stderr");
  }, 180000);

  it("N7: a runs dir below a file is a usage error before anything runs", () => {
    const file = join(root, "plain.txt");
    writeFileSync(file, "x");
    const t = Date.now();
    expect(review({ suite: "escape", candidate: "review/escape/good", runsDir: join(file, "sub", "deeper") })).toMatchObject({ decision: "usage", exitCode: 2 });
    expect(Date.now() - t).toBeLessThan(5000);
  });
});

describe("F8 over raw stdio", () => {
  it("rejects a __proto__ key instead of letting the SDK drop it", async () => {
    const TSX = pathToFileURL(createRequire(join(ROOT, "package.json")).resolve("tsx")).href;
    const child = spawn(process.execPath, ["--import", TSX, join(ROOT, "src", "mcp", "main.ts"), "--runs-dir", join(root, "mcp")], { cwd: ROOT, stdio: ["pipe", "pipe", "pipe"] });
    let buf = "";
    const replies = new Map<number, (m: unknown) => void>();
    child.stdout.on("data", d => {
      buf += d;
      for (let i; (i = buf.indexOf("\n")) >= 0;) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (line.trim()) { const m = JSON.parse(line); replies.get(m.id)?.(m); } }
    });
    const send = (id: number, raw: string) => new Promise<any>(res => { replies.set(id, res); child.stdin.write(raw + "\n"); });
    await send(1, JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" } } }));
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
    // Raw text: a JavaScript object literal would turn __proto__ into a prototype.
    const reply = await send(2, '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"review","arguments":{"suite":"escape","candidate":"review/escape/good","__proto__":{"challenge":"review/more.json"}}}}');
    child.kill();
    expect(reply.result.structuredContent).toMatchObject({ status: "invalid arguments", errors: [{ field: "__proto__ (refused)" }] });
  }, 60000);
});
