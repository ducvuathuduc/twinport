import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalDigest, canonicalJson, sha256Hex } from "./canonical.js";
import { type CompilerDiagnostic, CargoError, buildCargo, cargoVersion, formatCargoRegression, snapshotCargo } from "./cargo.js";
import * as escape from "./escape-targets.js";
import { rustRequiresFullSchedule } from "./cargo-state.js";
import { type Call, type ScheduleMode, PATTERNS, ddmin, planSequences, scheduleOptions } from "./sequence.js";

const root = fileURLToPath(new URL("../../review/", import.meta.url));
const assets = ["contract.json", "oracle.cjs", "main.go"];
// Review source, inputs and runner changes before accepting a new digest.
const pins = {
  float: [
    "506a4fbe2cca5e84fb3a42d57e076abba5987ed33891df7e88effd9f75c37cee",
    "2b8af3781bcd1371a252d21f09aa95023b966d0dd6f9285179ff5d55a18529bc",
  ],
  integer: [
    "753ca6b5c0de97f490a5bc2f11bb48d1b7e3679d8739843716829faf97b63583",
    "1d9c73bacd8592bb77ee87301875e2e481a1133174b09e51ab4aa3f97d53f936",
  ],
  date: [
    "d384e5db3af233571e53f8fc73c262acb00e667b2aec6b738c096f870e6c1129",
    "c7a41b5b7f8295c5d990de13ebd4833fd030600879bbf9462f74972da968985f",
    "8492ea43948b8b17fc29c293598e4deb6a988929459f314f4f060d00d9d75086",
  ],
  escape: [
    "db4744898401bd5d7be7460b0f87e21653a20c1029bb61d0b33a330d33265200",
    "daf355fbddc1b9bc55b5e443a61734f4ff9b126b17962ad8176a3b3f73782fcf",
    "3a30c6453fc6c3c1617bd0ddf360dad0ee6ada202297f8ac7146f634ad73e90a",
  ],
};
export type Suite = keyof typeof pins;

/** Machine-readable reason. Exit codes: 0 passed, 1 failed, 2 usage, 3 incomplete, 4 invalid evidence. */
export type FailureKind =
  | "invalid-input" | "output-inside-candidate" | "unsupported-candidate" | "toolchain-unavailable"
  | "untrusted-asset" | "build-failure" | "candidate-timeout" | "protocol-violation" | "oracle-failure" | "unsupported-construct"
  | "runner-failure" | "permission-denied" | "candidate-changed" | "stale-evidence"
  | "behavioral-mismatch" | "side-effect" | "candidate-crash";
export type Decision = "passed" | "failed" | "usage" | "incomplete" | "invalid";
export const EXIT_CODES: Record<Decision, number> = { passed: 0, failed: 1, usage: 2, incomplete: 3, invalid: 4 };

// Keep the original table comparable. Exercise normalization, presentation and
// joined emoji together in the escape sequence pool, including script controls.
export const UNICODE_PROBE = { op: "escape", value: "e\u0301é ✈\ufe0f 👩🏽\u200d💻<&" };
export const REVIEW_DEFAULTS = { seed: 20261219, budget: 12000, sessions: 160, randomCalls: 512, shrinkRuns: 300 };
const LIMITS = { seed: 0xffffffff, budget: 200000, sessions: 1024, randomCalls: 20000, shrinkRuns: 5000 };

export interface ReviewOptions {
  target?: "go" | "cargo" | escape.ExtraTarget;
  member?: string;
  onCargoRead?: (path: string) => void;
  /** Local consumers may inspect oracle outputs after the review verifies the pinned assets. */
  onOracleTable?: (values: readonly string[]) => void;
  suite: Suite; candidate: string; input?: string; challenge?: string; verify?: string; runsDir: string;
  /** Request the full schedule even when static analysis finds no state. */
  schedule?: "full";
  /** Seed for partner order and the random tail. */
  seed?: number;
  /** Calls across anchor sessions. */
  budget?: number;
  /** Fresh processes for anchor and short sessions. Required sequences are extra. */
  sessions?: number;
  /** Random calls appended to the warm stream. */
  randomCalls?: number;
  /** Candidate runs spent on reduction. */
  shrinkRuns?: number;
}
interface Sample { op: string; value: string; group?: string }
type Outcome = [string, string, string];

class Stop extends Error {
  constructor(readonly decision: Exclude<Decision, "passed" | "failed">, readonly kind: FailureKind, message: string) { super(message); }
}

function loadSuite(suite: Suite) {
  if (!Object.hasOwn(pins, suite)) throw new Stop("usage", "invalid-input", "Choose date, escape, integer or float.");
  const bytes = assets.slice(0, pins[suite].length).map((name, i) => {
    let contents: Buffer;
    try { contents = readFileSync(join(root, suite, name)); }
    catch { throw new Stop("incomplete", "untrusted-asset", "Missing " + name + ". Restore the pinned package."); }
    if (sha256Hex(contents) !== pins[suite][i]) throw new Stop("incomplete", "untrusted-asset", "Untrusted " + name + ". Restore the pinned package.");
    return contents;
  });
  const contract: { cases: Sample[]; caller: string; source: string; effects: { stdout: string; stderr: string } } = JSON.parse(bytes[0].toString());
  return { contract, runner: bytes[2], oracle: bytes[1] };
}

function snapshot(dir: string, target: "go" | escape.ExtraTarget) {
  let files: string[];
  try {
    if (!lstatSync(dir).isDirectory()) throw new Stop("usage", "unsupported-candidate", "Expected a real candidate directory.");
    files = readdirSync(dir).sort();
  } catch (e) {
    if (e instanceof Stop) throw e;
    const code = (e as NodeJS.ErrnoException).code;
    if (code === "EACCES" || code === "EPERM") throw new Stop("incomplete", "permission-denied", "Cannot read the candidate directory.");
    throw new Stop("usage", "unsupported-candidate", "Candidate directory not found.");
  }
  if (target !== "go") {
    const name = escape.fileFor(target);
    if (files.length !== 1 || files[0] !== name)
      throw new Stop("usage", "unsupported-candidate", "Use a standalone folder containing just " + name + ".");
    const path = join(dir, name);
    const stat = lstatSync(path);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > 131072)
      throw new Stop("usage", "unsupported-candidate", "Expected a regular source file up to 128 KiB.");
    const bytes = readFileSync(path);
    const code = bytes.toString("utf8");
    if (!Buffer.from(code).equals(bytes)) throw new Stop("usage", "unsupported-candidate", "Expected UTF-8 source.");
    return [{ name, code }];
  }
  // Test and module files may sit beside the package; Go never builds them into it.
  files = files.filter(name => !name.endsWith("_test.go") && name !== "go.mod" && name !== "go.sum");
  if (!files.length || files.length > 32) throw new Stop("usage", "unsupported-candidate", "Supply 1 to 32 Go source files.");
  return files.map(name => {
    const path = join(dir, name);
    const stat = lstatSync(path);
    if (stat.isDirectory())
      throw new Stop("usage", "unsupported-candidate", "Found directory " + name + " in the candidate. Review needs a flat Go package. Older REWA builds wrote runs/ there; move it outside the candidate.");
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > 131072 ||
        !/^[a-zA-Z][a-zA-Z0-9_]*\.go$/.test(name))
      throw new Stop("usage", "unsupported-candidate", "Use a flat directory of production .go files only. Check " + name);
    const bytes = readFileSync(path);
    const code = bytes.toString();
    if (!Buffer.from(code).equals(bytes) || /^[ \t]*\/\/go:|^[ \t]*\/\/line \S*:\d|\/\*line \S*:\d|^[ \t]*\/\/\s*\+build/m.test(code))
      throw new Stop("usage", "unsupported-candidate", "Unsupported compiler directive (//go:, //line, // +build) or non-UTF-8 text in " + name);
    return { name, code };
  });
}

/**
 * The go.mod of the module the package belongs to (beside it, or the nearest one above it)
 * sets the language version the package compiles with, for example loop variable scope
 * before and after 1.22 and panic(nil) before 1.21. Review parses it with Go itself
 * (`go mod edit -json`), builds with that version and binds the file into the candidate
 * digest. A go.mod Go cannot parse, a go line below 1.18 and godebug settings are refused.
 */
function moduleOf(dir: string, cwd: string): { goVersion: string; text: string; path: string } | undefined {
  let path: string | undefined;
  for (let d = resolve(dir); ; d = dirname(d)) {
    if (existsSync(join(d, "go.mod"))) { path = join(d, "go.mod"); break; }
    if (dirname(d) === d) break;
  }
  if (!path) return undefined;
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.size > 262144) throw new Stop("usage", "unsupported-candidate", "The module's go.mod must be a regular file under 256 KiB: " + path);
  const text = readFileSync(path, "utf8");
  const check = join(cwd, "modcheck");
  mkdirSync(check, { recursive: true });
  writeFileSync(join(check, "go.mod"), text);
  const r = spawn(check, "go", ["mod", "edit", "-json"], "", 30000);
  let info: { Go?: string; GoDebug?: unknown[] } | undefined;
  try { info = JSON.parse(r.stdout); } catch { /* reported below */ }
  if (r.status !== 0 || !info) throw new Stop("usage", "unsupported-candidate", "Go cannot parse " + path + ". " + r.stderr.split(/\r?\n/).filter(Boolean).slice(0, 2).join(" ").slice(0, 300));
  if (info.GoDebug?.length || /^\s*godebug\s/m.test(text)) throw new Stop("usage", "unsupported-candidate", "godebug lines in " + path + " change runtime behavior; review cannot pin them.");
  const goVersion = info.Go ?? "1.16";
  const m = /^1\.(\d+)/.exec(goVersion);
  if (!m || +m[1] < 18) throw new Stop("usage", "unsupported-candidate", "The module " + path + " declares go " + goVersion + "; review needs go 1.18 or later.");
  return { goVersion, text, path };
}

/**
 * A file named *_GOOS.go, *_GOARCH.go or *_GOOS_GOARCH.go builds only on some platforms, so a
 * review on one OS would certify a different package than another OS builds. Refused.
 */
function rejectPlatformFiles(cwd: string, names: string[]) {
  const r = spawn(cwd, "go", ["tool", "dist", "list"], "", 30000);
  if (r.status !== 0) throw new Stop("incomplete", "toolchain-unavailable", "go tool dist list failed. " + r.stderr.slice(0, 200));
  const oses = new Set<string>(), arches = new Set<string>();
  for (const line of r.stdout.split(/\r?\n/)) {
    const [os, arch] = line.trim().split("/");
    if (os && arch) { oses.add(os); arches.add(arch); }
  }
  for (const name of names) {
    const parts = name.slice(0, -3).split("_");
    const last = parts.at(-1)!, prev = parts.at(-2);
    if (parts.length > 1 && (oses.has(last) || arches.has(last) || (prev !== undefined && parts.length > 2 && oses.has(prev) && arches.has(last))))
      throw new Stop("usage", "unsupported-candidate", name + " builds only on some platforms. Merge it into a file without an OS or architecture suffix.");
  }
}

/** Resolves links on the longest existing prefix, so a path that does not exist yet can still be compared. */
function canonical(path: string): string {
  let head = resolve(path);
  const tail: string[] = [];
  while (!existsSync(head)) {
    const up = dirname(head);
    if (up === head) break;
    tail.unshift(basename(head));
    head = up;
  }
  return join(existsSync(head) ? realpathSync.native(head) : head, ...tail);
}

export function containsPath(base: string, target: string): boolean {
  const rel = relative(base, target);
  return rel === "" || (!isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + sep));
}

/** True when writing under runsDir could change the candidate directory. */
export function outputInsideCandidate(candidate: string, runsDir: string): boolean {
  return containsPath(canonical(candidate), canonical(runsDir));
}

interface Proc { status: number | null; stdout: string; stderr: string; timedOut: boolean; overflow: boolean; error?: string }

// Disposable copy, no shell, credential environment, module downloads or user Go
// configuration. The subprocess still has OS permissions of the current user.
function spawn(cwd: string, command: string, args: string[], input = "", timeout = 10000, extra: Record<string, string> = {}): Proc {
  const env: NodeJS.ProcessEnv = {
    TZ: "UTC", LANG: "C", CGO_ENABLED: "0", GOPROXY: "off", GOENV: "off", GOWORK: "off",
    GOTOOLCHAIN: "local", GOMAXPROCS: "2", GOSUMDB: "off", ...extra,
  };
  for (const key of ["PATH","HOME","USERPROFILE","SystemRoot","LOCALAPPDATA","APPDATA","TEMP","TMP","TMPDIR","GOCACHE","GOROOT","RUSTUP_HOME","CARGO_HOME"])
    if (process.env[key]) env[key] = process.env[key];
  const r = spawnSync(command, args, { cwd, env, input, timeout, killSignal: "SIGKILL",
    windowsHide: true, encoding: "utf8", maxBuffer: 1024 * 1024 });
  const code = (r.error as NodeJS.ErrnoException | undefined)?.code;
  return { status: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "", timedOut: code === "ETIMEDOUT", overflow: code === "ENOBUFS", error: r.error?.message };
}

function rows(text: string, count: number): Outcome[] | undefined {
  try {
    const data = JSON.parse(text);
    if (Array.isArray(data) && data.length === count &&
        data.every(row => Array.isArray(row) && row.length === 3 && row.every(x => typeof x === "string"))) return data;
  } catch { /* reported by the caller */ }
  return undefined;
}

const NUMBER = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/;
function validRow(suite: Suite, op: unknown, value: unknown): boolean {
  if (typeof value !== "string" || value.length > 1024 || /[\uD800-\uDFFF]/u.test(value)) return false;
  if (suite === "escape") return op === "escape";
  if (suite === "float") return op === "calculate" &&
    (["nan", "inf", "-inf"].includes(value) || NUMBER.test(value));
  if (suite === "integer") {
    const parts = value.split(":");
    return op === "calculate" && parts.length === 2 && parts.every(n =>
      /^(0|-?[1-9][0-9]{0,18})$/.test(n) && BigInt.asIntN(64, BigInt(n)) === BigInt(n));
  }
  return op === "string" || (op === "format" && value === "invalid") ||
    (op === "float" && ["nan","inf","-inf"].includes(value)) ||
    (typeof op === "string" && ["format","datetime","float"].includes(op) &&
      NUMBER.test(value) && Number.isFinite(+value) &&
      (op !== "datetime" || (Number.isSafeInteger(+value) && Math.abs(+value) <= 8640000000000000)));
}

function row(suite: Suite, data: unknown, where: string): Sample {
  const r = data as Record<string, unknown> | null;
  if (!r || typeof r !== "object" || Array.isArray(r) || Object.keys(r).length !== 2 || !validRow(suite, r.op, r.value))
    throw new Stop("usage", "invalid-input", "Unsupported reviewer input at " + where + ". See review/README.md.");
  return { op: r.op as string, value: r.value as string, group: "reviewer" };
}

/**
 * Reviewer-controlled cases and sequences are additive. A file can never remove a
 * required row. An array is a list of table rows. An object may hold `cases` and
 * `sequences`; every listed sequence must run in full in a fresh process.
 */
function challenges(file: string, suite: Suite): { cases: Sample[]; sequences: Call[][] } {
  let data: unknown;
  try {
    const stat = lstatSync(file);
    if (!stat.isFile() || stat.size > 262144) throw Error();
    data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(file)).replace(/^\uFEFF/, ""));
  } catch {
    throw new Stop("usage", "invalid-input", "Expected a JSON file of reviewer inputs under 256 KiB.");
  }
  if (Array.isArray(data)) {
    if (!data.length || data.length > 256) throw new Stop("usage", "invalid-input", "Supply 1 to 256 extra inputs.");
    return { cases: data.map((r, i) => row(suite, r, "row " + (i + 1))), sequences: [] };
  }
  const obj = data as Record<string, unknown> | null;
  if (!obj || typeof obj !== "object" || Object.keys(obj).some(k => k !== "cases" && k !== "sequences"))
    throw new Stop("usage", "invalid-input", "Use an array of rows or an object with cases and sequences only.");
  const cases = obj.cases === undefined ? [] : obj.cases;
  const sequences = obj.sequences === undefined ? [] : obj.sequences;
  if (!Array.isArray(cases) || cases.length > 256 || !Array.isArray(sequences) || sequences.length > 64 ||
      cases.length + sequences.length === 0)
    throw new Stop("usage", "invalid-input", "Supply up to 256 cases and up to 64 sequences, at least one in total.");
  let total = 0;
  const seqs = sequences.map((s, i) => {
    if (!Array.isArray(s) || !s.length || s.length > 256) throw new Stop("usage", "invalid-input", "Sequence " + (i + 1) + " needs 1 to 256 calls.");
    total += s.length;
    return s.map((c, j) => {
      const { op, value } = row(suite, c, "sequence " + (i + 1) + " call " + (j + 1));
      return { op, value };
    });
  });
  if (total > 4096) throw new Stop("usage", "invalid-input", "Sequences may hold at most 4096 calls in total.");
  return { cases: cases.map((r, i) => row(suite, r, "case " + (i + 1))), sequences: seqs };
}

function option(o: ReviewOptions, name: keyof typeof LIMITS): number {
  const v = o[name] ?? REVIEW_DEFAULTS[name];
  if (!Number.isSafeInteger(v) || v < 0 || v > LIMITS[name])
    throw new Stop("usage", "invalid-input", name + " must be an integer from 0 to " + LIMITS[name] + ".");
  return v;
}

const engineFiles = ["review.js", "sequence.js", "canonical.js", "escape-targets.js", "cargo.js", "cargo-deps.js", "cargo-state.js"].map(f => fileURLToPath(new URL("./" + f, import.meta.url)));
function engineDigest(): string {
  return sha256Hex(Buffer.concat(engineFiles.map(f => existsSync(f) ? readFileSync(f) :
    readFileSync(f.replace(/\.js$/, ".ts")))));
}

// A crashed process has no rows; compare it as null instead of throwing.
const same = (a: unknown, b: unknown) => canonicalJson([a ?? null]) === canonicalJson([b ?? null]);

interface Effect { process: string; stream: "stdout" | "stderr" | "files" | "goroutines"; sample: string }
interface Crash { process: string; calls: number; detail: string }

function run(o: ReviewOptions, cwd: string) {
  const { suite, input, verify, target = "go" } = o;
  if (!["go", "cargo", "rust", "python"].includes(target) ||
      (suite === "date" && target !== "go") || (suite === "integer" && target === "go") ||
      (suite === "float" && target !== "rust" && target !== "cargo"))
    throw new Stop("usage", "unsupported-candidate", "Date requires Go. Integer supports Cargo, Rust and Python. Float requires Rust or Cargo.");
  if (o.member !== undefined && (target !== "cargo" || !/^[A-Za-z_][A-Za-z0-9_-]{0,63}$/.test(o.member)))
    throw new Stop("usage", "invalid-input", "Select a Cargo package by name with --target cargo --member NAME.");
  const operation = suite === "integer" || suite === "float" ? "calculate" : "escape";
  const { contract, runner, oracle } = loadSuite(suite);
  const settings = {
    seed: option(o, "seed"), budget: option(o, "budget"), sessions: option(o, "sessions"),
    randomCalls: option(o, "randomCalls"), shrinkRuns: option(o, "shrinkRuns"),
  };
  const builtInCases = [...contract.cases];
  if (suite === "escape") builtInCases.push({op:"escape", value:"'", group:"single character"});
  if (suite === "integer") {
    for (const value of ["2147483647:1", "2147483648:0", "-2147483648:1", "-2147483649:0"])
      builtInCases.push({op:"calculate", value, group:"signed 32-bit boundary"});
  }
  const reviewer = o.challenge === undefined ? { cases: [], sequences: [] } : challenges(o.challenge, suite);
  const cases = [...builtInCases, ...reviewer.cases];
  let extra: Sample | undefined;
  if (input !== undefined) {
    const op = suite === "date" ? "format" : operation;
    if (!validRow(suite, op, input))
      throw new Stop("usage", "invalid-input", suite === "integer" ? "Use a:b with two canonical signed 64-bit integers." :
        suite === "float" ? "Use a decimal binary64 input, nan, inf or -inf." :
        "Use a finite millisecond timestamp or invalid for date, or up to 1024 characters for escape.");
    extra = { op, value: input, group: "extra" };
    cases.push(extra);
  }
  const readCandidate = () => target === "cargo" ? snapshotCargo(o.candidate, o.onCargoRead) : snapshot(o.candidate, target);
  const files = readCandidate();
  for (let p = resolve(o.runsDir); ; p = dirname(p)) {
    if (existsSync(p)) {
      if (!lstatSync(p).isDirectory()) throw new Stop("usage", "invalid-input", "The runs directory is, or lies below, an existing file. Choose a directory for --runs-dir.");
      break;
    }
    if (dirname(p) === p) break;
  }
  if (outputInsideCandidate(o.candidate, o.runsDir))
    throw new Stop("usage", "output-inside-candidate", "The runs directory is inside the candidate. Choose --runs-dir outside it, so review never changes the code it checks.");
  if (!process.env.PATH) throw new Stop("incomplete", "toolchain-unavailable", "No toolchain search path is configured.");
  const tool = target === "go" ? "go" : target === "python" ? escape.python : "rustc";
  const flags = target === "go" ? ["version"] : target === "python" ?
    ["-I","-S","-B","-c","import sys; print(sys.version)"] : ["-vV"];
  const version = target === "cargo" ? {status:0, stdout:cargoVersion()} : spawn(cwd, tool, flags);
  const runtime = version.stdout.trim();
  if (version.status !== 0 || !runtime) throw new Stop("incomplete", "toolchain-unavailable", tool + " is not available on PATH.");
  const platform = target === "go" ? runtime.split(" ").at(-1) ?? "unknown" :
    target === "python" ? process.platform + "/" + process.arch : /^host: (.+)$/m.exec(runtime)?.[1] ?? "unknown";
  const mod = target === "go" ? moduleOf(o.candidate, cwd) : undefined;
  if (target === "go") rejectPlatformFiles(cwd, files.map(f => f.name));
  const candidateDigest = canonicalDigest(mod ? { files, goMod: mod.text } : files);

  // Priority order: reviewer rows, the literal input, then the pinned table.
  const sourceProbes = suite !== "escape" ? [] : target === "rust" || target === "cargo"
    ? [UNICODE_PROBE, { op: "escape", value: "Hải Phòng 👩🏽‍💻<&" }] : [UNICODE_PROBE];
  const values = [...reviewer.cases, ...(extra ? [extra] : []), ...builtInCases, ...sourceProbes]
    .map(({ op, value }) => ({ op, value }));
  if (o.schedule !== undefined && o.schedule !== "full")
    throw new Stop("usage", "invalid-input", "The explicit schedule must be full.");
  const fullRequested = o.schedule === "full" || o.challenge !== undefined ||
    o.budget !== undefined || o.sessions !== undefined || o.randomCalls !== undefined;
  const binding = {
    schema: "rewa.review-receipt/5", suite, source: contract.source, pins: pins[suite], candidate: candidateDigest,
    cases: canonicalDigest(cases), reviewer: canonicalDigest(reviewer), fullRequested,
    settings, effects: contract.effects,
    policy: "exact return, class and message; UTC; table twice; fresh-process anchor, short and required sessions; warm stream twice; stdout and stderr empty",
    target, member:o.member, platform, toolchain: { node: process.version, [target]: runtime, engine: engineDigest() },
  };
  let previous: unknown;
  if (verify !== undefined) {
    try {
      if (!lstatSync(verify).isFile() || lstatSync(verify).size > 65536) throw Error();
      previous = JSON.parse(readFileSync(verify,"utf8"));
      const { schedule, scheduleMode, ...saved } = (previous as {binding: Record<string, unknown>}).binding;
      if (!same(saved, binding) || typeof schedule !== "string" ||
          (scheduleMode !== "full" && scheduleMode !== "short")) throw Error();
    } catch {
      throw new Stop("invalid", "stale-evidence", "Receipt missing or stale. Check candidate, suite, inputs, settings and toolchain, then run a new review.");
    }
  }
  let cargo: ReturnType<typeof buildCargo> | undefined;
  let requiresFullSchedule = true;
  const portDir = join(cwd, "port");
  const binary = join(cwd, process.platform === "win32" ? "port.exe" : "port-bin");
  if (target === "go") {
    mkdirSync(portDir);
    for (const file of files) writeFileSync(join(portDir, file.name), file.code);
    writeFileSync(join(cwd, "main.go"), runner);
    mkdirSync(join(cwd, "aautc"));
    writeFileSync(join(cwd, "aautc", "pin.go"), utcPin);
    writeFileSync(join(cwd, "go.mod"), "module review\n\ngo " + (mod?.goVersion ?? "1.23") + "\n");
    const list = spawn(cwd, "go", ["list", "-json", "./port"], "", 30000);
    if (list.status !== 0) throw new Stop("incomplete", "build-failure", "Go list failed. " + list.stderr.slice(0, 500));
    const info = JSON.parse(list.stdout);
    const imports: string[] = info.Imports ?? [];
    if (info.Name !== "port" || info.GoFiles?.length !== files.length ||
        imports.some(x => !["time","math","fmt","strings","strconv"].includes(x)))
      throw new Stop("usage", "unsupported-candidate", "Only package port with time, math, fmt, strings and strconv imports is supported. Remove external calls and platform-specific files.");
    requiresFullSchedule = checkConstructs(cwd, files.map(f => join(portDir, f.name)));
    const build = spawn(cwd, "go", ["build", "-o", binary, "."], "", 120000);
    if (build.status !== 0) throw new Stop("incomplete", "build-failure", "Go build failed. " + build.stderr.slice(0, 500));
  } else if (target === "cargo") {
    cargo = buildCargo(cwd, files, escape.rustDriver(operation), o.member);
    requiresFullSchedule = !cargo.adaptiveEligible ||
      files.some(f => f.name.endsWith(".rs") && rustRequiresFullSchedule(f.code, true));
  } else {
    writeFileSync(join(cwd, files[0].name), files[0].code);
    const rust = target === "rust";
    if (rust) requiresFullSchedule = rustRequiresFullSchedule(files[0].code, false);
    writeFileSync(join(cwd, rust ? "main.rs" : "main.py"), rust ? escape.rustDriver(operation) : escape.pythonDriver(operation));
    const args = rust ? ["--edition=2021","main.rs","-o",binary] :
      ["-I","-B","-S","-c","compile(open('port.py', 'rb').read(), 'port.py', 'exec')"];
    const build = spawn(cwd, tool, args, "", 120000);
    if (build.status !== 0) throw new Stop("incomplete", "build-failure", tool + " failed. " + build.stderr.slice(0,500));
  }
  const program = target === "python" ? tool : cargo?.binary ?? binary;
  const args = target === "python" ? escape.pythonArgs(cwd, "main.py") : [];

  // Oracle: one Node process, a fresh module instance per session.
  const oracleDir = join(cwd, "oracle");
  mkdirSync(oracleDir);
  writeFileSync(join(oracleDir, "oracle.cjs"), oracle);
  writeFileSync(join(oracleDir, "driver.cjs"), driver);
  const expectFor = (sessions: Call[][]): Outcome[][] => {
    writeFileSync(join(oracleDir, "in.json"), JSON.stringify(sessions));
    rmSync(join(oracleDir, "out.json"), { force: true });
    const r = spawn(oracleDir, process.execPath, ["driver.cjs", "in.json", "out.json"], "", 120000);
    let out: unknown;
    try { out = JSON.parse(readFileSync(join(oracleDir, "out.json"), "utf8")); } catch { /* checked below */ }
    if (r.status !== 0 || !Array.isArray(out) || out.length !== sessions.length ||
        out.some((s, i) => rows(JSON.stringify(s), sessions[i].length) === undefined))
      throw new Stop("incomplete", "oracle-failure", "The pinned oracle did not return one observation per call. " + r.stderr.slice(0, 300));
    return out as Outcome[][];
  };
  const tableCalls = cases.map(({ op, value }) => ({ op, value }));

  const exec = join(cwd, "exec");
  mkdirSync(exec);
  const effects: Effect[] = [];
  const crashes: Crash[] = [];
  let counter = 0;
  // One fresh process. Undefined rows mean the process crashed before reporting.
  const replay = (calls: Call[], label: string, record = true, settle = 0): Outcome[] | undefined => {
    const obs = join(cwd, "obs-" + ++counter + ".json");
    const meta = join(cwd, "meta-" + counter + ".txt");
    // Generous limits: a crash such as a stack overflow can take seconds on a loaded machine,
    // and a timeout is reported as incomplete, never as a pass.
    const r = spawn(exec, program, args, target === "go" ? JSON.stringify(calls) : escape.encode(calls), calls.length > 2000 ? 120000 : 30000,
      { REWA_OBSERVATIONS: obs, REWA_META: meta, REWA_SETTLE_MS: String(settle) });
    if (r.error && !r.timedOut && !r.overflow) throw new Stop("incomplete", "runner-failure", r.error);
    if (r.timedOut) throw new Stop("incomplete", "candidate-timeout", "The candidate did not finish " + label + " within the time limit.");
    if (r.status === 70 && r.stderr.startsWith("rewa runner:"))
      throw new Stop("incomplete", "runner-failure", "The REWA runner failed. " + r.stderr.slice(0, 300));
    const left = readdirSync(exec);
    if (record && left.length) effects.push({ process: label, stream: "files", sample: left.slice(0, 5).join(", ") });
    for (const name of left) rmSync(join(exec, name), { recursive: true, force: true });
    if (r.overflow) {
      const stream = r.stderr.length > r.stdout.length ? "stderr" : "stdout";
      if (record) effects.push({ process: label, stream, sample: "more than 1 MiB of output; " + (stream === "stderr" ? r.stderr : r.stdout).slice(0, 120) });
      return undefined;
    }
    if (record && r.stdout) effects.push({ process: label, stream: "stdout", sample: r.stdout.slice(0, 200) });
    if (r.status !== 0) {
      // Keep only the leading lines: later stack lines carry heap addresses that
      // change between runs and would make every crash receipt look stale.
      const detail = (r.stderr || r.error || "exit " + r.status).split(/\r?\n/).filter(Boolean).slice(0, 2).join(" | ").split(cwd).join("<work>").replace(/0x[0-9a-f]+/gi, "0x?").slice(0, 300);
      if (record) crashes.push({ process: label, calls: calls.length, detail });
      return undefined;
    }
    if (record && r.stderr) effects.push({ process: label, stream: "stderr", sample: r.stderr.slice(0, 200) });
    let text = "";
    try { text = readFileSync(obs, "utf8"); } catch { /* missing file */ }
    rmSync(obs, { force: true });
    if (target !== "go") {
      const got = escape.decode(text, calls.length);
      if (!got) throw new Stop("incomplete", "protocol-violation", "Incomplete response during " + label + ".");
      return got;
    }
    let left2 = "";
    try { left2 = readFileSync(meta, "utf8"); } catch { /* checked below */ }
    rmSync(meta, { force: true });
    if (!/^-?\d+$/.test(left2)) throw new Stop("incomplete", "protocol-violation", "The runner did not report its goroutines during " + label + ".");
    // Background work outlives the calls; in a real program it would keep running and could
    // print or change state after review stopped watching.
    if (record && +left2 > 0) effects.push({ process: label, stream: "goroutines", sample: left2 + " goroutines still running after the last call" });
    const got = rows(text, calls.length);
    if (!got) throw new Stop("incomplete", "protocol-violation", "The candidate process ended without a complete observation file during " + label + ".");
    return got;
  };

  const scheduleMode: ScheduleMode = requiresFullSchedule || fullRequested ? "full" : "short";
  const activeSchedule = scheduleOptions(settings, scheduleMode);
  const plan = planSequences(values, reviewer.cases.length + (extra ? 1 : 0), reviewer.sequences, activeSchedule);
  const fresh = [...plan.anchors, ...plan.short, ...plan.required];
  const warm = [...plan.anchors.flat(), ...plan.required.flat(), ...plan.random];
  const scheduledBinding = { ...binding, scheduleMode,
    schedule: canonicalDigest({ anchors: plan.anchors, short: plan.short, required: plan.required, random: plan.random }) };
  if (verify !== undefined && !same((previous as {binding: unknown}).binding, scheduledBinding))
    throw new Stop("invalid", "stale-evidence", "Schedule disagrees with receipt. Run a new review.");

  const actual = replay(tableCalls, "table run 1");
  const repeat = replay(tableCalls, "table run 2", true, 500);
  const oracleRows = expectFor([tableCalls, ...fresh, warm]);
  const expected = oracleRows[0];
  o.onOracleTable?.(expected.filter(([, kind]) => !kind).map(([value]) => value));
  const freshExpected = oracleRows.slice(1, 1 + fresh.length);
  const warmExpected = oracleRows[1 + fresh.length];
  const freshActual = fresh.map((s, i) => replay(s, i < plan.anchors.length ? "anchor session " + (i + 1) :
    i < plan.anchors.length + plan.short.length ? "short session " + (i + 1 - plan.anchors.length) :
    "required sequence " + (i + 1 - plan.anchors.length - plan.short.length)));
  const warmFirst = replay(warm, "warm stream run 1");
  const warmSecond = replay(warm, "warm stream run 2", true, 500);
  const stable = same(actual, repeat) && same(warmFirst, warmSecond);

  const differences = cases.flatMap((sample, i) => {
    const mismatch = [actual?.[i], repeat?.[i]].find(x => x !== undefined && !same(expected[i], x));
    return mismatch ? [{ op: sample.op, value: sample.value, group: sample.group, expected: expected[i], actual: mismatch }] : [];
  });
  interface Miss { session: number; kind: string; index: number; calls: Call[]; want: Outcome; got: Outcome }
  const misses: Miss[] = [];
  fresh.forEach((s, si) => {
    const got = freshActual[si];
    if (!got) return;
    const kind = si < plan.anchors.length ? "anchor" : si < plan.anchors.length + plan.short.length ? "short" : "required";
    s.forEach((_, i) => {
      if (!same(got[i], freshExpected[si][i])) misses.push({ session: si, kind, index: i, calls: s, want: freshExpected[si][i], got: got[i] });
    });
  });
  for (const got of [warmFirst, warmSecond]) {
    if (!got) continue;
    warm.forEach((_, i) => {
      if (!same(got[i], warmExpected[i])) misses.push({ session: -1, kind: "warm", index: i, calls: warm, want: warmExpected[i], got: got[i] });
    });
  }

  // Witnesses. Reduce the shortest table difference, or else the earliest
  // sequence miss, while keeping its final call and wrong outcome. A table row
  // that only fails after earlier rows keeps those rows in its reproduction.
  const witness = [...differences].sort((a, b) => a.value.length - b.value.length)[0];
  let sequence: ReturnType<typeof reduce> | undefined;
  if (witness) {
    const index = cases.findIndex((c, i) => c.op === witness.op && c.value === witness.value && differences.some(d => d.value === c.value && d.op === c.op) &&
      [actual?.[i], repeat?.[i]].some(x => x !== undefined && same(x, witness.actual)));
    if (index >= 0) sequence = reduce({ kind: "table", session: -1, index, calls: tableCalls, want: expected[index], got: witness.actual }, settings.shrinkRuns, values, replay, expectFor);
  } else if (misses.length) {
    const target = [...misses].sort((a, b) => a.index - b.index || (a.kind === "warm" ? 1 : 0) - (b.kind === "warm" ? 1 : 0))[0];
    sequence = reduce(target, settings.shrinkRuns, values, replay, expectFor);
  }
  const reproduction = sequence?.confirmed ? { calls: sequence.calls, expected: sequence.expectedAll } : undefined;
  const testName = target === "go" ? "rewa_regression_test.go" : target === "python" ? "rewa_regression.py" : "rewa_regression.rs";
  let regressionText = !reproduction ? undefined : target === "go" ?
    regressionTest(suite, reproduction.calls, reproduction.expected) :
    escape.regression(target === "cargo" ? "rust" : target, reproduction.calls, reproduction.expected, operation);
  if (cargo && regressionText) regressionText = formatCargoRegression(files, regressionText, o.member);
  let regressionCheck: string | undefined;
  if (regressionText && target === "go") {
    const testFile = join(portDir, "rewa_regression_test.go");
    writeFileSync(testFile, regressionText);
    const t = spawn(cwd, "go", ["test", "-count=1", "-run", "^TestREWASequence$", "./port"], "", 120000);
    rmSync(testFile);
    regressionCheck = t.status !== 0 && /--- FAIL: TestREWASequence/.test(t.stdout) ? "fails on this candidate" :
      t.status === 0 ? "passed on this candidate, not emitted" : "did not build, not emitted";
  }

  if (regressionText && target !== "go") {
    writeFileSync(join(cwd, testName), regressionText);
    try {
      const exe = cargo ? cargo.compileRegression(regressionText) : join(cwd, process.platform === "win32" ? "check.exe" : "check");
      const built = target !== "rust" || spawn(cwd, tool, ["--edition=2021",testName,"-o",exe], "", 120000).status === 0;
      const result = !built ? undefined : target === "python" ? spawn(exec, tool, escape.pythonArgs(cwd, testName)) : spawn(exec, exe, []);
      regressionCheck = !built ? "did not build, not emitted" :
        result?.status && result.stderr.includes("REWA mismatch at call ") ? "fails on this candidate" :
        result?.status === 0 ? "passed on this candidate, not emitted" : "did not reproduce, not emitted";
    } catch (e) {
      // Failing to build an optional artifact cannot erase an observed mismatch.
      if (!(e instanceof CargoError)) throw e;
      regressionCheck = "did not build, not emitted";
    }
  }
  const after = readCandidate(), afterMod = target === "go" ? moduleOf(o.candidate, cwd) : undefined;
  if (canonicalDigest(afterMod ? { files: after, goMod: afterMod.text } : after) !== binding.candidate) throw new Stop("invalid", "candidate-changed", "Candidate changed during the run.");
  loadSuite(suite);
  if (o.challenge && canonicalDigest(challenges(o.challenge, suite)) !== canonicalDigest(reviewer))
    throw new Stop("invalid", "candidate-changed", "Reviewer inputs changed during review.");
  const failed = differences.length > 0 || misses.length > 0 || crashes.length > 0 || effects.length > 0;
  const decision: Decision = failed ? "failed" : "passed";
  const observations = canonicalDigest({ expected, actual: actual ?? null, repeat: repeat ?? null, freshActual: freshActual.map(x => x ?? null),
    warmFirst: warmFirst ?? null, warmSecond: warmSecond ?? null, sequence: sequence ?? null, effects, crashes,
    regression: regressionText === undefined ? null : sha256Hex(regressionText), regressionCheck: regressionCheck ?? null });
  const record = { binding: scheduledBinding, decision, observations };
  if (verify !== undefined && !same(previous, record))
    throw new Stop("invalid", "stale-evidence", "Receipt disagrees with fresh observations. Run a new review.");
  const dir = resolve(o.runsDir);
  mkdirSync(dir, { recursive: true });
  const runDir = mkdtempSync(join(dir, "review-"));
  const receipt = join(runDir, "receipt.json");
  const regression = regressionText && regressionCheck === "fails on this candidate" ? join(runDir, testName) : undefined;
  if (regression) writeFileSync(regression, regressionText!, { flag: "wx" });
  writeFileSync(receipt, canonicalJson(record) + "\n", { flag: "wx" });
  const kind: FailureKind | undefined = !failed ? undefined : differences.length || misses.length ? "behavioral-mismatch" :
    crashes.length ? "candidate-crash" : "side-effect";
  const freshCalls = fresh.reduce((n, s) => n + s.length, 0);
  return {
    decision, exitCode: EXIT_CODES[decision], verified: verify !== undefined,
    failure: kind && { kind, detail: kind === "behavioral-mismatch" ? "Observed results differ from the pinned source." :
      kind === "candidate-crash" ? "A candidate process crashed: " + crashes[0].detail : "The candidate wrote output the source never writes." },
    suite, target, member:o.member, platform, caller: contract.caller, source: contract.source, candidateSha256: binding.candidate,
    checked: cases.length, reviewerCases: reviewer.cases.length, reviewerSequences: reviewer.sequences.length,
    failures: differences.length, stable, witness,
    sequenceChecked: freshCalls + warm.length * 2, sequenceFailures: misses.length, sequence: sequence && {
      calls: sequence.calls, expected: sequence.expected, actual: sequence.actual, isolatedMatches: sequence.isolatedMatches,
      confirmed: sequence.confirmed, origin: sequence.origin, reduction: sequence.reduction,
    },
    // The receipt digests every effect and crash; the result lists the first ten of each.
    regression, regressionCheck, crashes: crashes.slice(0, 10), crashCount: crashes.length, sideEffects: effects.slice(0, 10), sideEffectCount: effects.length,
    coverage: {
      ...plan.coverage, patterns: PATTERNS, tableRuns: 2, freshProcesses: fresh.length, freshCalls,
      requiredSequences: plan.required.length, warmCalls: warm.length, warmRuns: 2, ...settings, ...activeSchedule, scheduleMode,
    },
    limits: [
      "Anchor sessions pair each value with " + (plan.coverage.anchorSessions ? Math.round(plan.coverage.pairsCovered / plan.coverage.anchorSessions) : 0) +
        " partners; " + plan.coverage.pairsCovered + " of " + plan.coverage.orderedPairs + " ordered pairs. Raise --budget for more.",
      ...(plan.coverage.anchorValuesSkipped ? [plan.coverage.anchorValuesSkipped + " values have no fresh anchor session. Raise --sessions."] : []),
      ...(plan.coverage.shortPairsSkipped ? [plan.coverage.shortPairsSkipped + " A,A,B pairs did not get a fresh process. Raise --sessions."] : []),
      "A state bug that needs a longer or different history than this schedule can pass. Add it to a challenge file as a required sequence.",
      ...(target !== "go" ? ["Experimental " + target + " " + suite + " only. Trusted code only. No OS sandbox or background-task checks."] : []),
      "Checked on " + platform + " only. int size, floating-point fusion (FMA on arm64) and other architecture details can differ elsewhere; review on each platform you ship.",
    ],
    extra: extra === undefined ? undefined : { input, expected: expected.at(-1), actual: actual?.at(-1) },
    receipt, scope: "Only the listed inputs, sequences and caller, no whole-project approval.",
  };
}

// Keep the final call and its wrong outcome fixed. Remove earlier calls with
// ddmin, then try simpler values. Every candidate run starts a fresh process.
// The contract declares the oracle stateless; the final sequence is still
// checked against the oracle before a test is emitted.
function reduce(
  target: { kind: string; session: number; index: number; calls: Call[]; want: Outcome; got: Outcome },
  maxRuns: number, values: Call[],
  replay: (calls: Call[], label: string, record?: boolean) => Outcome[] | undefined,
  expectFor: (sessions: Call[][]) => Outcome[][],
) {
  const last = target.calls[target.index];
  const prefix = target.calls.slice(0, target.index);
  const fails = (p: Call[]) => same(replay([...p, last], "reduction", false)?.at(-1), target.got);
  const reduction = ddmin(prefix, fails, maxRuns);
  let calls = reduction.items;
  let runs = reduction.runs;
  let simplified = 0;
  for (let i = 0; i < calls.length && runs < maxRuns; i++) {
    const simpler = values.filter(v => v.op === calls[i].op && v.value.length < calls[i].value.length)
      .sort((a, b) => a.value.length - b.value.length)[0];
    if (!simpler) continue;
    const next = calls.map((c, j) => j === i ? simpler : c);
    runs++;
    if (fails(next)) { calls = next; simplified++; }
  }
  const final = [...calls, last];
  const a = replay(final, "reduction check 1", false);
  const b = replay(final, "reduction check 2", false);
  const want = expectFor([final])[0];
  const confirmed = same(a?.at(-1), target.got) && same(b?.at(-1), target.got) && same(want.at(-1), target.want);
  const alone = replay([last], "isolation", false);
  return {
    calls: confirmed ? final : target.calls.slice(0, target.index + 1), expected: target.want, actual: target.got,
    expectedAll: want, confirmed, isolatedMatches: same(alone?.at(-1), expectFor([[last]])[0][0]),
    origin: { kind: target.kind, session: target.session + 1, index: target.index + 1, length: target.index + 1 },
    reduction: { runs: runs + 4, stop: runs >= maxRuns ? "budget" as const : reduction.stop, from: target.index + 1, to: final.length, simplified },
  };
}

// JSON escapes are valid Go escapes. U+FEFF is legal in JSON text but illegal in Go source.
// Package review/aautc sorts before review/port and imports only time, so Go initializes it
// first. It copies a one-zone TZif location named "Local" with abbreviation UTC into the
// static time.Local, which is what time.Local looks like on a host set to UTC.
export const utcPin = `package aautc

import "time"

var utc = []byte("TZif\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00" +
	"\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x01\\x00\\x00\\x00\\x04" +
	"\\x00\\x00\\x00\\x00\\x00\\x00" + "UTC\\x00")

func init() {
	loc, err := time.LoadLocationFromTZData("Local", utc)
	if err != nil {
		panic("rewa: cannot pin the zone: " + err.Error())
	}
	// Copy into the static Local instead of replacing the pointer: in every ordinary
	// program time.Local points into package time, and a heap pointer would reveal the
	// harness. Zone() first, so the lazy load of the host zone cannot overwrite the copy.
	time.Now().Zone()
	*time.Local = *loc
}
`;

/**
 * Static checks before the build. Goroutines, channels, timers and select make results
 * depend on scheduling and can outlive the calls; stdin reads take input from the host
 * program.
 * Review cannot certify any of these, so the decision is incomplete, never passed.
 */
function checkConstructs(cwd: string, paths: string[]) {
  const dir = join(cwd, "checker");
  mkdirSync(dir);
  writeFileSync(join(dir, "go.mod"), "module checker\n\ngo 1.23\n");
  writeFileSync(join(dir, "main.go"), checker);
  const exe = join(dir, process.platform === "win32" ? "checker.exe" : "checker-bin");
  const b = spawn(dir, "go", ["build", "-o", exe, "."], "", 120000);
  if (b.status !== 0) throw new Stop("incomplete", "runner-failure", "The construct checker did not build. " + b.stderr.slice(0, 300));
  const r = spawn(dir, exe, paths, "", 30000);
  let result: { findings: { file: string; line: number; construct: string }[]; state: boolean };
  try { result = JSON.parse(r.stdout); } catch { throw new Stop("incomplete", "runner-failure", "The construct checker failed. " + r.stderr.slice(0, 300)); }
  if (r.status !== 0 || !Array.isArray(result?.findings) || typeof result.state !== "boolean") throw new Stop("incomplete", "runner-failure", "The construct checker failed. " + r.stderr.slice(0, 300));
  const found = result.findings;
  if (found.length) {
    const list = found.slice(0, 5).map(f => basename(f.file) + ":" + f.line + " " + f.construct).join("; ");
    throw new Stop("incomplete", "unsupported-construct", "Review cannot certify " + (found.length === 1 ? "this construct" : found.length + " constructs") + ": " + list + ". Concurrency, timers and stdin are outside both suites.");
  }
  return result.state;
}

const checker = String.raw`package main

import (
	"encoding/json"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"strconv"
)

type finding struct {
	File      string "json:\"file\""
	Line      int "json:\"line\""
	Construct string "json:\"construct\""
}

func main() {
	fset := token.NewFileSet()
	out := []finding{}
	state := false
	for _, path := range os.Args[1:] {
		f, err := parser.ParseFile(fset, path, nil, 0)
		if err != nil {
			os.Stderr.WriteString(err.Error())
			os.Exit(2)
		}
		for _, decl := range f.Decls {
			switch d := decl.(type) {
			case *ast.GenDecl:
				if d.Tok == token.VAR { state = true }
			case *ast.FuncDecl:
				if d.Recv == nil && d.Name.Name == "init" { state = true }
			}
		}
		names := map[string]string{}
		add := func(n ast.Node, what string) {
			out = append(out, finding{path, fset.Position(n.Pos()).Line, what})
		}
		for _, imp := range f.Imports {
			p, _ := strconv.Unquote(imp.Path.Value)
			if p == "time" { state = true }
			name := p
			if imp.Name != nil {
				name = imp.Name.Name
			}
			if name == "." {
				add(imp, "dot import of "+p)
			}
			names[name] = p
		}
		ast.Inspect(f, func(n ast.Node) bool {
			switch x := n.(type) {
			case *ast.FuncLit:
				state = true
			case *ast.GoStmt:
				add(x, "go statement")
			case *ast.SelectStmt:
				add(x, "select")
			case *ast.ChanType:
				add(x, "channel type")
			case *ast.SendStmt:
				add(x, "channel send")
			case *ast.UnaryExpr:
				if x.Op == token.ARROW {
					add(x, "channel receive")
				}
			case *ast.SelectorExpr:
				if id, ok := x.X.(*ast.Ident); ok && id.Obj == nil {
					switch names[id.Name] + "." + x.Sel.Name {
					case "time.AfterFunc", "time.NewTimer", "time.NewTicker", "time.Tick", "time.After":
						add(x, "timer "+x.Sel.Name)
					case "fmt.Scan", "fmt.Scanln", "fmt.Scanf":
						add(x, "stdin read "+x.Sel.Name)
					}
				}
			}
			return true
		})
	}
	json.NewEncoder(os.Stdout).Encode(map[string]any{"findings": out, "state": state})
}
`;

const go = (s: string) => JSON.stringify(s).replace(/\uFEFF/g, "\\ufeff");
function regressionTest(suite: Suite, calls: Call[], expected: Outcome[]) {
  // Data as string literals only. Every call is checked against the pinned oracle.
  const head = [
    "package port", "",
    "// Generated by REWA review from the pinned " + (suite === "date" ? "date-fns" : "lodash") + " oracle.",
    "// Copy into the Go package and run: go test -count=1 -run '^TestREWASequence$' .",
  ];
  if (suite === "escape") return [
    ...head, "", 'import "testing"', "",
    "func TestREWASequence(t *testing.T) {",
    "\tcalls := []struct{ value, want string }{",
    ...calls.map((c, i) => "\t\t{" + go(c.value) + ", " + go(expected[i][0]) + "},"),
    "\t}",
    "\tfor i, c := range calls {",
    "\t\tif got := Escape(c.value); got != c.want {",
    '\t\t\tt.Fatalf("call %d of %d: Escape(%q) = %q, want %q", i+1, len(calls), c.value, got, c.want)',
    "\t\t}", "\t}", "}", "",
  ].join("\n");
  return [
    ...head, "", "import (", '\t"math"', '\t"strconv"', '\t"testing"', '\t"time"', ")", "",
    "func TestREWASequence(t *testing.T) {",
    "\ttime.Local = time.UTC // the pinned oracle formats in UTC",
    "\tcalls := []struct {",
    "\t\top, value string",
    "\t\twant      [3]string",
    "\t}{",
    ...calls.map((c, i) => "\t\t{" + go(c.op) + ", " + go(c.value) + ", [3]string{" + expected[i].map(go).join(", ") + "}},"),
    "\t}",
    "\tfor i, c := range calls {",
    "\t\tvar got [3]string",
    "\t\tswitch c.op {",
    '\t\tcase "format":',
    "\t\t\tgot[0], got[1], got[2] = Format(rewaNumber(t, c.value))",
    '\t\tcase "datetime":',
    "\t\t\tgot[0] = strconv.FormatBool(IsValid(time.UnixMilli(int64(rewaNumber(t, c.value))).UTC()))",
    '\t\tcase "string":',
    "\t\t\tgot[0] = strconv.FormatBool(IsValid(c.value))",
    '\t\tcase "float":',
    "\t\t\tgot[0] = strconv.FormatBool(IsValid(rewaNumber(t, c.value)))",
    '\t\tcase "null":',
    "\t\t\tgot[0] = strconv.FormatBool(IsValid(nil))",
    "\t\t}",
    "\t\tif got != c.want {",
    '\t\t\tt.Fatalf("call %d of %d: %s(%q) = %q, want %q", i+1, len(calls), c.op, c.value, got, c.want)',
    "\t\t}", "\t}", "}", "",
    "func rewaNumber(t *testing.T, s string) float64 {",
    "\tswitch s {",
    '\tcase "nan", "invalid":',
    "\t\treturn math.NaN()",
    '\tcase "inf":',
    "\t\treturn math.Inf(1)",
    '\tcase "-inf":',
    "\t\treturn math.Inf(-1)",
    "\t}",
    "\tn, err := strconv.ParseFloat(s, 64)",
    "\tif err != nil && !math.IsInf(n, 0) {",
    "\t\tt.Fatal(err)",
    "\t}",
    "\treturn n",
    "}", "",
  ].join("\n");
}

export type ReviewResult = ReturnType<typeof run> | {
  decision: Exclude<Decision, "passed" | "failed">; exitCode: number; reason: string; failure: { kind: FailureKind; detail: string; diagnostics?: CompilerDiagnostic[] };
  verified?: undefined; receipt?: undefined; checked?: undefined;
};

export function review(o: ReviewOptions): ReviewResult & Record<string, unknown> {
  let tmp;
  try {
    tmp = mkdtempSync(join(tmpdir(),"rewa-"));
    return run(o,tmp);
  } catch(e) {
    if (e instanceof CargoError) {
      const decision = e.kind === "unsupported-candidate" || e.kind === "invalid-input" ? "usage" : "incomplete";
      return { decision, exitCode: EXIT_CODES[decision], reason: e.message, failure: { kind: e.kind, detail: e.message, ...(e.diagnostics ? { diagnostics: e.diagnostics } : {}) } };
    }
    if (e instanceof Stop) return { decision: e.decision, exitCode: EXIT_CODES[e.decision], reason: e.message, failure: { kind: e.kind, detail: e.message } };
    return { decision: "incomplete", exitCode: 3, reason: (e as Error).message, failure: { kind: "runner-failure", detail: (e as Error).message } };
  } finally {
    if (tmp) rmSync(tmp,{recursive:true,force:true,maxRetries:3});
  }
}

const driver = String.raw`
const fs = require("node:fs");
const file = require.resolve("./oracle.cjs");
const sessions = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const out = sessions.map(calls => {
  delete require.cache[file];
  const source = require(file);
  return calls.map(({op, value}) => {
    if (op === "escape" || op === "calculate") return [source(value), "", ""];
    const ms = value === "inf" ? Infinity : value === "-inf" ? -Infinity : value === "nan" || value === "invalid" ? NaN : Number(value);
    if (op === "format") {
      try { return [source.format(new Date(ms), "yyyy-MM-dd"), "", ""]; }
      catch (e) { return ["", e.name, e.message]; }
    }
    const arg = op === "string" ? value : op === "null" ? null : op === "datetime" ? new Date(ms) : ms;
    return [String(source.isValid(arg)), "", ""];
  });
});
fs.writeFileSync(process.argv[3], JSON.stringify(out));
`;
