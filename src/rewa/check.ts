// `rewa check` engine (design 5.4, 5.5; tasks 2.3, 3.1; Requirements 3, 4, 5, 6.1).
//
// Runs every Obligation of a Contract (or the `--only` subset) through the
// existing replay and gate code, with no repository plan. Each Obligation with
// a trace Oracle gets one engine run limited to the Oracle's cases.
// Divergences are classified (classify.ts), the Status is
// rolled up (status.ts), and one Witness per root-cause group goes into the
// Check_Result. A Receipt is written next to it.

import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { ToolchainMissingError, UnknownPairError } from "../adapters/registry.js";
import type { DefaultRegistry } from "../adapters/index.js";
import { currentKeyValues } from "../config.js";
import type { Canonical } from "../engine/canonical.js";
import { runEngine } from "../engine/engine-run.js";
import { resolveRunConfig, unitId } from "../engine/run-config.js";
import { createSecretTest } from "../engine/pinned-env.js";
import { Sandbox } from "../engine/sandbox.js";
import { parseTrace } from "../engine/trace-codec.js";
import type { Divergence, ParityReport, UnitRef } from "../engine/types.js";
import { envSupport, readGitCommit } from "../mcp/tools.js";
import { canonicalJson } from "./canonical.js";
import { CLASSES, type DivergenceClass, classify, groupKey, matchExclusion } from "./classify.js";
import { type Contract, type Obligation, contractPair, policyDigest } from "./contract.js";
import { DEFAULT_CANDIDATE_EXCLUDES, candidateDigest, displayPath, fileSha256 } from "./digest.js";
import { type ObligationFacts, type Reason, type Status, contractStatus, obligationStatus } from "./status.js";

export const CHECK_SCHEMA = "rewa.check/1";
export const RECEIPT_SCHEMA = "rewa.receipt/1";
export const REWA_VERSION = "0.2.0";
/** Receipt evidence keys with this prefix are relative to the Receipt's own directory; other keys are relative to the repository root. */
export const RUN_PREFIX = "run:";
/** The Twinport engine commit REWA reuses (design 11.7). */
export const TWINPORT_ENGINE = "af24bfb";

/** A usage or input error: exit 2 with a fix line. */
export class CheckUsageError extends Error {
  readonly exitCode = 2;
  constructor(message: string) {
    super(message);
    this.name = "CheckUsageError";
  }
}

export interface WitnessObservation {
  kind: "return" | "throw" | "missing";
  value?: Canonical;
  error?: { kind: string; message: string };
  reason?: string;
}

export interface Witness {
  evidence: string;
  obligation: string;
  group: string;
  class: DivergenceClass;
  count: number;
  input: Canonical[];
  env: { zone: string; locale: string };
  expected: WitnessObservation & { provenance: { oracle: "trace"; file: string; line: number | null } };
  actual: WitnessObservation;
}

export interface ObligationResult {
  id: string;
  criticality: "required" | "optional";
  entry: string;
  status: Status;
  reasons: Reason[];
  cases?: number;
  passed?: number;
  failed?: number;
  excluded?: { count: number; rules: Record<string, number> };
  unrecordable?: number;
  groups?: number;
  detail?: string;
  trace?: { file: string; sha256: string; digest: string };
  report?: { file: string; sha256: string };
}

export interface CheckResult {
  schema: typeof CHECK_SCHEMA;
  status: Status;
  scope: { obligations: string[]; complete: boolean };
  contract: { id: string; version: number; file: string; sha256: string };
  source: { repo: string; commit: string; files: Record<string, string> };
  candidate: { dir: string; sha256: string; files: number };
  policy: { id: string; version: number; sha256: string };
  counts: {
    run: number;
    passed: number;
    failed: number;
    excluded: number;
    unrecordable: number;
    byClass: Record<DivergenceClass, number>;
  };
  obligations: ObligationResult[];
  open: { id: string; status: Status; reasons: Reason[] }[];
  witnesses: Witness[];
  replay: string[];
  run: { id: string; dir: string };
  receipt: string;
  toolchain: Record<string, string>;
  engine: { rewa: string; twinportEngine: string };
}

export interface Receipt {
  schema: typeof RECEIPT_SCHEMA;
  status: Status;
  createdAt: string;
  scope: string[];
  contract: { id: string; version: number };
  contractSha256: string;
  policy: { id: string; version: number; sha256: string };
  source: { commit: string; files: Record<string, string> };
  candidateSha256: string;
  candidateExcludes: string[];
  toolchain: Record<string, string>;
  engine: { rewa: string; twinportEngine: string; pair: string };
  evidence: Record<string, string>;
  obligations: Record<string, Status>;
  sandbox: "process-only";
}

export interface CheckOptions {
  contract: Contract;
  contractDigest: string;
  /** Contract file as the user named it; recorded relative to `root`. */
  contractPath: string;
  candidateDir: string;
  /** Repository root: relative Contract paths resolve against it. */
  root: string;
  only?: readonly string[];
  runsDir: string;
  runId: string;
  registry: () => DefaultRegistry;
  /** argv prefix of the CLI, e.g. ["node", "dist/rewa-cli.js"]. */
  cliArgv: readonly string[];
  log?: (line: string) => void;
  now?: () => Date;
  /** The run directory may exist (the one-Obligation mode writes its Contract there first). */
  allowExistingRunDir?: boolean;
}

export interface CheckOutcome {
  result: CheckResult;
  receipt: Receipt;
  runDir: string;
  checkPath: string;
  receiptPath: string;
  /** Absolute paths of the full parity reports and traces, for `--verbose`. */
  files: string[];
  /** Per-group divergence lists, for `evidence show`. */
  groups: Record<string, { obligation: string; class: DivergenceClass; cases: Divergence[] }>;
}

const rel = (root: string, p: string): string => displayPath(root, p);

/** The path text for a replay argv: relative to root when inside it, else absolute. */
function argPath(root: string, p: string): string {
  const r = relative(root, p);
  return r === "" ? "." : r.startsWith("..") || isAbsolute(r) ? p : r.split(sep).join("/");
}

function parseEntry(entry: string): UnitRef {
  const i = entry.lastIndexOf("#");
  return { file: entry.slice(0, i), symbol: entry.slice(i + 1) };
}

function observationView(o: Divergence["source"]): WitnessObservation {
  if (o.kind === "missing") return { kind: "missing", reason: o.reason };
  if (o.kind === "return") return { kind: "return", value: o.value };
  return { kind: "throw", error: { kind: o.error.kind, message: o.error.message } };
}

/** 1-based line of the trace entry for this Case, or null. */
function traceLine(traceText: string, d: Divergence): number | null {
  const want = canonicalJson(d.case);
  const lines = traceText.split("\n");
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "") continue;
    try {
      const e = JSON.parse(lines[i]) as { args?: unknown; zone?: string; locale?: string };
      if (e.zone === d.zone && e.locale === d.locale && canonicalJson(e.args) === want) return i + 1;
    } catch {
      // not an entry line
    }
  }
  return null;
}

function zeroClasses(): Record<DivergenceClass, number> {
  return Object.fromEntries(CLASSES.map((c) => [c, 0])) as Record<DivergenceClass, number>;
}

/**
 * Numeric policies the Differ cannot honor. It compares floats exactly,
 * treats NaN as equal to NaN, and distinguishes -0 from +0.
 */
export function unsupportedPolicy(contract: Pick<Contract, "policy">): string[] {
  const p = contract.policy;
  const out: string[] = [];
  if (p.numeric.mode !== "exact" || p.numeric.tolerance !== undefined) out.push(`/policy/numeric/mode "${p.numeric.mode}" (only "exact" without tolerance)`);
  if (!p.numeric.nanEqualsNan) out.push("/policy/numeric/nanEqualsNan false (the engine treats NaN as equal to NaN)");
  if (!p.numeric.signedZero) out.push("/policy/numeric/signedZero false (the engine keeps -0 and +0 apart)");
  return out;
}

/** Runs the check. Throws CheckUsageError (exit 2) on a configuration error. */
export async function runCheck(o: CheckOptions): Promise<CheckOutcome> {
  const { contract, root } = o;
  const log = o.log ?? (() => undefined);
  const now = o.now ?? (() => new Date());
  const ids = new Set(contract.obligations.map((x) => x.id));
  for (const id of o.only ?? []) if (!ids.has(id)) throw new CheckUsageError(`--only: no Obligation ${id} in Contract ${contract.id}; known: ${[...ids].join(", ")}`);
  const unsupported = unsupportedPolicy(contract);
  if (unsupported.length > 0) throw new CheckUsageError(`this release cannot apply the Contract's Policy: ${unsupported.join("; ")}`);
  if (contract.deltas.length > 0) throw new CheckUsageError("this release does not apply Deltas; remove `deltas` entries or use an upgrade-capable release");
  const scope = contract.obligations.filter((x) => o.only === undefined || o.only.includes(x.id));
  if (contract.obligations.length === 0) log("contract has no Obligations: Status is incomplete");

  const repoRoot = resolve(root, contract.source.repo);
  if (!existsSync(repoRoot)) {
    throw new CheckUsageError(`source checkout ${contract.source.repo} is missing. Use git clone with the original repository URL and this destination, then check out the pinned commit ${contract.source.commit}.`);
  }
  const head = readGitCommit(repoRoot);
  if (head !== contract.source.commit) {
    throw new CheckUsageError(`source checkout ${contract.source.repo} is at ${head}. Check out the pinned commit ${contract.source.commit} in that checkout.`);
  }
  const sourceFiles: Record<string, string> = {};
  for (const ob of contract.obligations) {
    const u = parseEntry(ob.entry);
    const abs = join(repoRoot, ...u.file.split("/"));
    if (!existsSync(abs)) throw new CheckUsageError(`${ob.id}: entry file ${u.file} does not exist in ${contract.source.repo}`);
    sourceFiles[u.file] = fileSha256(abs);
  }

  const excludes = contract.candidateExcludes ?? [...DEFAULT_CANDIDATE_EXCLUDES];
  const cand = candidateDigest(o.candidateDir, excludes);
  const runDir = join(o.runsDir, o.runId);
  if (existsSync(runDir) && o.allowExistingRunDir !== true) throw new CheckUsageError(`run directory already exists: ${runDir}; pick a new --run-id`);
  mkdirSync(join(runDir, "reports"), { recursive: true });

  const registry = o.registry();
  let pair;
  try {
    pair = registry.get(contractPair(contract));
  } catch (e) {
    if (e instanceof UnknownPairError) throw new CheckUsageError(e.message);
    throw e;
  }

  const results: ObligationResult[] = [];
  const witnesses: Witness[] = [];
  const evidence: Record<string, string> = {};
  const files: string[] = [];
  const groups: CheckOutcome["groups"] = {};
  const byClass = zeroClasses();
  const toolchain: Record<string, string> = {};
  let toolchainStop: string | undefined;
  let toolchainChecked = false;
  let run = 0;
  let passedCases = 0;
  let failedCases = 0;
  let excludedCases = 0;
  let unrecordableCases = 0;

  for (const ob of scope) {
    const base: ObligationResult = { id: ob.id, criticality: ob.criticality, entry: ob.entry, status: "incomplete", reasons: [] };
    const finish = (facts: Partial<ObligationFacts>, extra: Partial<ObligationResult> = {}): void => {
      const v = obligationStatus({
        oracle: true,
        ran: false,
        cases: 0,
        build: "ok",
        stub: false,
        failedCases: 0,
        targetNondeterminism: false,
        openCases: 0,
        unrecordable: 0,
        ...facts,
      });
      results.push({ ...base, ...extra, status: v.status, reasons: v.reasons });
      log(`${ob.id}: ${v.status}${v.reasons.length > 0 ? ` (${v.reasons.join(", ")})` : ""}`);
    };
    if (ob.oracle === null) {
      finish({ oracle: false }, { detail: ob.note === undefined ? "no Oracle in the Contract" : "no Oracle in the Contract; see the Contract note" });
      continue;
    }
    if (contract.policy.messages === "ignore" && ob.observe.includes("throw.message")) {
      finish({ stopped: "refused" }, { detail: 'This Obligation observes throw.message. Set policy.messages to "exact" to compare it.' });
      continue;
    }
    const tracePath = resolve(root, ob.oracle.path);
    if (!existsSync(tracePath)) {
      finish({ stopped: "oracle" }, { detail: `Oracle file ${ob.oracle.path} is missing` });
      continue;
    }
    const traceBytes = readFileSync(tracePath);
    const traceSha = fileSha256(tracePath);
    evidence[ob.oracle.path] = traceSha;
    files.push(tracePath);
    if (traceSha !== ob.oracle.sha256) {
      finish({ stopped: "oracle" }, { detail: `Oracle ${ob.oracle.path} sha256 is ${traceSha}, the Contract pins ${ob.oracle.sha256}` });
      continue;
    }
    if (ob.observe.includes("throw.message") && contract.policy.messages === "ignore") {
      finish({ stopped: "refused" }, { detail: "throw.message is required but the v1 policy ignores it. Use review for supported exact-message callers." });
      continue;
    }
    const parsed = parseTrace(traceBytes);
    if (!parsed.ok) {
      finish({ stopped: "oracle" }, { detail: `Oracle ${ob.oracle.path} is not a valid Trace_File` });
      continue;
    }
    if (parsed.meta.unit !== ob.entry || parsed.meta.commit !== contract.source.commit) {
      finish({ stopped: "oracle" }, { detail: `Oracle ${ob.oracle.path} records ${parsed.meta.unit} at ${parsed.meta.commit}, not ${ob.entry} at ${contract.source.commit}` });
      continue;
    }
    const traceInfo = { file: rel(root, tracePath), sha256: traceSha, digest: parsed.meta.digest };
    if (toolchainStop !== undefined) {
      finish({ stopped: "toolchain" }, { detail: toolchainStop, trace: traceInfo });
      continue;
    }

    const unit = parseEntry(ob.entry);
    const keyValues = currentKeyValues();
    const messageMatching = contract.policy.messages === "exact" ? [unitId(unit)] : [];
    const cfg = resolveRunConfig(
      { messageMatching },
      { support: envSupport(undefined), secret: createSecretTest([...keyValues]), units: [unitId(unit)] },
    );
    if (!cfg.ok) throw new CheckUsageError(`run configuration: ${cfg.issues.map((i) => JSON.stringify(i)).join("; ")}`);
    let sandbox: Sandbox;
    try {
      sandbox = Sandbox.open({ runId: ob.id.toLowerCase(), runsDir: join(runDir, "engine"), sourceDir: repoRoot, allowedHosts: [], approved: true, dryRun: false, engine: "rewa-check" });
    } catch (e) {
      throw new CheckUsageError((e as Error).message);
    }
    if (!toolchainChecked) {
      toolchainChecked = true;
      try {
        const rs = await registry.checkToolchains(pair.pair, { audit: sandbox.audit });
        for (const r of rs) toolchain[r.toolchain] = r.version;
      } catch (e) {
        if (!(e instanceof ToolchainMissingError)) throw e;
        for (const r of e.failures) toolchain[r.toolchain] = "missing";
        toolchainStop = e.message;
        finish({ stopped: "toolchain" }, { detail: e.message, trace: traceInfo });
        continue;
      }
    }
    log(`${ob.id}: replaying ${traceInfo.file} on ${argPath(root, o.candidateDir)}`);
    const r = await runEngine({
      unit,
      repoRoot,
      source: pair.source(),
      target: pair.target(),
      portDir: o.candidateDir,
      pair,
      config: cfg.config,
      sandbox,
      commit: head,
      toolchain: { name: Object.keys(toolchain)[0] ?? "unknown", version: Object.values(toolchain)[0] ?? "unknown" },
      tracePath,
      traceOnly: true,
      ...(pair.scanner === undefined ? {} : { scanner: pair.scanner }),
      keyValues,
    });
    if (r.status === "error") {
      finish({ ran: false }, { detail: r.message, trace: traceInfo });
      continue;
    }
    const report: ParityReport = r.report;
    const reportCopy = join(runDir, "reports", `${ob.id}.parity.json`);
    copyFileSync(r.files.reportJson, reportCopy);
    files.push(r.files.reportJson);
    const reportInfo = { file: rel(root, reportCopy), sha256: fileSha256(reportCopy) };
    evidence[`${RUN_PREFIX}reports/${ob.id}.parity.json`] = reportInfo.sha256;
    if (report.verdict === "trace tampered") {
      finish({ stopped: "oracle" }, { detail: report.reason, trace: traceInfo, report: reportInfo });
      continue;
    }
    if (report.verdict === "refused") {
      finish({ stopped: "refused" }, { detail: report.reason, trace: traceInfo, report: reportInfo });
      continue;
    }
    // Exclusions apply to every entry of the Oracle (Requirement 2.8),
    // not only to divergences: an excluded case that matched counts as excluded,
    // never as passed. Each entry (one per zone and locale, repeats included)
    // counts once, under the first rule that matches it.
    const rules: Record<string, number> = {};
    let excluded = 0;
    let excludedUnrecordable = 0;
    for (const e of parsed.entries) {
      const rule = matchExclusion(contract, ob.id, e.args);
      if (rule === undefined) continue;
      excluded++;
      rules[rule.rule] = (rules[rule.rule] ?? 0) + 1;
      if ("unrecordable" in e) excludedUnrecordable++;
    }
    let fails = 0;
    let open = 0;
    let openClass: "invocation" | "oracle" | undefined;
    const obGroups = new Map<string, { cls: DivergenceClass; cases: Divergence[] }>();
    for (const d of report.divergences) {
      let c = classify(d, contract, ob);
      // The Differ compares messages after the adapter's error kinds agree.
      // A custom mapping can also make those kinds equivalent at this stage.
      if (
        c.disposition === "match" && (d.kind === "error kind" || d.kind === "unmapped error") &&
        contract.policy.messages === "exact" &&
        d.source.kind === "throw" && d.target.kind === "throw" && d.source.error.message !== d.target.error.message
      ) {
        c = { cls: "port-behavior", disposition: "fail" };
      }
      byClass[c.cls]++;
      if (c.disposition === "excluded") continue;
      if (c.disposition === "match") continue;
      if (c.disposition === "fail") fails++;
      else {
        open++;
        openClass ??= c.cls === "oracle" ? "oracle" : "invocation";
      }
      const k = groupKey(ob.id, d);
      const g = obGroups.get(k) ?? { cls: c.cls, cases: [] };
      g.cases.push(d);
      obGroups.set(k, g);
    }
    // Reconcile: every replayed in-domain case is passed, failed or open.
    const excludedReplayed = excluded - excludedUnrecordable;
    const cases = report.counts.replayed - excludedReplayed;
    // On replay, every entry in notReplayed is already counted as unrecordable.
    const unrec = report.counts.unrecordable - excludedUnrecordable;
    if (cases < 0 || cases - fails - open < 0) {
      throw new Error(`${ob.id}: case counts do not reconcile (replayed ${report.counts.replayed}, excluded ${excludedReplayed}, failed ${fails}, open ${open})`);
    }
    let gi = 0;
    for (const [key, g] of obGroups) {
      gi++;
      const evidenceId = `ev:${contract.id}:${ob.id}:g${gi}`;
      const d = g.cases[0];
      groups[evidenceId] = { obligation: ob.id, class: g.cls, cases: g.cases };
      witnesses.push({
        evidence: evidenceId,
        obligation: ob.id,
        group: key,
        class: g.cls,
        count: g.cases.length,
        input: d.case,
        env: { zone: d.zone, locale: d.locale },
        expected: { ...observationView(d.source), provenance: { oracle: "trace", file: traceInfo.file, line: traceLine(traceBytes.toString("utf8"), d) } },
        actual: observationView(d.target),
      });
    }
    run += report.counts.replayed;
    excludedCases += excluded;
    failedCases += fails;
    unrecordableCases += unrec;
    passedCases += cases - fails - open;
    finish(
      {
        ran: true,
        cases,
        build: report.failingCheck === "build" ? "failed" : "ok",
        stub: report.failingCheck === "stub" || report.stubHits.length > 0,
        failedCases: fails,
        targetNondeterminism: report.nondeterminism.some((n) => n.side === "target"),
        openCases: open,
        unrecordable: unrec,
        ...(openClass === undefined ? {} : { openClass }),
      },
      {
        cases,
        passed: cases - fails - open,
        failed: fails,
        ...(excluded > 0 ? { excluded: { count: excluded, rules } } : {}),
        unrecordable: unrec,
        groups: obGroups.size,
        trace: traceInfo,
        report: reportInfo,
        ...(report.failingCheck === "build" ? { detail: `Candidate did not build: ${(report.buildTail ?? "").split("\n").slice(0, 20).join("\n")}` } : {}),
      },
    );
  }

  const status = contractStatus(results);
  const open = results.filter((x) => x.status !== "passed").map((x) => ({ id: x.id, status: x.status, reasons: x.reasons }));
  const firstOpen = witnesses.find((w) => results.find((x) => x.id === w.obligation)?.criticality === "required") ?? witnesses[0];
  const contractArg = argPath(root, resolve(root, o.contractPath));
  const candArg = argPath(root, o.candidateDir);
  const replay = [...o.cliArgv, "check", "--contract", contractArg, "--candidate", candArg, ...(firstOpen === undefined ? (o.only === undefined ? [] : ["--only", o.only.join(",")]) : ["--only", firstOpen.obligation])];
  const receiptPath = join(runDir, "receipt.json");
  const checkPath = join(runDir, "check.json");
  const policy = { id: contract.policy.id, version: contract.policy.version, sha256: policyDigest(contract) };
  const engine = { rewa: REWA_VERSION, twinportEngine: TWINPORT_ENGINE };
  const result: CheckResult = {
    schema: CHECK_SCHEMA,
    status,
    scope: { obligations: scope.map((x) => x.id), complete: scope.length === contract.obligations.length },
    contract: { id: contract.id, version: contract.version, file: contractArg, sha256: o.contractDigest },
    source: { repo: contract.source.repo, commit: contract.source.commit, files: sourceFiles },
    candidate: { dir: candArg, sha256: cand.sha256, files: cand.files },
    policy,
    counts: { run, passed: passedCases, failed: failedCases, excluded: excludedCases, unrecordable: unrecordableCases, byClass },
    obligations: results,
    open,
    witnesses,
    replay,
    run: { id: o.runId, dir: rel(root, runDir) },
    receipt: rel(root, receiptPath),
    toolchain,
    engine,
  };
  const receipt: Receipt = {
    schema: RECEIPT_SCHEMA,
    status,
    createdAt: now().toISOString(),
    scope: scope.map((x) => x.id),
    contract: { id: contract.id, version: contract.version },
    contractSha256: o.contractDigest,
    policy,
    source: { commit: contract.source.commit, files: sourceFiles },
    candidateSha256: cand.sha256,
    candidateExcludes: excludes,
    toolchain,
    engine: { ...engine, pair: pair.pair },
    evidence,
    obligations: Object.fromEntries(results.map((x) => [x.id, x.status])),
    sandbox: "process-only",
  };
  writeFileSync(checkPath, `${JSON.stringify(result, null, 2)}\n`);
  writeFileSync(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`);
  writeFileSync(join(runDir, "groups.json"), `${JSON.stringify(groups)}\n`);
  return { result, receipt, runDir, checkPath, receiptPath, files, groups };
}

export function obligationsOf(contract: Contract, ids: readonly string[]): Obligation[] {
  return contract.obligations.filter((x) => ids.includes(x.id));
}
