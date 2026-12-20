// Benchmark 1: fixed candidates, escape suite, offline.
//
// Question A only: does a detector catch a wrong candidate and pass a correct
// one? Every arm sees the same candidates, the same pinned Lodash oracle, the
// same Go toolchain and, for the script baselines, the same call and process
// budget the unified review spent on that candidate. No model calls.
//
// Usage (from a built REWA checkout):
//   node bench/fixed-candidates/run.mjs OUT_DIR [--arms a,b] [--old-dist DIR] [--beta-dist DIR]
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { utcPin, UNICODE_PROBE } from "../../dist/rewa/review.js";
import { CANDIDATES } from "./candidates.mjs";

const args = process.argv.slice(2);
const out = resolve(args[0] ?? "bench-out");
const flag = (name, fallback) => { const i = args.indexOf("--" + name); return i < 0 ? fallback : args[i + 1]; };
const root = resolve(".");
const ARMS = (flag("arms", "unified,flat-table,table-twice,random-warm,random-fresh")).split(",");
const oldDist = flag("old-dist");
const betaDist = flag("beta-dist");
if (new Set(ARMS).size !== ARMS.length || ARMS.some(a => !["unified","flat-table","table-twice","random-warm","random-fresh","old-6d2d1fe","beta-378150a"].includes(a))) throw Error("Unknown or duplicate benchmark arm.");
if (existsSync(join(out, "ledger.jsonl"))) throw Error("Choose a fresh output directory. An existing ledger cannot be reused.");
mkdirSync(out, { recursive: true });
const work = mkdtempSync(join(tmpdir(), "rewa-bench-"));
const sha = (b) => createHash("sha256").update(b).digest("hex");

const contract = JSON.parse(readFileSync(join(root, "review/escape/contract.json"), "utf8"));
const table = [...contract.cases.map(({ op, value }) => ({ op, value })), { op: "escape", value: "'" }];
const pool = [...table, UNICODE_PROBE];
const runner = readFileSync(join(root, "review/escape/main.go"));
const oracleFile = join(root, "review/escape/oracle.cjs");
const require = createRequire(import.meta.url);
function oracle(calls) {
  delete require.cache[require.resolve(oracleFile)];
  const escape = require(oracleFile);
  return calls.map(c => [escape(c.value), "", ""]);
}

// mulberry32, the same generator the review planner uses.
function prng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const env = { ...process.env, TZ: "UTC", CGO_ENABLED: "0", GOPROXY: "off", GOTOOLCHAIN: "local", GOFLAGS: "" };
function build(dir, code) {
  mkdirSync(join(dir, "port"), { recursive: true });
  writeFileSync(join(dir, "port", "escape.go"), code);
  writeFileSync(join(dir, "main.go"), runner);
  mkdirSync(join(dir, "aautc"));
  writeFileSync(join(dir, "aautc", "pin.go"), utcPin);
  writeFileSync(join(dir, "go.mod"), "module review\n\ngo 1.23\n");
  const bin = join(dir, process.platform === "win32" ? "port.exe" : "port-bin");
  const r = spawnSync("go", ["build", "-o", bin, "."], { cwd: dir, env, encoding: "utf8" });
  if (r.status !== 0) console.error("Baseline build failed", r.error?.message ?? r.stderr?.slice(0,500));
  return r.status === 0 ? bin : undefined;
}
let obsN = 0;
function run(bin, calls) {
  const obs = join(work, "obs-" + ++obsN + ".json");
  const r = spawnSync(bin, [], { input: JSON.stringify(calls), env: { ...env, REWA_OBSERVATIONS: obs }, encoding: "utf8", timeout: 20000 });
  let rows;
  try { rows = JSON.parse(readFileSync(obs, "utf8")); } catch { rows = undefined; }
  rmSync(obs, { force: true });
  return { rows, stdout: r.stdout ?? "", stderr: r.stderr ?? "", status: r.status, timedOut: r.error?.code === "ETIMEDOUT" };
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** A baseline session: wrong if any row differs, any output appears or the process fails. */
function check(bin, calls) {
  const r = run(bin, calls);
  if (r.timedOut || r.status == null || r.status === 70) return { verdict: "incomplete", witness: undefined };
  if (r.status !== 0 || r.stdout || r.stderr) return { verdict: "failed", witness: calls.length };
  if (!Array.isArray(r.rows) || r.rows.length !== calls.length) return { verdict: "incomplete" };
  const want = oracle(calls);
  const i = want.findIndex((w, k) => !same(w, r.rows[k]));
  return i < 0 ? { verdict: "passed" } : { verdict: "failed", witness: i + 1 };
}

const arms = {
  // Table once in one process: the simplest differential script.
  "flat-table": (bin) => ({ ...check(bin, table), calls: table.length, processes: 1 }),
  // Table in two processes, like the 9d71377 review.
  "table-twice": (bin) => {
    const a = check(bin, table), b = check(bin, table);
    return { ...(a.verdict !== "passed" ? a : b), calls: table.length * 2, processes: 2 };
  },
  // Same call budget as unified, all calls random from the table in one warm process.
  "random-warm": (bin, budget) => {
    const rand = prng(20261219);
    const calls = Array.from({ length: budget.calls }, () => pool[Math.floor(rand() * pool.length)]);
    return { ...check(bin, calls), calls: calls.length, processes: 1 };
  },
  // Same calls and processes as unified, random sessions each in a fresh process.
  "random-fresh": (bin, budget) => {
    const rand = prng(20261219);
    const per = Math.max(1, Math.floor(budget.calls / budget.processes));
    let first;
    for (let p = 0; p < budget.processes; p++) {
      const calls = Array.from({ length: per + Number(p < budget.calls % budget.processes) }, () => pool[Math.floor(rand() * pool.length)]);
      const r = check(bin, calls);
      if (r.verdict !== "passed" && (!first || first.verdict !== "failed")) first = r;
    }
    return { ...(first ?? { verdict: "passed" }), calls: budget.calls, processes: budget.processes };
  },
};

async function engine(dist) {
  if (!dist) throw Error("Historical arms require an explicit path to a pinned build.");
  const file = join(dist, "rewa", "review.js");
  if (!existsSync(file)) throw Error("Missing engine: " + file);
  return (await import(pathToFileURL(file).href)).review;
}
const unified = await engine(join(root, "dist"));
const old = ARMS.includes("old-6d2d1fe") ? await engine(oldDist) : undefined;
const beta = ARMS.includes("beta-378150a") ? await engine(betaDist) : undefined;

const ledger = join(out, "ledger.jsonl");
const provenance = {
  head: spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).stdout.trim(),
  go: spawnSync("go", ["version"], { encoding: "utf8" }).stdout.trim(), node: process.version,
  engine: sha(readFileSync(join(root,"dist/rewa/review.js"))), utcPin: sha(utcPin), runner: sha(runner), oracle: sha(readFileSync(oracleFile)), candidates: sha(JSON.stringify(CANDIDATES)),
  arms: ARMS, started: new Date().toISOString(),
};
writeFileSync(join(out, "provenance.json"), JSON.stringify(provenance, null, 2) + "\n");

function engineArm(fn, name, dir) {
  if (!fn) return { verdict: "unavailable" };
  const t = Date.now();
  const r = fn({ suite: "escape", candidate: dir, runsDir: join(work, "runs-" + name) });
  const verdict = r.decision === "passed" ? "passed" : r.decision === "failed" ? "failed" : "incomplete";
  const witness = r.sequence?.calls?.length ?? (r.witness ? 1 : undefined);
  const calls = (r.checked ?? 0) * 2 + (r.sequenceChecked ?? 0);
  const processes = r.coverage?.freshProcesses !== undefined ? r.coverage.freshProcesses + 4 : (r.sequenceChecked ? 4 : 2);
  return { verdict, witness, calls, processes, ms: Date.now() - t, reason: r.failure?.kind ?? r.reason };
}

for (const c of CANDIDATES) {
  const dir = join(work, c.id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "escape.go"), c.code);
  const results = {};
  results.unified = engineArm(unified, "unified", dir);
  if (ARMS.includes("old-6d2d1fe")) results["old-6d2d1fe"] = engineArm(old, "old", dir);
  if (ARMS.includes("beta-378150a")) results["beta-378150a"] = engineArm(beta, "beta", dir);
  const budget = { calls: results.unified.calls, processes: results.unified.processes };
  const bin = ARMS.some(a => a in arms) && build(join(work, "b-" + c.id), c.code);
  for (const name of Object.keys(arms).filter(a => ARMS.includes(a))) {
    const t = Date.now();
    if (name.startsWith("random-") && (!budget.calls || !budget.processes || budget.calls < budget.processes)) {
      results[name] = { verdict: "incomplete", reason: "unmatched-budget" };
      continue;
    }
    results[name] = bin ? { ...arms[name](bin, budget), ms: Date.now() - t } : { verdict: "incomplete", reason: "build-failure" };
  }
  const row = { id: c.id, truth: c.truth, category: c.category, hidden: c.hidden ?? false, results };
  appendFileSync(ledger, JSON.stringify(row) + "\n");
  console.log(c.id.padEnd(34), c.truth.padEnd(7), Object.entries(results).map(([k, v]) => k + "=" + v.verdict).join(" "));
}

// Summary per arm.
const rows = readFileSync(ledger, "utf8").trim().split("\n").map(l => JSON.parse(l));
const summary = {};
for (const arm of ["unified", ...ARMS.filter(a => a !== "unified")]) {
  const s = { truePositive: 0, falsePass: 0, trueNegative: 0, falseFail: 0, incomplete: 0, unavailable: 0, buggy: 0, correct: 0, witnessLengths: [], calls: 0, ms: 0 };
  for (const r of rows) {
    const v = r.results[arm];
    if (!v) continue;
    if (r.truth === "buggy") s.buggy++; else s.correct++;
    if (v.verdict === "unavailable") { s.unavailable++; continue; }
    if (v.verdict === "incomplete") { s.incomplete++; continue; }
    if (r.truth === "buggy") v.verdict === "failed" ? s.truePositive++ : s.falsePass++;
    else v.verdict === "passed" ? s.trueNegative++ : s.falseFail++;
    if (v.witness) s.witnessLengths.push(v.witness);
    s.calls += v.calls ?? 0;
    s.ms += v.ms ?? 0;
  }
  summary[arm] = s;
}
writeFileSync(join(out, "summary.json"), JSON.stringify({ provenance, summary }, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 1));
if (Object.values(summary).some(s => s.incomplete || s.unavailable)) process.exitCode = 3;
rmSync(work, { recursive: true, force: true, maxRetries: 3 });
