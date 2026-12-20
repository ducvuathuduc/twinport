// Benchmark 1, Go Anything arms. Optional: needs a local go-anything binary.
//
//   node bench/fixed-candidates/go-anything.mjs OUT_DIR --exe PATH [--sha256 HEX]
//
// ga-table:    Go Anything app record/replay with one case, the 9-row table.
// ga-schedule: the table plus every anchor and short session of REWA's default
//              schedule as separate cases (each replayed in its own process) and
//              the warm stream as one case. Same calls as REWA, no reduction.
// The oracle program and the candidate program read the same JSON from stdin.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { CANDIDATES } from "./candidates.mjs";
import { planSequences } from "../../dist/rewa/sequence.js";
import { REVIEW_DEFAULTS, UNICODE_PROBE } from "../../dist/rewa/review.js";

const args = process.argv.slice(2);
const out = resolve(args[0] ?? "bench-out-ga");
const flag = (n) => { const i = args.indexOf("--" + n); return i < 0 ? undefined : args[i + 1]; };
const exe = resolve(flag("exe"));
const pinned = flag("sha256");
const sha = (b) => createHash("sha256").update(b).digest("hex");
if (pinned && sha(readFileSync(exe)).toLowerCase() !== pinned.toLowerCase()) throw new Error("go-anything binary does not match --sha256");
mkdirSync(out, { recursive: true });
const root = resolve(".");
const work = mkdtempSync(join(tmpdir(), "rewa-ga-"));
const slash = (s) => s.replaceAll("\\", "/");
const env = { TZ: "UTC", SystemRoot: process.env.SystemRoot, Path: process.env.Path ?? process.env.PATH, PATH: process.env.PATH, TEMP: work, TMP: work, HOME: work, USERPROFILE: work, APPDATA: work, LOCALAPPDATA: work, GOPROXY: "off", GOTOOLCHAIN: "local", GOSUMDB: "off", GOTELEMETRY: "off", NO_COLOR: "1", CGO_ENABLED: "0" };

const contract = JSON.parse(readFileSync(join(root, "review/escape/contract.json"), "utf8"));
const table = [...contract.cases.map(({ op, value }) => ({ op, value })), { op: "escape", value: "'" }];
// The same plan review builds for these values with default settings.
const plan = planSequences([...table, UNICODE_PROBE], 0, [], REVIEW_DEFAULTS);
const warm = [...plan.anchors.flat(), ...plan.random];
const variants = { "ga-table": [table], "ga-schedule": [table, ...plan.anchors, ...plan.short, warm] };

// Oracle program: Go's encoder escapes <, >, & and U+2028/9, so match it byte for byte.
const oracle = join(work, "oracle.cjs");
writeFileSync(oracle, [
  "const ref = require(" + JSON.stringify(join(root, "review/escape/oracle.cjs")) + ");",
  "const rows = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));",
  "const out = rows.map(({ value }) => [ref(value), '', '']);",
  "console.log(JSON.stringify(out).replace(/[<>&\\u2028\\u2029]/g, c => '\\\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')));",
].join("\n"));
const ga = (cwd, a) => {
  const t = Date.now();
  const r = spawnSync(exe, a, { cwd, env, encoding: "utf8", windowsHide: true, timeout: 600000, maxBuffer: 64 * 1024 * 1024 });
  return { status: r.status, out: (r.stdout ?? "") + (r.stderr ?? ""), ms: Date.now() - t };
};
const dirs = {};
for (const [name, batches] of Object.entries(variants)) {
  const dir = join(work, name);
  mkdirSync(dir);
  const file = join(work, name + ".jsonl");
  writeFileSync(file, batches.map((b, i) => JSON.stringify({ name: "case-" + i, stdin: JSON.stringify(b), env: { TZ: "UTC" } })).join("\n") + "\n");
  const rec = ga(dir, ["app", "record", slash(dir), "--no-traps", "--name", "rewa-bench", "--inputs", slash(file), "--", slash(process.execPath), slash(oracle)]);
  if (rec.status !== 0) throw new Error("record failed for " + name + ": " + rec.out.slice(0, 400));
  dirs[name] = { dir, cases: batches.length, calls: batches.reduce((n, b) => n + b.length, 0) };
}
const runner = readFileSync(join(root, "bench/fixed-candidates/stdout-main.go"));
const ledger = join(out, "ledger-ga.jsonl");
writeFileSync(join(out, "provenance-ga.json"), JSON.stringify({ exe, exeSha256: sha(readFileSync(exe)), variants: Object.fromEntries(Object.entries(dirs).map(([k, v]) => [k, { cases: v.cases, calls: v.calls }])), planDigest: sha(JSON.stringify(variants["ga-schedule"])), started: new Date().toISOString() }, null, 2) + "\n");
for (const c of CANDIDATES) {
  const b = join(work, "b-" + c.id);
  mkdirSync(join(b, "port"), { recursive: true });
  writeFileSync(join(b, "port", "escape.go"), c.code);
  writeFileSync(join(b, "main.go"), runner);
  writeFileSync(join(b, "go.mod"), "module review\n\ngo 1.23\n");
  const app = join(b, "app.exe");
  const built = spawnSync("go", ["build", "-o", app, "."], { cwd: b, env: { ...process.env, CGO_ENABLED: "0", GOPROXY: "off", GOTOOLCHAIN: "local" }, encoding: "utf8" }).status === 0;
  const results = {};
  for (const [name, { dir, calls }] of Object.entries(dirs)) {
    if (!built) { results[name] = { verdict: "incomplete", reason: "build-failure" }; continue; }
    const r = ga(dir, ["app", "replay", slash(dir), "--build", slash(app)]);
    results[name] = { verdict: r.status === 0 ? "passed" : r.status === 1 ? "failed" : "incomplete", status: r.status, calls, ms: r.ms, summary: r.out.split("\n").find(l => /cases passed/.test(l)) };
  }
  appendFileSync(ledger, JSON.stringify({ id: c.id, truth: c.truth, category: c.category, results }) + "\n");
  console.log(c.id.padEnd(34), c.truth.padEnd(7), Object.entries(results).map(([k, v]) => k + "=" + v.verdict).join(" "));
}
