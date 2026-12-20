// Public, deterministic conformance probes. No model, no downloads.
// Run after npm run build. Each case starts from a new standalone port.
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { review } from "../dist/rewa/review.js";

const targets = {
  go: { file:"escape.go", start:"return htmlEscapes.Replace(value)", raw:"return value", log:'println("debug")', trunc:'if len(value) != len([]rune(value)) { return "?" }' },
  rust: { file:"port.rs", start:"let mut out", raw:"return value.to_owned();", log:'eprintln!("debug");', trunc:'if !value.is_ascii() { return "?".into(); }' },
  python: { file:"port.py", start:"return (value", raw:"return value", log:'print("debug")', trunc:'if not value.isascii(): return "?"' },
};
const selected = process.argv[2];
if (selected !== undefined && !Object.hasOwn(targets, selected)) throw Error("Choose go, rust or python.");
const dir = mkdtempSync(join(tmpdir(), "rewa-ports-"));
const value = "a<&";
const challenge = join(dir, "calls.json");
writeFileSync(challenge, JSON.stringify({sequences:[[value,value].map(value => ({op:"escape",value}))]}));
try {
  for (const [target, t] of Object.entries(targets)) {
    if (selected && selected !== target) continue;
    const base = "review/escape/" + (target === "go" ? "" : target + "/");
    const load = sample => readFileSync(new URL("../" + base + sample + "/" + t.file, import.meta.url), "utf8");
    const good = load("good");
    const inject = line => good.replace(t.start, line + "\n    " + t.start);
    const cases = {
      correct:good,
      entity:good.replace("&#39;", "&#x27;"),
      unicode:inject(t.trunc),
      debug:inject(t.log),
      cache:load(target === "go" ? "cache" : "bad"),
      boundary:inject(target === "python" ? 'if value == "a<&": return value' : 'if value == "a<&" { ' + t.raw + ' }'),
    };
    if (new Set(Object.values(cases)).size !== Object.keys(cases).length) throw Error("Fixture mutation drift: " + target);
    for (const [id, code] of Object.entries(cases)) {
      const candidate = join(dir, target + "-" + id);
      mkdirSync(candidate);
      writeFileSync(join(candidate, t.file), code);
      const result = review({target, suite:"escape", candidate, runsDir:dir, challenge, sessions:3, budget:128, randomCalls:64});
      const expected = id === "correct" ? "passed" : "failed";
      const kind = id === "debug" ? "side-effect" : id === "correct" ? undefined : "behavioral-mismatch";
      const ok = result.decision === expected && result.failure?.kind === kind &&
        (kind !== "behavioral-mismatch" || !!result.regression);
      console.log(JSON.stringify({target,id,expected,observed:result.decision,reason:result.failure?.kind,
        digest:result.candidateSha256,platform:result.platform,tableMisses:result.failures,
        sequenceMisses:result.sequenceFailures,native:!!result.regression,ok}));
      if (!ok) process.exitCode = 1;
    }
  }
} finally {
  rmSync(dir, { recursive:true, force:true, maxRetries:3 });
}
