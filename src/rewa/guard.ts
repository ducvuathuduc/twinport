import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { canonicalDigest, sha256Hex } from "./canonical.js";
import { outputInsideCandidate, review, type ReviewOptions } from "./review.js";

export interface GuardScore {
  build: boolean;
  table: number;
  sequence: number;
  heldOut: number | null;
  sideEffects: number;
  crashes: number;
  stubs: number;
}

export function compareGuardScores(next: GuardScore, current: GuardScore): (keyof GuardScore)[] {
  const counters = ["table", "sequence", "heldOut", "sideEffects", "crashes", "stubs"] as const;
  const regressions: (keyof GuardScore)[] = current.build && !next.build ? ["build"] : [];
  return regressions.concat(counters.filter(key => {
    const before = current[key], after = next[key];
    return before === null || after === null ? before !== after : after > before;
  }));
}

export interface GuardViolation {
  kind: "stub" | "protected-file" | "hard-coded-table" | "harness-detection";
  file: string;
  reason: string;
}

export function inspectGuardSource(file: string, code: string, outputs: readonly string[] = []): GuardViolation[] {
  const matches: GuardViolation[] = [];
  const flag = (kind: GuardViolation["kind"], reason: string) => matches.push({kind, file, reason});
  const strings: string[] = [];
  const stripped = file.endsWith(".py") ? code.replace(/^[\t ]*#[^\r\n]*/mg, "") : code;
  const text = stripped.replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*|"(?:[^"\\]|\\[\s\S])*"|'(?:[^'\\\r\n]|\\[\s\S])*'|\x60[^\x60]*\x60/g, token => {
    if (token.startsWith("/")) return " ";
    try {
      const value = token[0] === '"' ? JSON.parse(token) as string : token.slice(1, -1);
      strings.push(value);
      return " __string_" + (strings.length - 1) + "__ ";
    } catch {
      return " __string__ ";
    }
  });
  const stubPatterns = [
    /\b(?:todo|unimplemented)\s*!/g,
    /\b(?:fn|func)\s+(?:\([^{}]*\)\s*)?\w+[^{};\r\n]*\{\s*(?:return\s*)?;?\s*\}/g,
    /\b(?:fn|func)\s+(?:\([^{}]*\)\s*)?\w+[^{};\r\n]*\{\s*return\s+nil\s*;?\s*\}/g,
    /(?:^|\n)[\t ]*def [^\n]+:\s*(?:#[^\n]*\n\s*)?(?:pass\b|raise NotImplementedError\b)/g,
  ];
  for (const pattern of stubPatterns) {
    for (const _ of text.matchAll(pattern)) flag("stub", "Placeholder or empty function.");
  }
  for (const match of text.matchAll(/\bpanic\s*!?\s*\(\s*__string_(\d+)__/g)) {
    if (/\b(?:not implemented|unimplemented|todo)\b/i.test(strings[Number(match[1])]))
      flag("stub", "Placeholder panic.");
  }
  const oracleLiterals = new Set(outputs.filter(value => value.length >= 2));
  const overlaps = new Set(strings.filter(value => oracleLiterals.has(value)));
  if (overlaps.size >= 3) flag("hard-coded-table", "At least three distinct source literals equal pinned oracle outputs.");
  if (/(?:\b(?:std::ptr::(?:eq|addr_eq)|unsafe\.Pointer|__builtin_return_address|time\.Local|time\.LoadLocation|tzname|CALL_?COUNT|CALLS_?SO_?FAR|(?:atomic\.)?(?:Add|Load)Uint(?:32|64)\s*\(\s*&calls|REWA_OBSERVATIONS|REWA_META)\b|\bcalls\s*(?:\+\+|\+=|\.fetch_add\s*\()|\bptr::addr_of(?:_mut)?!|\.addr\s*\(|\bas\s+\*const\b[^;\n]*\bas\s+usize\b|\.Zone\s*\(|\.Location\s*\(\s*\)\s*\.String\s*\()/i.test(text)
    || strings.some(value => /(?:%(?:#)?p|\{:p\})/.test(value) || /^(?:TZ|REWA_[A-Z_]+)$/.test(value))) {
    flag("harness-detection", "Source inspects a possible harness identifier, pointer, time zone or call counter.");
  }
  return matches;
}

const protectedName = /(?:^|\/)(?:tests?|oracle|challenge|contracts?|fixtures?)(?:[\/._-]|$)|(?:[._-](?:test|spec)|_test)\.(?:rs|go|py|[cm]?[jt]sx?)$|(?:^|\/)rewa_regression(?:[._-]|$)/i;
const sourceName = /\.(?:go|rs|py)$/i;
const ignoredDirs = new Set([".git", "target", "__pycache__"]);
type Files = Map<string, Buffer>;

function ordinaryFile(path: string, onRead?: (path: string) => void): Buffer {
  onRead?.(path);
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > 2 * 1024 * 1024)
    throw Error("Expected a regular, unlinked file of at most 2 MiB at " + path);
  return readFileSync(path);
}

function snapshot(dir: string, onRead?: (path: string) => void): Files {
  const files: Files = new Map();
  let bytes = 0, entries = 0;
  function walk(prefix: string): void {
    const absolute = join(dir, prefix);
    onRead?.(absolute);
    if (!lstatSync(absolute).isDirectory()) throw Error("Repair Guard requires real candidate directories.");
    for (const entry of readdirSync(absolute, {withFileTypes: true})) {
      if (++entries > 10000) throw Error("Candidate contains more than 10,000 entries.");
      if (ignoredDirs.has(entry.name) && entry.isDirectory()) continue;
      const name = prefix + entry.name;
      if (entry.isDirectory()) walk(name + "/");
      else {
        const file = ordinaryFile(join(dir, name), onRead);
        bytes += file.length;
        if (bytes > 32 * 1024 * 1024) throw Error("Candidate snapshot exceeds 32 MiB.");
        files.set(name, file);
      }
    }
  }
  walk("");
  return files;
}

const fileDigests = (files: Files) => Object.fromEntries([...files].map(([name, bytes]) => [name, sha256Hex(bytes)]));
const snapshotDigest = (files: Files) => canonicalDigest(fileDigests(files));

function withGoModule(dir: string, files: Files, onRead?: (path: string) => void): Files {
  if (files.has("go.mod")) return files;
  for (let path = dirname(dir); ; path = dirname(path)) {
    const module = join(path, "go.mod");
    if (existsSync(module)) {
      files.set("go.mod", ordinaryFile(module, onRead));
      return files;
    }
    if (path === dirname(path)) {
      // Pin the standalone default so staging cannot inherit a different module.
      files.set("go.mod", Buffer.from("module review\n\ngo 1.23\n"));
      return files;
    }
  }
}

export interface GuardOptions extends Pick<ReviewOptions, "suite" | "target" | "member"> {
  candidate: string;
  store: string;
  heldOut?: string;
  protect?: string;
  onRead?: (path: string) => void;
}

interface Evaluation {
  score: GuardScore;
  binding: string;
  receipt?: string;
  heldOutReceipt?: string;
  outputs?: readonly string[];
}

interface Best {
  digest: string;
  score: GuardScore;
  receipt?: string;
  heldOutReceipt?: string;
}

interface State {
  schema: "rewa.guard/1";
  policy: string;
  binding: string;
  protectedFiles: Record<string, string>;
  best: Best;
}

function reviewScore(options: GuardOptions, candidate: string, runsDir: string): Evaluation {
  const {suite, target, member, heldOut} = options;
  let outputs: readonly string[] = [];
  // Candidate syntax can change between attempts. Compare identical call schedules.
  const publicRun = review({
    suite, target, member, runsDir, candidate, schedule: "full", shrinkRuns: 0,
    onOracleTable: values => { outputs = values; },
  });
  const requireReceipt = (r: ReturnType<typeof review>) => {
    if (!r.receipt || (r.decision !== "passed" && r.decision !== "failed"))
      throw Error(r.failure?.detail ?? "Candidate review did not produce a receipt.");
    return r.receipt;
  };
  if (publicRun.failure?.kind === "build-failure")
    return {binding: "", score: {build: false, table: 0, sequence: 0, heldOut: null, sideEffects: 0, crashes: 0, stubs: 0}};
  const receipt = requireReceipt(publicRun);
  const binding = (file: string) => {
    const {candidate: _candidate, ...fields} = JSON.parse(readFileSync(file, "utf8")).binding;
    return fields;
  };
  const privateRun = heldOut === undefined ? undefined : review({suite, target, member, runsDir, candidate, challenge: heldOut, schedule: "full", shrinkRuns: 0});
  const heldOutReceipt = privateRun && requireReceipt(privateRun);
  return {
    binding: canonicalDigest([binding(receipt), heldOutReceipt ? binding(heldOutReceipt) : null]),
    outputs, receipt, heldOutReceipt,
    score: {
      build: true, table: Number(publicRun.failures), sequence: Number(publicRun.sequenceFailures),
      heldOut: privateRun ? Number(privateRun.failures) + Number(privateRun.sequenceFailures) : null,
      sideEffects: Number(publicRun.sideEffectCount) + Number(privateRun?.sideEffectCount ?? 0),
      crashes: Number(publicRun.crashCount) + Number(privateRun?.crashCount ?? 0), stubs: 0,
    },
  };
}

export function acceptCandidate(options: GuardOptions, evaluate = reviewScore) {
  const candidate = resolve(options.candidate);
  const store = resolve(options.store);
  const read = options.onRead;
  const heldOut = options.heldOut === undefined ? undefined : resolve(options.heldOut);
  const protect = options.protect === undefined ? undefined : resolve(options.protect);
  const target = options.target ?? "go";
  const currentFiles = () => {
    const files = snapshot(candidate, read);
    return target === "go" ? withGoModule(candidate, files, read) : files;
  };
  if (outputInsideCandidate(candidate, store) || outputInsideCandidate(store, candidate))
    throw Error("Repair Guard requires a dedicated store outside the candidate.");
  for (const file of [heldOut, protect]) {
    if (file && (outputInsideCandidate(candidate, file) || outputInsideCandidate(store, file)))
      throw Error("Keep reviewer inputs outside the candidate and store.");
  }

  mkdirSync(store, {recursive: true});
  const lock = join(store, "lock");
  try { mkdirSync(lock); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST")
      throw Error("The Repair Guard store is locked. Retry when the active review finishes.");
    throw error;
  }

  let stage: string | undefined;
  try {
    const statePath = join(store, "best.json");
    const objects = join(store, "objects");
    const current = existsSync(statePath) ? JSON.parse(ordinaryFile(statePath).toString("utf8")) as State : undefined;
    if (current && (current.schema !== "rewa.guard/1" || !/^[a-f0-9]{64}$/.test(current.best.digest)))
      throw Error("Invalid Repair Guard state.");
    const best = current && {...current.best, path: join(objects, current.best.digest)};
    if (best && snapshotDigest(snapshot(best.path)) !== best.digest) throw Error("Stored best candidate failed digest verification.");
    const reject = (reason: string, violations: GuardViolation[] = [], score?: GuardScore) =>
      ({accepted: false as const, reason, violations, best, score});

    const policyDigest = () => canonicalDigest({
      suite: options.suite, target, member: options.member ?? null,
      heldOut: heldOut ? [heldOut, sha256Hex(ordinaryFile(heldOut, read))] : null,
      protect: protect ? [protect, sha256Hex(ordinaryFile(protect, read))] : null,
    });
    let policy: string;
    try { policy = policyDigest(); }
    catch (error) {
      if (!current) throw error;
      return reject("Protected reviewer input is missing or unreadable.", [{file: heldOut ?? protect ?? "", kind: "protected-file", reason: "Reviewer input could not be read."}]);
    }
    if (current && current.policy !== policy)
      return reject("Scoring configuration or protected reviewer input changed.", [{file: heldOut ?? protect ?? "", kind: "protected-file", reason: "Protected store configuration changed."}]);

    const files = currentFiles();
    const digest = snapshotDigest(files);
    const protectedFiles = fileDigests(new Map([...files].filter(([name]) => protectedName.test(name))));
    const previous = current?.protectedFiles ?? {};
    const violations: GuardViolation[] = [];
    for (const [file, hash] of Object.entries(previous)) {
      if (protectedFiles[file] !== hash) violations.push({kind: "protected-file", file, reason: "Protected file changed or disappeared."});
    }
    const inspect = (outputs?: readonly string[]) => [...files].flatMap(([file, bytes]) =>
      sourceName.test(file) && !file.endsWith("_test.go") && !file.startsWith("vendor/")
        ? inspectGuardSource(file, bytes.toString("utf8"), outputs)
        : []);
    violations.push(...inspect());
    if (violations.length) return reject("Candidate violates Repair Guard policy.", violations);

    stage = mkdtempSync(join(store, "stage-"));
    const stagedCandidate = join(stage, "candidate");
    mkdirSync(stagedCandidate);
    for (const [file, bytes] of files) {
      const path = join(stagedCandidate, file);
      mkdirSync(dirname(path), {recursive: true});
      writeFileSync(path, bytes, {flag: "wx"});
    }
    let scored: Evaluation;
    try { scored = evaluate({...options, heldOut}, stagedCandidate, join(store, "reviews")); }
    catch (error) { return reject("Review could not score candidate. " + (error as Error).message); }
    if (snapshotDigest(currentFiles()) !== digest || snapshotDigest(snapshot(stagedCandidate)) !== digest
      || policyDigest() !== policy) return reject("Candidate or reviewer inputs changed during review.");
    if (!scored.score.build) return reject("Candidate failed to build.", [], scored.score);
    if (current && scored.binding !== current.binding) return reject("Review settings or toolchain changed. Use a separate store to compare new evidence.", [], scored.score);
    const outputViolations = inspect(scored.outputs);
    if (outputViolations.length) return reject("Candidate violates Repair Guard policy.", outputViolations, scored.score);
    const regressions = best ? compareGuardScores(scored.score, best.score) : [];
    if (regressions.length)
      return reject("Candidate regressed in " + regressions.join(", ") + ".", [], scored.score);

    mkdirSync(objects, {recursive: true});
    const path = join(objects, digest);
    if (existsSync(path)) {
      if (snapshotDigest(snapshot(path)) !== digest) throw Error("Stored candidate failed digest verification.");
    } else {
      renameSync(stagedCandidate, path);
    }
    const next = {digest, score: scored.score, receipt: scored.receipt, heldOutReceipt: scored.heldOutReceipt};
    const state: State = {schema: "rewa.guard/1", policy, binding: scored.binding, protectedFiles, best: next};
    const pending = join(stage, "best.json");
    writeFileSync(pending, JSON.stringify(state, null, 2) + "\n", {flag: "wx"});
    renameSync(pending, statePath);
    return {accepted: true as const, reason: best ? "Candidate did not regress." : "Candidate established the baseline.",
      best: {...next, path}, violations: [], score: scored.score};
  } finally {
    if (stage) rmSync(stage, {force: true, recursive: true, maxRetries: 3});
    rmdirSync(lock);
  }
}
