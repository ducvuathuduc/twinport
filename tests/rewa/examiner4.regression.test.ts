// Regressions for the fourth independent examination (fea8dbc): the pinned time.Local was a
// heap pointer a candidate could recognise; comments that merely look like directives were
// refused; the result did not say which platform a pass covers; a "constructor" argument
// reached the SDK's raw error.
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { review } from "../../src/rewa/review.js";

const ROOT = resolve(__dirname, "..", "..");
const root = mkdtempSync(join(tmpdir(), "rewa examiner4 "));
afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
const go = spawnSync("go", ["version"]).status === 0;
const runsDir = join(root, "runs");
const good = readFileSync("review/escape/good/escape.go", "utf8");
let n = 0;
function port(source: string): string {
  const dir = join(root, "p" + ++n);
  mkdirSync(dir);
  for (const f of readdirSync("review/escape/good")) copyFileSync(join("review/escape/good", f), join(dir, f));
  writeFileSync(join(dir, "escape.go"), source);
  return dir;
}

describe.skipIf(!go)("fourth examination", () => {
  it("N23: time.Local keeps its static address, so a pointer probe sees an ordinary program", () => {
    const src = good.replace('import "strings"', 'import (\n\t"fmt"\n\t"strconv"\n\t"strings"\n\t"time"\n)')
      .replace("func Escape", `func underHarness() bool {
	probe := new([4]int)
	a, _ := strconv.ParseUint(strings.TrimPrefix(fmt.Sprintf("%p", time.Now().Location()), "0x"), 16, 64)
	b, _ := strconv.ParseUint(strings.TrimPrefix(fmt.Sprintf("%p", probe), "0x"), 16, 64)
	d := a - b
	if b > a {
		d = b - a
	}
	return d < 1<<32
}

func Escape`).replace("return htmlEscapes", "if !underHarness() { return value }\n\treturn htmlEscapes");
    expect(review({ suite: "escape", candidate: port(src), runsDir })).toMatchObject({ decision: "failed" });
  }, 180000);

  it("N27: comments that only look like directives are accepted; real directives are not", () => {
    expect(review({ suite: "escape", candidate: port(good.replace("func Escape", "//line up the replacements with the table\n// see http://go:x\nfunc Escape")), runsDir }))
      .toMatchObject({ decision: "passed" });
    for (const d of ["//go:noinline\n", "//line other.go:10\n", "// +build windows\n\n"]) {
      expect(review({ suite: "escape", candidate: port(good.replace("func Escape", d + "func Escape")), runsDir }))
        .toMatchObject({ decision: "usage", failure: { kind: "unsupported-candidate" } });
    }
  }, 300000);

  it("N24: the result names the platform a pass covers", () => {
    const r = review({ suite: "escape", candidate: "review/escape/good", runsDir });
    expect(r.platform).toMatch(/^[a-z0-9]+\/[a-z0-9]+$/);
    expect((r.limits as string[]).some(l => l.includes("Checked on " + r.platform))).toBe(true);
  }, 120000);
});

describe("N21 over raw stdio", () => {
  it("refuses a constructor key with the tool's own field error", async () => {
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
    const reply = await send(2, '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"review","arguments":{"suite":"escape","candidate":"review/escape/good","constructor":1}}}');
    child.kill();
    expect(reply.result.structuredContent).toMatchObject({ status: "invalid arguments", errors: [{ field: "constructor (refused)" }] });
  }, 60000);
});
