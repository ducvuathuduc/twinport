#!/usr/bin/env node
// REWA walkthrough on the date-fns isValid example (task 6.1; design 11.4, 11.6).
//
//   npm run rewa:demo            (or: node scripts/demo/rewa-demo.mjs)
//
// Setup it does when needed: `npm run build` when dist/ is missing, and a
// clone of date-fns at the pinned commit into vendor/date-fns. Then it runs
// each step as its own CLI process, prints the command, the expected and the
// actual exit code and the evidence path, and stops on an unexpected exit.
// Everything it writes goes to runs/demo-<UTC time>/, including manifest.json
// (one row per step: argv, exit, ms, stdout file). No step needs a key or a
// model call. Without Go the check steps are expected to exit 3
// (incomplete: toolchain) and the walkthrough says so.

import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const COMMIT = "a9739fb3e5384a810e90d7376446f6d84ecc5029";
const EX = "examples/date-fns-isvalid";
const CONTRACT = `${EX}/rewa.contract.json`;
const isWin = process.platform === "win32";
const npm = isWin ? "npm.cmd" : "npm";

const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*$/, "").replace("T", "-");
const runId = `demo-${stamp}-${randomBytes(2).toString("hex")}`;
const out = `runs/${runId}`;
mkdirSync(out, { recursive: true });
const manifest = { schema: "rewa.demo-manifest/1", run: runId, startedAt: new Date().toISOString(), machine: {}, steps: [] };

function sh(cmd, args, opts = {}) {
  return spawnSync(cmd, args, { encoding: "utf8", shell: isWin && cmd.endsWith(".cmd"), ...opts });
}

function goEnv() {
  const env = { ...process.env };
  const home = process.env.USERPROFILE ?? process.env.HOME ?? "";
  const local = join(home, ".local", "go", "bin");
  if (sh("go", ["version"], { env }).status !== 0 && existsSync(local)) env.PATH = `${local}${isWin ? ";" : ":"}${env.PATH ?? env.Path ?? ""}`;
  if (isWin) env.Path = env.PATH;
  return env;
}
const env = goEnv();

function line(s = "") {
  process.stdout.write(`${s}\n`);
  appendFileSync(join(out, "walkthrough.log"), `${s}\n`);
}

// --- Setup -----------------------------------------------------------------
const goV = sh("go", ["version"], { env });
const hasGo = goV.status === 0;
manifest.machine = { platform: process.platform, arch: process.arch, node: process.version, go: hasGo ? goV.stdout.trim() : "missing" };
line(`REWA walkthrough  run ${runId}  node ${process.version}  ${hasGo ? goV.stdout.trim() : "Go: missing (checks will be incomplete: toolchain)"}`);
if (!existsSync("dist/rewa-cli.js")) {
  line("setup: dist/ is missing, running npm run build");
  const b = sh(npm, ["run", "build"], { stdio: "inherit" });
  if (b.status !== 0) process.exit(1);
}
if (!existsSync("vendor/date-fns/.git")) {
  line(`setup: cloning date-fns into vendor/date-fns at ${COMMIT.slice(0, 7)}`);
  const c = sh("git", ["clone", "--quiet", "https://github.com/date-fns/date-fns.git", "vendor/date-fns"], { stdio: "inherit" });
  if (c.status !== 0) process.exit(1);
}
const head = sh("git", ["-C", "vendor/date-fns", "rev-parse", "HEAD"]).stdout.trim();
if (head !== COMMIT) {
  line(`setup: checking out date-fns ${COMMIT.slice(0, 7)}`);
  if (sh("git", ["-C", "vendor/date-fns", "checkout", "--quiet", "--detach", COMMIT], { stdio: "inherit" }).status !== 0) process.exit(1);
}

// --- Steps -----------------------------------------------------------------
const C = hasGo ? (x) => x : () => 3;
let n = 0;
function step(title, args, expect, why) {
  n++;
  const argv = ["node", "dist/rewa-cli.js", ...args];
  line("");
  line(`[${n}] ${title}`);
  line(`$ ${argv.map((a) => (/^[\w./:=,@+#-]+$/.test(a) ? a : `"${a}"`)).join(" ")}`);
  const t0 = Date.now();
  const r = spawnSync(process.execPath, argv.slice(1), { encoding: "utf8", env });
  const ms = Date.now() - t0;
  const file = join(out, `step-${String(n).padStart(2, "0")}.out.txt`);
  writeFileSync(file, r.stdout ?? "");
  for (const l of (r.stdout ?? "").trimEnd().split("\n")) line(`  ${l}`);
  const ok = r.status === expect;
  line(`  exit ${r.status}, expected ${expect} (${why})  ${ms} ms  ${ok ? "OK" : "UNEXPECTED"}  stdout: ${file.replace(/\\/g, "/")}`);
  manifest.steps.push({ n, title, argv, expectedExit: expect, exit: r.status, ms, stdout: file.replace(/\\/g, "/"), stdoutSha256: createHash("sha256").update(r.stdout ?? "").digest("hex") });
  writeFileSync(join(out, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  if (!ok) {
    process.stderr.write(r.stderr ?? "");
    line(`stopped: step ${n} exited ${r.status}, expected ${expect}`);
    process.exit(1);
  }
  return r.stdout ?? "";
}
const runs = ["--runs-dir", out];

step("Open the committed Relate store from a fresh process and ask what the caller format still needs", ["graph", "next", "--caller", "format"], 0, "answer printed");
step("Check the legacy port (it passed its own 5 Go tests)", ["check", "--contract", CONTRACT, "--candidate", `${EX}/ports/legacy`, ...runs, "--run-id", "legacy"], C(1), "failed");
step("Check the corrected port: the original trace passes, the year-0001 trace does not", ["check", "--contract", CONTRACT, "--candidate", `${EX}/ports/corrected`, ...runs, "--run-id", "corrected"], C(1), "failed");
const replay = hasGo ? JSON.parse(readFileSync(join(out, "corrected", "check.json"), "utf8")).replay : undefined;
if (hasGo && replay !== undefined) {
  const args = replay.slice(2);
  step("Replay the printed witness command unchanged", [...args, ...runs, "--run-id", "corrected-replay"], 1, "same Witness");
}
step("Check the hand-edited repair on the two isValid Obligations only (a unit-scoped pass)", ["check", "--contract", CONTRACT, "--candidate", `${EX}/ports/fixed-year1`, "--only", "ISVALID-RANGE-001,ISVALID-YEAR1-001", ...runs, "--run-id", "fixed-scoped"], C(0), "passed for that scope");
step("Check the same repair against the whole Contract", ["check", "--contract", CONTRACT, "--candidate", `${EX}/ports/fixed-year1`, ...runs, "--run-id", "fixed-full"], 3, "incomplete: FORMAT-THROW-001 has no Oracle");
if (hasGo) {
  step("Verify the unit-scoped receipt against the whole Contract", ["verify", "--receipt", `${out}/fixed-scoped/receipt.json`, "--contract", CONTRACT, "--candidate", `${EX}/ports/fixed-year1`, ...runs], 3, "incomplete: the caller Obligation is missing");
  const scratch = `${out}/scratch-candidate`;
  cpSync(`${EX}/ports/fixed-year1`, scratch, { recursive: true });
  const f = join(scratch, "isvalid.go");
  writeFileSync(f, `${readFileSync(f, "utf8")} `);
  line("");
  line(`edit: appended one byte (a space) to ${f.replace(/\\/g, "/")}`);
  step("Verify the same receipt on the edited copy", ["verify", "--receipt", `${out}/fixed-scoped/receipt.json`, "--contract", CONTRACT, "--candidate", scratch, ...runs], 4, "invalid: candidateSha256 changed");
}
// --- Content checks: the exit codes alone do not prove the walkthrough ------
// Each line below is read from the files this run wrote, not from memory.
const facts = [];
function fact(label, ok, value) {
  facts.push({ label, ok, value });
  line(`  ${ok ? "OK " : "BAD"} ${label}: ${value}`);
}
const stdoutOf = (k) => readFileSync(manifest.steps[k - 1].stdout, "utf8");
line("");
line("[check] content of the captured outputs");
const s1 = stdoutOf(1);
fact("graph next rank 1", /^1\. ISVALID-YEAR1-001 failed .*format\/index\.ts:370 \(static\)/m.test(s1), "ISVALID-YEAR1-001 failed via format/index.ts:370 (static)");
fact("graph next rank 2 is the caller gap", /^2\. FORMAT-THROW-001 incomplete \(missing-oracle\) required public/m.test(s1), "FORMAT-THROW-001 incomplete (missing-oracle)");
fact("graph next witness", /witness ev:date-fns\.isValid\.ts-go:ISVALID-YEAR1-001:g1: input datetime ms=-62135596800000/.test(s1), "0001-01-01T00:00:00Z on year-0001.trace:6");
if (hasGo) {
  const cj = (id) => JSON.parse(readFileSync(`${out}/${id}/check.json`, "utf8"));
  const ob = (c, id) => c.obligations.find((o) => o.id === id);
  const legacy = cj("legacy");
  const lr = ob(legacy, "ISVALID-RANGE-001");
  fact("legacy RANGE", lr.status === "failed" && lr.failed === 10 && lr.cases === 118, `${lr.status} ${lr.failed}/${lr.cases} on range.trace`);
  const corr = cj("corrected");
  const cr = ob(corr, "ISVALID-RANGE-001");
  const cy = ob(corr, "ISVALID-YEAR1-001");
  fact("corrected RANGE", cr.status === "passed" && cr.passed === 118 && cr.cases === 118, `${cr.status} ${cr.passed}/${cr.cases} on range.trace`);
  fact("corrected YEAR1", cy.status === "failed" && cy.passed === 26 && cy.cases === 27, `${cy.status} ${cy.passed}/${cy.cases} on year-0001.trace`);
  const w = corr.witnesses[0];
  fact("corrected witness", w.obligation === "ISVALID-YEAR1-001" && w.input[0].v.ms === "-62135596800000" && w.expected.value.v === true && w.actual.value.v === false, "0001-01-01: TypeScript true, Go false");
  const rep = cj("corrected-replay");
  fact("replay reproduces the witness", rep.status === "failed" && JSON.stringify(rep.witnesses[0].input) === JSON.stringify(w.input), `${rep.status}, same input`);
  const sc = cj("fixed-scoped");
  fact("repair, unit scope", sc.status === "passed" && sc.scope.complete === false && sc.counts.passed === 145 && sc.counts.failed === 0, `${sc.status} ${sc.counts.passed} cases, scope ${sc.scope.obligations.join(",")}`);
  const full = cj("fixed-full");
  const fo = ob(full, "FORMAT-THROW-001");
  fact("repair, whole Contract", full.status === "incomplete" && fo.reasons.includes("missing-oracle"), `${full.status}: FORMAT-THROW-001 ${fo.reasons.join(",")}`);
  fact("verify names the caller gap", /missing: FORMAT-THROW-001/.test(stdoutOf(7)), "missing: FORMAT-THROW-001");
  const s8 = stdoutOf(8);
  const receiptSha = JSON.parse(readFileSync(`${out}/fixed-scoped/receipt.json`, "utf8")).candidateSha256;
  fact("stale receipt", /^INVALID/.test(s8) && s8.includes(`receipt has ${receiptSha}`), `invalid candidateSha256, receipt ${receiptSha.slice(0, 12)}…`);
}
manifest.facts = facts;
if (facts.some((f) => !f.ok)) {
  writeFileSync(join(out, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  line("stopped: a content check failed");
  process.exit(1);
}
manifest.finishedAt = new Date().toISOString();
writeFileSync(join(out, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
line("");
line(`done: ${manifest.steps.length} steps, every exit and ${facts.length} content checks as expected. Evidence: ${out.replace(/\\/g, "/")}/manifest.json`);
