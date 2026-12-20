import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { review } from "../../src/rewa/review.js";

const hasRust = spawnSync("rustc", ["--version"]).status === 0;
it.skipIf(!hasRust)("runs a full schedule when a Rust thread-local changes later calls", () => {
  const dir = mkdtempSync(join(tmpdir(), "rewa-rust-state-"));
  try {
    const candidate = join(dir, "port");
    mkdirSync(candidate);
    const source = readFileSync("review/escape/rust/good/port.rs", "utf8").replace("pub fn escape(", "fn escape_pure(");
    writeFileSync(join(candidate, "port.rs"), source + `
thread_local! { static CALLS: std::cell::Cell<u32> = std::cell::Cell::new(0); }
pub fn escape(value: &str) -> String {
    let n = CALLS.with(|cell| { let n = cell.get() + 1; cell.set(n); n });
    if n == 12 { return "bad".to_owned(); }
    escape_pure(value)
}
`);
    const result = review({target:"rust", suite:"escape", candidate, runsDir:join(dir,"runs")});
    expect(result, JSON.stringify(result.failure)).toMatchObject({decision:"failed", failures:0,
      coverage:{scheduleMode:"full"}, regressionCheck:"fails on this candidate"});
  } finally { rmSync(dir, {recursive:true, force:true}); }
}, 120000);

const hasGo = spawnSync("go", ["version"]).status === 0;
it.skipIf(!hasGo)("shortens a stateless Go review, binds the choice and honors required sequences", () => {
  const dir = mkdtempSync(join(tmpdir(), "rewa-adaptive-"));
  try {
    const candidate = join(dir, "port");
    mkdirSync(candidate);
    const source = readFileSync("review/escape/good/escape.go", "utf8");
    const path = join(candidate, "escape.go");
    writeFileSync(path, source.replace(/var htmlEscapes = ([\s\S]+?\r?\n\))/, "func replacer() *strings.Replacer { return $1 }")
      .replace("htmlEscapes.Replace", "replacer().Replace"));
    const opts = { suite: "escape" as const, candidate, runsDir: join(dir, "runs") };
    const result = review(opts);
    expect(result, JSON.stringify(result.failure)).toMatchObject({decision: "passed", coverage: {scheduleMode: "short"}});
    expect(JSON.parse(readFileSync(result.receipt!, "utf8")).binding.scheduleMode).toBe("short");
    expect(review({...opts, verify: result.receipt})).toMatchObject({decision: "passed", verified: true});
    const challenge = join(dir, "challenge.json");
    writeFileSync(challenge, JSON.stringify({sequences: [[{op:"escape",value:"<&"}]]}));
    expect(review({...opts, challenge})).toMatchObject({decision:"passed", coverage:{scheduleMode:"full", requiredSequences:1}});

    writeFileSync(path, source.replace("func Escape", "var cache map[string]string\nfunc Escape"));
    expect(review(opts)).toMatchObject({decision:"passed", coverage:{scheduleMode:"full"}});
    writeFileSync(path, source.replace("return htmlEscapes", "f := func() string { return value }; return htmlEscapes").replace(".Replace(value)", ".Replace(f())"));
    expect(review(opts)).toMatchObject({decision:"passed", coverage:{scheduleMode:"full"}});
  } finally { rmSync(dir, {recursive: true, force: true}); }
}, 120000);
