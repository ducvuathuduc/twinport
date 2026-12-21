// MCP_Server tools (task 15.1; Requirements 13.1, 13.2, 13.3, 13.5, 13.8,
// 13.9, 13.10; design "MCP_Server").
//
// Each tool has a zod input schema that names every field, its type
// and whether it is required (Requirement 13.2). The server validates the
// arguments itself (`validateArgs`), so a call that fails validation still
// gets a session Audit_Log entry (Requirement 13.4).
//
// Gating (Requirement 13.3, 13.5): every path a call reads is passed to the
// Guard as a read action first, so `.env`, `.env.local` and every other
// secret path (also through `..`, an absolute path or another letter case) is
// denied under G-DENY-5 before the file is opened. A tool that writes
// (record, replay, fuzz, gate) opens its run's Sandbox and passes each output
// write to the Guard before any adapter runs a Case or a toolchain: without
// the start-time `--approve` flag the Guard answers "needs-approval"
// (G-GATE-7) and the call returns "approval required" with the rule id,
// having written no file and run no command. The engine's own writes go
// through the same Sandbox, so a write the Guard blocks mid-run also stops
// the run with its rule id. Approval comes only from the server's start
// options; an approval field in the arguments is stripped by the schema and
// counts as no approval (Requirement 13.9). Review gates output under runsDir
// and confines candidate and receipt reads to their respective roots.
//
// Missing items (Requirement 13.8): an unknown Language_Pair, Unit, Trace_File,
// port directory, run configuration or toolchain gives status "not found" with
// one error per item, before any Parity_Engine stage runs and before any file
// is written.

import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import type { DefaultRegistry } from "../adapters/index.js";
import { P0_PAIR_NAMES } from "../adapters/index.js";
import { ToolchainMissingError, UnknownPairError } from "../adapters/registry.js";
import type { AdapterPair, SourceAdapter, TargetAdapter } from "../adapters/types.js";
import { AuditLog } from "../audit.js";
import { type EngineRunResult, runEngine, unitFileStem } from "../engine/engine-run.js";
import { fixtureEvidence } from "../engine/fixture-file.js";
import { Fuzzer } from "../engine/fuzzer.js";
import { type EnvSupport, DEFAULT_LOCALE, DEFAULT_ZONE, SEED_MAX, createSecretTest, formatIssue } from "../engine/pinned-env.js";
import { record, traceFileName } from "../engine/recorder.js";
import { fromRun, fromScan, mustRefuse, refuse } from "../engine/refuse.js";
import { CASE_BUDGET_MAX, CASE_BUDGET_MIN, type RunConfig, resolveRunConfig, unitId } from "../engine/run-config.js";
import { Sandbox, describeAction } from "../engine/sandbox.js";
import type { Toolchain } from "../engine/trace-codec.js";
import type { Case, UnitRef, UnitSignature } from "../engine/types.js";
import { runEvidenceCheck, toOptions } from "../evidence/check.js";
import { Guard } from "../guard.js";
import { review } from "../rewa/review.js";
import { acceptCandidate } from "../rewa/guard.js";
import { handoff } from "../rewa/handoff.js";
import { reviewProject } from "../rewa/project.js";
import type { GuardAction, GuardDecision } from "../types.js";
import type { ProposedAction, ToolStatus } from "./session-log.js";

// ---------------------------------------------------------------------------
// Schemas

const str = (description: string) => z.string().min(1).describe(description);
const unitField = () => str('Unit identifier "<file>#<symbol>"; <file> is relative to repoRoot with "/" separators, for example "src/math.ts#add".');
const pairField = () => str('Language_Pair name as list_pairs returns it, for example "typescript->go".');
const repoRootOpt = () => str("Source checkout root. Default: the server's working directory.").optional();
const configOpt = () => str("Run configuration JSON file (Pinned_Environment, caseBudget, fuzzSeed, floatTolerance, messageMatching). Default: built-in defaults.").optional();

export const TOOL_SCHEMAS = {
  list_pairs: {
    description: "List the registered Language_Pairs with their priority, verified flag and the number of Units at verdict parity in the Evidence_Directory.",
    shape: {
      evidenceDir: str("Evidence_Directory to count parity Units in. Default: docs/evidence under the server's working directory.").optional(),
    },
  },
  plan: {
    description: "List the Units of a source checkout for a Language_Pair, with their signatures.",
    shape: {
      repoRoot: str("Source checkout root."),
      pair: pairField(),
    },
  },
  record: {
    description: "Record what the source Unit returns, throws and prints into a Trace_File (gated write).",
    shape: {
      pair: pairField(),
      unit: unitField(),
      configPath: str("Run configuration JSON file (Pinned_Environment, caseBudget, fuzzSeed, floatTolerance, messageMatching)."),
      repoRoot: repoRootOpt(),
      fixturePath: str("Fixture file of Real_Inputs for the Unit.").optional(),
    },
  },
  replay: {
    description: "Replay a Trace_File against the port and diff every Case; returns the Divergence count, the verdict and the Parity_Report path (gated write).",
    shape: {
      pair: pairField(),
      unit: unitField(),
      tracePath: str("Trace_File to replay."),
      portDir: str("Directory of the ported Unit."),
      repoRoot: repoRootOpt(),
      configPath: configOpt(),
    },
  },
  fuzz: {
    description: "Record the source on Edge_Set and seeded random Cases, replay them against the port and shrink each diverging Case; returns the Divergence count, the verdict and the Parity_Report path (gated write).",
    shape: {
      pair: pairField(),
      unit: unitField(),
      seed: z.number().int().min(0).max(SEED_MAX).describe(`Fuzzer seed, 0 to ${SEED_MAX}.`),
      budget: z.number().int().min(CASE_BUDGET_MIN).max(CASE_BUDGET_MAX).describe(`Random Cases, ${CASE_BUDGET_MIN} to ${CASE_BUDGET_MAX}.`),
      portDir: str("Directory of the ported Unit."),
      repoRoot: repoRootOpt(),
      configPath: configOpt(),
    },
  },
  gate: {
    description: "Run the Parity_Gate for a port against a Trace_File; returns the verdict, the failing check and the Parity_Report path (gated write).",
    shape: {
      pair: pairField(),
      unit: unitField(),
      tracePath: str("Trace_File to gate against."),
      portDir: str("Directory of the ported Unit."),
      repoRoot: repoRootOpt(),
      configPath: configOpt(),
    },
  },
  parity_report: {
    description: "Read a Parity_Report JSON file.",
    shape: {
      reportPath: str("Parity_Report JSON file (reports/<unit>.parity.json in a run's sandbox output directory)."),
    },
  },
  audit_verify: {
    description: "Verify the SHA-256 hash chain of an Audit_Log; returns intact or the first broken line.",
    shape: {
      auditPath: str("Audit_Log JSONL file (audit.jsonl)."),
    },
  },
  evidence_check: {
    description: "Check the Evidence_Index against README.md and verify every audit.jsonl under docs/evidence; returns pass or fail with the problems.",
    shape: {
      root: str("Repository root holding README.md and docs/evidence. Default: the server's working directory.").optional(),
    },
  },
  handoff: {
    description: "Preview a Go tier rule from a reconstructed C# Charge method. Optional analysis provenance. No execution or verification.",
    shape: {
      source: z.string().max(4096).describe("C# text in the Recovered.Charge template."),
      evidence: z.string().max(65536).optional().describe("One analysis record as JSON text."),
    },
  },
  review: {
    description: "Review a user-provided migration candidate against date, escape, integer or float and return the decision and receipt. Requires server startup with --approve. status ok only means the tool ran: read decision and exitCode (0 passed, 1 failed, 2 usage, 3 incomplete, 4 invalid evidence).",
    shape: {
      suite: z.enum(["date", "escape", "integer", "float"]).describe("Built-in review suite."),
      target: z.enum(["go", "rust", "python", "cargo"]).describe("Go by default. Escape and integer support port.rs, port.py or a locked Cargo library. Float supports port.rs and locked Cargo libraries. Run only trusted code.").optional(),
      member: str("Cargo workspace package name. Required when more than one library is present.").optional(),
      candidate: str("Candidate directory inside the server's working directory. Relative paths start there."),
      input: z.string().describe("Optional literal input to the review suite.").optional(),
      challenge: str("Optional reviewer file inside the server's working directory: an array of {op, value} rows, or an object with cases and required sequences. Same format as the CLI --challenge.").optional(),
      verify: str("Optional receipt file inside the server's runs directory. Use the path returned by review.").optional(),
      seed: z.number().int().min(0).max(4294967295).describe("Schedule seed. Default 20261219.").optional(),
      budget: z.number().int().min(0).max(200000).describe("Calls across fresh anchor sessions. Default 12000.").optional(),
      sessions: z.number().int().min(0).max(1024).describe("Fresh processes for anchor and A,A,B sessions. Default 160.").optional(),
      randomCalls: z.number().int().min(0).max(20000).describe("Seeded random calls in the warm stream. Default 512.").optional(),
      schedule: z.literal("full").describe("Always run the full sequence schedule.").optional(),
      shrinkRuns: z.number().int().min(0).max(5000).describe("Candidate runs spent on reduction. Default 300.").optional(),
    },
  },
  guard: {
    description: "Score a trusted repair and retain the best candidate in a named store. Requires startup with --approve. Read the accepted field for the verdict.",
    shape: {
      candidate: str("Candidate directory inside the server working directory."),
      suite: z.enum(["date", "escape", "integer", "float"]).optional(),
      target: z.enum(["go", "rust", "python", "cargo"]).optional(),
      member: str("Cargo workspace package name.").optional(),
      heldOut: str("Protected reviewer challenge file inside the server working directory.").optional(),
      protect: str("Additional owner-controlled file to protect.").optional(),
      pool: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/).optional(),
    },
  },
  project: {
    description: "Check every contract pinned in an owner-reviewed rewa.project/1 manifest and independently rerun each pass. The owner supplies the SHA-256 of the exact manifest bytes. Requires server startup with --approve. status ok only means the tool ran: read decision and exitCode.",
    shape: {
      manifest: str("Manifest file inside the server's working directory. Paths in it resolve from that directory."),
      sha256: z.string().regex(/^[0-9a-fA-F]{64}$/, "Use the 64 hexadecimal characters of the SHA-256").describe("Trusted SHA-256 of the exact manifest bytes, from the owner, never computed from the candidate's checkout."),
    },
  },
} as const satisfies Record<string, { description: string; shape: z.ZodRawShape }>;

export type ToolName = keyof typeof TOOL_SCHEMAS;

export const TOOL_NAMES: readonly ToolName[] = ["list_pairs", "plan", "record", "replay", "fuzz", "gate", "parity_report", "audit_verify", "evidence_check", "review", "handoff", "project", "guard"];

export function isToolName(name: string): name is ToolName {
  return (TOOL_NAMES as readonly string[]).includes(name);
}

type Args<N extends ToolName> = z.infer<z.ZodObject<(typeof TOOL_SCHEMAS)[N]["shape"]>>;

// ---------------------------------------------------------------------------
// Results

export interface FieldError {
  field: string;
  message: string;
}

/** A tool's result before the tool name is added. */
export interface ToolBody {
  status: ToolStatus;
  [key: string]: unknown;
}

export interface ToolResult extends ToolBody {
  tool: string;
}

export interface ToolOutcome {
  result: ToolResult;
  actions: ProposedAction[];
  /** Approval fields found in the arguments and ignored. */
  ignoredApprovalFields: string[];
}

/** Top-level argument names that look like an approval; stripped and logged (Requirement 13.9). */
const APPROVAL_FIELD = /^(approve|approved|approval|--approve|yes|force|confirm)$/i;

export function approvalFields(args: unknown): string[] {
  if (args === null || typeof args !== "object" || Array.isArray(args)) return [];
  return Object.keys(args).filter((k) => APPROVAL_FIELD.test(k));
}

/**
 * Validates arguments against the tool's schema. An approval-like field is
 * stripped and reported (Requirement 13.9). Every other unknown field is an
 * error: dropping it silently could narrow what a tool checks, as a misspelt or
 * unsupported review field once did.
 */
export function validateArgs<N extends ToolName>(name: N, args: unknown): { ok: true; value: Args<N> } | { ok: false; errors: FieldError[] } {
  const shape: z.ZodRawShape = TOOL_SCHEMAS[name].shape;
  if (args !== null && typeof args === "object" && !Array.isArray(args)) {
    // A "__proto__" key can arrive as a prototype instead of an own field; its contents
    // would then be invisible to the unknown-field check. Accept plain objects only.
    const proto = Object.getPrototypeOf(args);
    if ((proto !== Object.prototype && proto !== null) || Object.hasOwn(args, "__proto__")) {
      return { ok: false, errors: [{ field: "(arguments)", message: "arguments must be a plain JSON object without __proto__" }] };
    }
    const unknown = Object.keys(args).filter((k) => !Object.hasOwn(shape, k) && !APPROVAL_FIELD.test(k));
    if (unknown.length) {
      return { ok: false, errors: unknown.map((k) => ({ field: k, message: `unknown field "${k}" for ${name}. Fields: ${Object.keys(shape).join(", ") || "(none)"}` })) };
    }
  }
  const schema = z.object(TOOL_SCHEMAS[name].shape);
  const parsed = schema.safeParse(args ?? {});
  if (parsed.success) return { ok: true, value: parsed.data as Args<N> };
  return {
    ok: false,
    errors: parsed.error.issues.map((i) => ({ field: i.path.length === 0 ? "(arguments)" : i.path.join("."), message: i.message })),
  };
}

// ---------------------------------------------------------------------------
// Context

export interface ToolContext {
  registry: DefaultRegistry;
  /** `--approve` was given when the server process started. */
  approved: boolean;
  /** Parent of the session directory and of every engine run directory. */
  runsDir: string;
  /** Session Audit_Log; engine runs append to it too. */
  audit: AuditLog;
  /** Key values redacted from every written line. */
  keyValues: string[];
  /** Base for relative paths in arguments. */
  cwd: string;
  /** Runner harness directory; default `<project>/harness`. */
  harnessDir?: string;
  /** A fresh run id for an engine call. */
  nextRunId(): string;
}

/** Thrown inside a tool to stop with a blocked or failed result. */
class Stop extends Error {
  constructor(readonly result: ToolBody) {
    super(String(result.status));
  }
}

const blocked = (decision: GuardDecision, action: string): Stop =>
  new Stop({
    status: decision.decision === "needs-approval" ? "approval required" : "denied",
    ruleId: decision.ruleId,
    action,
    reason: decision.reason,
  });

const notFound = (errors: FieldError[]): Stop => new Stop({ status: "not found", errors });
const invalid = (errors: FieldError[]): Stop => new Stop({ status: "invalid arguments", errors });

class Call {
  readonly actions: ProposedAction[] = [];
  private readonly readGuard: Guard;

  constructor(readonly ctx: ToolContext) {
    // Read checks do not depend on the sandbox; the sandbox here is the session directory.
    this.readGuard = new Guard({
      sourceDir: ctx.cwd,
      sandboxDir: join(ctx.runsDir, "mcp-read-only"),
      allowedHosts: [],
      approved: false,
      dryRun: true,
    });
  }

  abs(p: string): string {
    return isAbsolute(p) ? resolve(p) : resolve(this.ctx.cwd, p);
  }

  /** Passes the action to `guard`, records it, and stops unless it is allowed. */
  propose(guard: Guard, action: GuardAction): void {
    this.recordAction(action, guard.check(action));
  }

  recordAction(action: GuardAction, d: GuardDecision): void {
    const text = describeAction(action);
    this.actions.push({ action: text, kind: action.kind, decision: d.decision, ruleId: d.ruleId });
    if (d.decision !== "allowed") throw blocked(d, text);
  }

  /** Read check for a path argument; returns the absolute path. */
  read(p: string): string {
    const abs = this.abs(p);
    this.propose(this.readGuard, { kind: "read", path: abs });
    return abs;
  }
}

// ---------------------------------------------------------------------------
// Shared steps

function parseUnit(text: string): UnitRef | undefined {
  const i = text.lastIndexOf("#");
  if (i <= 0 || i === text.length - 1) return undefined;
  const file = text.slice(0, i).replace(/\\/g, "/");
  const symbol = text.slice(i + 1);
  if (isAbsolute(file) || file.split("/").includes("..")) return undefined;
  return { file, symbol };
}

function lookupPair(ctx: ToolContext, name: string): AdapterPair {
  try {
    return ctx.registry.get(name);
  } catch (e) {
    if (e instanceof UnknownPairError) throw notFound([{ field: "pair", message: e.message }]);
    throw e;
  }
}

const isFile = (p: string): boolean => existsSync(p) && statSync(p).isFile();
const isDir = (p: string): boolean => existsSync(p) && statSync(p).isDirectory();

function readJson(path: string, field: string): unknown {
  const text = readFileSync(path, "utf8");
  try {
    return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch (e) {
    throw invalid([{ field, message: `not valid JSON: ${(e as Error).message}` }]);
  }
}

/**
 * Zones and locales the adapters can apply. The adapters run on ICU-backed
 * runtimes, so every IANA zone the Node runtime knows (plus "UTC") is
 * accepted, and every locale tag that is already in canonical BCP 47 form.
 */
export function envSupport(raw: unknown): EnvSupport[] {
  const zones = [DEFAULT_ZONE, ...Intl.supportedValuesOf("timeZone")];
  const locales = new Set<string>([DEFAULT_LOCALE]);
  const requested = (raw as { pinned?: { locales?: unknown } } | undefined)?.pinned?.locales;
  if (Array.isArray(requested)) {
    for (const l of requested) {
      if (typeof l !== "string") continue;
      try {
        if (Intl.getCanonicalLocales(l)[0] === l) locales.add(l);
      } catch {
        // Not a BCP 47 tag: left out, so validation names it.
      }
    }
  }
  return [
    { adapter: "source adapter", zones, locales: [...locales] },
    { adapter: "target adapter", zones, locales: [...locales] },
  ];
}

/** Reads and validates the run configuration (built-in defaults when `path` is undefined). */
function loadConfig(call: Call, path: string | undefined, unit: UnitRef, overrides: { caseBudget?: number; fuzzSeed?: number } = {}): RunConfig {
  let raw: unknown;
  if (path !== undefined) {
    const abs = call.read(path);
    if (!isFile(abs)) throw notFound([{ field: "configPath", message: `run configuration not found: ${abs}` }]);
    raw = readJson(abs, "configPath");
  }
  const r = resolveRunConfig(raw, {
    support: envSupport(raw),
    secret: createSecretTest(call.ctx.keyValues),
    units: [unitId(unit)],
    overrides,
  });
  if (!r.ok) throw invalid(r.issues.map((i) => ({ field: `configPath:${i.field}`, message: formatIssue(i) })));
  return r.config;
}

/** The checkout's HEAD commit read from `.git` without running git; "unknown" when there is none. */
export function readGitCommit(repoRoot: string): string {
  try {
    let gitDir = join(repoRoot, ".git");
    if (isFile(gitDir)) {
      const m = /^gitdir:\s*(.+)$/m.exec(readFileSync(gitDir, "utf8"));
      if (m === null) return "unknown";
      gitDir = resolve(repoRoot, m[1].trim());
    }
    const head = readFileSync(join(gitDir, "HEAD"), "utf8").trim();
    if (/^[0-9a-f]{40}$/.test(head)) return head;
    const ref = /^ref:\s*(.+)$/.exec(head)?.[1];
    if (ref === undefined) return "unknown";
    const commonFile = join(gitDir, "commondir");
    const common = isFile(commonFile) ? resolve(gitDir, readFileSync(commonFile, "utf8").trim()) : gitDir;
    for (const dir of [gitDir, common]) {
      const refFile = join(dir, ref);
      if (isFile(refFile)) {
        const sha = readFileSync(refFile, "utf8").trim();
        if (/^[0-9a-f]{40}$/.test(sha)) return sha;
      }
      const packed = join(dir, "packed-refs");
      if (isFile(packed)) {
        for (const line of readFileSync(packed, "utf8").split(/\r?\n/)) {
          const [sha, name] = line.split(" ");
          if (name === ref && /^[0-9a-f]{40}$/.test(sha)) return sha;
        }
      }
    }
  } catch {
    // Not a git checkout.
  }
  return "unknown";
}

interface EngineSetup {
  pair: AdapterPair;
  unit: UnitRef;
  repoRoot: string;
  sandbox: Sandbox;
}

/** Pair, Unit and repoRoot checks shared by the four writing tools. Collects every missing item. */
function engineInputs(call: Call, args: { pair: string; unit: string; repoRoot?: string }, extra: { field: string; path: string; kind: "file" | "dir" }[]): {
  pair: AdapterPair;
  unit: UnitRef;
  repoRoot: string;
  paths: Record<string, string>;
} {
  const unit = parseUnit(args.unit);
  if (unit === undefined) throw invalid([{ field: "unit", message: 'must be "<file>#<symbol>" with a relative <file> and a non-empty <symbol>' }]);
  const repoRoot = call.read(args.repoRoot ?? call.ctx.cwd);
  const unitFile = call.read(join(repoRoot, unit.file));
  const paths: Record<string, string> = {};
  for (const e of extra) paths[e.field] = call.read(e.path);

  const missing: FieldError[] = [];
  let pair: AdapterPair | undefined;
  try {
    pair = lookupPair(call.ctx, args.pair);
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    missing.push(...((e.result.errors as FieldError[] | undefined) ?? []));
  }
  if (!isDir(repoRoot)) missing.push({ field: "repoRoot", message: `source checkout not found: ${repoRoot}` });
  else if (!isFile(unitFile)) missing.push({ field: "unit", message: `Unit file not found: ${unitFile}` });
  for (const e of extra) {
    const p = paths[e.field];
    const ok = e.kind === "file" ? isFile(p) : isDir(p);
    if (!ok) missing.push({ field: e.field, message: `${e.kind === "file" ? "file" : "directory"} not found: ${p}` });
  }
  if (missing.length > 0 || pair === undefined) throw notFound(missing);
  return { pair, unit, repoRoot, paths };
}

function openSandbox(call: Call, repoRoot: string): Sandbox {
  try {
    return Sandbox.open({
      runId: call.ctx.nextRunId(),
      runsDir: call.ctx.runsDir,
      sourceDir: repoRoot,
      allowedHosts: [],
      approved: call.ctx.approved,
      dryRun: false,
      audit: call.ctx.audit,
      engine: "mcp",
      ...(call.ctx.harnessDir === undefined ? {} : { harnessDir: call.ctx.harnessDir }),
    });
  } catch (e) {
    throw new Stop({ status: "error", message: (e as Error).message });
  }
}

/** Passes each output write of the run to the Guard before anything runs. */
function proposeWrites(call: Call, sandbox: Sandbox, rel: string[]): void {
  for (const r of rel) call.propose(sandbox.guard, { kind: "write", path: sandbox.resolvePath(r) });
}

const reportFiles = (unit: UnitRef): string[] => [`reports/${unitFileStem(unit)}.parity.json`, `reports/${unitFileStem(unit)}.parity.md`, "cost-ledger.json"];

/** Toolchain version queries of the pair (recorded in the Audit_Log); a missing toolchain is "not found". Then the signature: a missing symbol is "not found". */
async function prepare(
  call: Call,
  setup: EngineSetup,
  source: SourceAdapter,
  evidence?: readonly Case[],
): Promise<{ toolchain: Toolchain; signature: UnitSignature }> {
  let toolchain: Toolchain;
  try {
    const results = await call.ctx.registry.checkToolchains(setup.pair.pair, { audit: setup.sandbox.audit });
    const src = results.find((r) => r.adapter === "source");
    toolchain = { name: src?.toolchain ?? "unknown", version: src?.version ?? "unknown" };
  } catch (e) {
    if (e instanceof ToolchainMissingError) {
      throw notFound(e.failures.map((f) => ({ field: "toolchain", message: `missing toolchain "${f.toolchain}" (${f.adapter} ${f.language}): ${f.detail}. Install hint: ${f.installHint}` })));
    }
    throw e;
  }
  try {
    return { toolchain, signature: await source.readSignature(setup.repoRoot, setup.unit, evidence) };
  } catch (e) {
    throw notFound([{ field: "unit", message: `${unitId(setup.unit)}: ${(e as Error).message}` }]);
  }
}

/** G-GATE-* rules gate an action on approval; every other blocking rule denies it. */
const blockedStatus = (ruleId: string): ToolStatus => (ruleId.startsWith("G-GATE") ? "approval required" : "denied");

function engineResult(r: EngineRunResult): ToolBody {
  if (r.status === "error") {
    const status: ToolStatus = r.ruleId === undefined ? "error" : blockedStatus(r.ruleId);
    return { status, ...(r.ruleId === undefined ? {} : { ruleId: r.ruleId }), unit: r.unit, message: r.message };
  }
  return {
    status: "ok",
    unit: r.unit,
    verdict: r.verdict,
    ...(r.failingCheck === undefined ? {} : { failingCheck: r.failingCheck }),
    divergenceCount: r.report.divergenceCount,
    reportPath: r.files.reportJson,
    reportMarkdownPath: r.files.reportMarkdown,
    ...(r.tracePath === undefined ? {} : { tracePath: r.tracePath }),
    traceDigest: r.report.traceDigest,
    counts: r.report.counts,
    reason: r.report.reason,
    ...(r.files.patch === undefined ? {} : { patchPath: r.files.patch.patchPath, prBodyPath: r.files.patch.prBodyPath }),
  };
}

// ---------------------------------------------------------------------------
// Tools

type Handler<N extends ToolName> = (call: Call, args: Args<N>) => Promise<ToolBody>;

const listPairs: Handler<"list_pairs"> = async (call, args) => {
  const dir = call.read(args.evidenceDir ?? join(call.ctx.cwd, "docs", "evidence"));
  const parity = new Map<string, Set<string>>();
  const walk = (d: string): void => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && e.name.endsWith(".parity.json")) {
        try {
          const r = JSON.parse(readFileSync(p, "utf8")) as { pair?: unknown; unit?: unknown; verdict?: unknown };
          if (r.verdict === "parity" && typeof r.pair === "string" && typeof r.unit === "string") {
            const set = parity.get(r.pair) ?? new Set<string>();
            set.add(r.unit);
            parity.set(r.pair, set);
          }
        } catch {
          // Not a Parity_Report: not counted.
        }
      }
    }
  };
  if (isDir(dir)) walk(dir);
  const pairs = call.ctx.registry.names().map((name) => {
    const p = call.ctx.registry.get(name);
    const parityUnits = parity.get(name)?.size ?? 0;
    const verified = parityUnits >= 3;
    return {
      pair: name,
      sourceLang: p.sourceLang,
      targetLang: p.targetLang,
      priority: P0_PAIR_NAMES.includes(name) ? "P0" : "P1",
      verified,
      status: verified ? "verified" : "experimental",
      parityUnits,
      toolchains: p.toolchains.map((t) => ({ adapter: t.adapter, name: t.name })),
    };
  });
  return { status: "ok", evidenceDir: dir, pairs };
};

const plan: Handler<"plan"> = async (call, args) => {
  const repoRoot = call.read(args.repoRoot);
  const missing: FieldError[] = [];
  let pair: AdapterPair | undefined;
  try {
    pair = lookupPair(call.ctx, args.pair);
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    missing.push(...((e.result.errors as FieldError[] | undefined) ?? []));
  }
  if (!isDir(repoRoot)) missing.push({ field: "repoRoot", message: `source checkout not found: ${repoRoot}` });
  if (missing.length > 0 || pair === undefined) throw notFound(missing);
  const source = pair.source();
  try {
    const refs = await source.discoverUnits(repoRoot);
    const units = [];
    for (const [i, ref] of refs.entries()) {
      try {
        const sig = await source.readSignature(repoRoot, ref);
        units.push({ order: i + 1, unit: unitId(ref), file: ref.file, symbol: ref.symbol, signature: { params: sig.params, returns: sig.returns } });
      } catch (e) {
        units.push({ order: i + 1, unit: unitId(ref), file: ref.file, symbol: ref.symbol, error: (e as Error).message });
      }
    }
    return { status: "ok", pair: pair.pair, repoRoot, order: "discovery order (the Source_Adapter reports no call graph)", units };
  } finally {
    call.ctx.registry.disposeAll();
  }
};

const recordTool: Handler<"record"> = async (call, args) => {
  const extra = args.fixturePath === undefined ? [] : [{ field: "fixturePath", path: args.fixturePath, kind: "file" as const }];
  const { pair, unit, repoRoot, paths } = engineInputs(call, args, extra);
  const config = loadConfig(call, args.configPath, unit);
  const sandbox = openSandbox(call, repoRoot);
  const tracePath = traceFileName(unit);
  proposeWrites(call, sandbox, [tracePath]);
  const setup: EngineSetup = { pair, unit, repoRoot, sandbox };
  const source = pair.source();
  try {
    const fixture = paths.fixturePath === undefined ? undefined : { path: paths.fixturePath, text: readFileSync(paths.fixturePath) };
    const { toolchain, signature } = await prepare(call, setup, source, fixture === undefined ? undefined : fixtureEvidence(fixture.text));
    const id = unitId(unit);
    if (pair.scanner !== undefined) {
      const signals = (await pair.scanner(repoRoot, signature)).map(fromScan);
      if (mustRefuse(signals)) {
        const r = refuse(id, signals, sandbox.audit);
        return { status: "refused", unit: id, verdict: "refused", reason: r.reason, signals: r.signals };
      }
    }
    const fuzzPlan = new Fuzzer({ seed: config.fuzzSeed, caseBudget: config.caseBudget, typeMap: pair.typeMap }).plan(signature);
    const rec = await record({
      repoRoot,
      unit,
      adapter: source,
      env: config.pinned,
      seed: config.fuzzSeed,
      commit: readGitCommit(repoRoot),
      toolchain,
      sandbox,
      generated: fuzzPlan.cases,
      tracePath,
      keyValues: call.ctx.keyValues,
      ...(fixture === undefined ? {} : { fixture }),
    });
    switch (rec.status) {
      case "recorded":
        return {
          status: "ok",
          unit: id,
          tracePath: rec.tracePath,
          digest: rec.digest,
          counts: rec.counts,
          byCombo: rec.byCombo,
          unrecordable: rec.unrecordable.length,
          skippedRealInputs: rec.skippedRealInputs,
          duplicateRealInputs: rec.duplicateRealInputs,
        };
      case "guard blocked":
        return { status: blockedStatus(rec.ruleId), unit: id, ruleId: rec.ruleId, message: rec.message };
      case "fixture error":
        return { status: "invalid arguments", unit: id, errors: [{ field: "fixturePath", message: rec.message }] };
      case "nondeterminism": {
        const r = refuse(id, [fromRun(rec.signal, unit.file, "source")], sandbox.audit);
        return { status: "refused", unit: id, verdict: "refused", reason: r.reason, signals: r.signals };
      }
      default:
        return { status: "error", unit: id, message: rec.message };
    }
  } finally {
    call.ctx.registry.disposeAll();
  }
};

async function runEngineTool(
  call: Call,
  args: { pair: string; unit: string; portDir: string; repoRoot?: string; configPath?: string; tracePath?: string },
  opts: { overrides?: { caseBudget?: number; fuzzSeed?: number }; shrink: boolean },
): Promise<ToolBody> {
  const extra: { field: string; path: string; kind: "file" | "dir" }[] = [{ field: "portDir", path: args.portDir, kind: "dir" }];
  if (args.tracePath !== undefined) extra.push({ field: "tracePath", path: args.tracePath, kind: "file" });
  const { pair, unit, repoRoot, paths } = engineInputs(call, args, extra);
  const config = loadConfig(call, args.configPath, unit, opts.overrides);
  const sandbox = openSandbox(call, repoRoot);
  proposeWrites(call, sandbox, [...(args.tracePath === undefined ? [traceFileName(unit)] : []), ...reportFiles(unit)]);
  const setup: EngineSetup = { pair, unit, repoRoot, sandbox };
  const source = pair.source();
  const target: TargetAdapter = pair.target();
  try {
    const { toolchain } = await prepare(call, setup, source);
    const r = await runEngine({
      unit,
      repoRoot,
      source,
      target,
      portDir: paths.portDir,
      pair,
      config,
      sandbox,
      commit: readGitCommit(repoRoot),
      toolchain,
      ...(paths.tracePath === undefined ? {} : { tracePath: paths.tracePath }),
      ...(pair.scanner === undefined ? {} : { scanner: pair.scanner }),
      keyValues: call.ctx.keyValues,
      ...(opts.shrink ? {} : { shrink: false as const }),
    });
    return engineResult(r);
  } finally {
    call.ctx.registry.disposeAll();
  }
}

const replayTool: Handler<"replay"> = (call, args) => runEngineTool(call, args, { shrink: false });

const fuzzTool: Handler<"fuzz"> = (call, args) =>
  runEngineTool(call, args, { overrides: { caseBudget: args.budget, fuzzSeed: args.seed }, shrink: true });

const gateTool: Handler<"gate"> = (call, args) => runEngineTool(call, args, { shrink: false });

const parityReport: Handler<"parity_report"> = async (call, args) => {
  const abs = call.read(args.reportPath);
  if (!isFile(abs)) throw notFound([{ field: "reportPath", message: `Parity_Report not found: ${abs}` }]);
  const report = readJson(abs, "reportPath");
  return { status: "ok", reportPath: abs, report };
};

const auditVerify: Handler<"audit_verify"> = async (call, args) => {
  const abs = call.read(args.auditPath);
  if (!isFile(abs)) throw notFound([{ field: "auditPath", message: `Audit_Log not found: ${abs}` }]);
  const v = AuditLog.verifyChain(abs);
  return { status: "ok", auditPath: abs, intact: v.ok, brokenLine: v.brokenLine, lines: v.lines };
};

const evidenceCheck: Handler<"evidence_check"> = async (call, args) => {
  const root = call.read(args.root ?? call.ctx.cwd);
  if (!isDir(root)) throw notFound([{ field: "root", message: `directory not found: ${root}` }]);
  const opts = toOptions({ files: [] }, root);
  call.read(opts.index);
  call.read(opts.evidenceDir);
  for (const f of opts.files) call.read(f);
  const r = runEvidenceCheck(opts);
  return { status: "ok", root, passed: r.ok, problems: r.problems, info: r.info, entries: r.entries, anchors: r.anchors, chains: r.chains };
};

function containsPath(base: string, target: string): boolean {
  const rel = relative(base, target);
  return !isAbsolute(rel) && rel !== ".." && !rel.startsWith(`..${sep}`);
}

function denyReviewRead(call: Call, path: string, reason: string): void {
  call.recordAction({ kind: "read", path }, { decision: "denied", ruleId: "MCP-REVIEW-PATH", reason });
}

function reviewPath(call: Call, field: "candidate" | "verify" | "challenge" | "manifest" | "heldOut" | "protect", value: string, base: string): string {
  const path = call.read(value);
  if (!containsPath(base, path)) denyReviewRead(call, path, `${field} must stay inside ${base}`);
  const correctType = field === "candidate" ? isDir(path) : isFile(path);
  if (!correctType) throw notFound([{ field, message: `${field === "candidate" ? "directory" : "file"} not found: ${path}` }]);
  const real = realpathSync.native(path);
  if (real !== path) call.read(real);
  if (!containsPath(realpathSync.native(base), real)) denyReviewRead(call, path, `${field} resolves outside ${base}`);
  return real;
}

function guardCandidateTree(call: Call, candidate: string): void {
  const entries = readdirSync(candidate, { withFileTypes: true })
    .filter((e) => !e.name.endsWith("_test.go") && e.name !== "go.mod" && e.name !== "go.sum");
  if (entries.length > 32) denyReviewRead(call, candidate, "Use a flat directory of at most 32 Go files.");
  for (const entry of entries) {
    const path = call.read(join(candidate, entry.name));
    if (!entry.isFile()) denyReviewRead(call, path, entry.isDirectory() ? "Use a flat candidate directory without subdirectories." : "Use a flat candidate directory without links.");
  }
}

const reviewTool: Handler<"review"> = async (call, args) => {
  const { approved, cwd, runsDir } = call.ctx;
  const output = resolve(runsDir);
  const guard = new Guard({ sourceDir: cwd, sandboxDir: output, allowedHosts: [], approved, dryRun: false });
  call.propose(guard, { kind: "write", path: output });
  const candidate = reviewPath(call, "candidate", args.candidate, resolve(cwd));
  const verify = args.verify === undefined ? undefined : reviewPath(call, "verify", args.verify, output);
  const challenge = args.challenge === undefined ? undefined : reviewPath(call, "challenge", args.challenge, resolve(cwd));
  if (args.target !== "cargo") guardCandidateTree(call, candidate);
  const result = review({ suite: args.suite, target: args.target, member: args.member, onCargoRead: path => { call.read(path); }, candidate, input: args.input, challenge, verify, runsDir,
    seed: args.seed, budget: args.budget, sessions: args.sessions, randomCalls: args.randomCalls, shrinkRuns: args.shrinkRuns,
    schedule: args.schedule });
  // Arguments an agent can send back unchanged to recheck this exact receipt.
  const replay = typeof result.receipt === "string" ? { tool: "review", arguments: { ...args, verify: result.receipt } } : undefined;
  return { ...result, replay, status: "ok" };
};

const guardTool: Handler<"guard"> = async (call, args) => {
  const {approved, cwd, runsDir} = call.ctx;
  const output = resolve(runsDir);
  const store = join(output, "repair-guard", args.pool ?? "default");
  const guard = new Guard({sourceDir: cwd, sandboxDir: output, allowedHosts: [], approved, dryRun: false});
  call.propose(guard, {kind: "write", path: store});
  const base = resolve(cwd);
  const candidate = reviewPath(call, "candidate", args.candidate, base);
  const heldOut = args.heldOut === undefined ? undefined : reviewPath(call, "heldOut", args.heldOut, base);
  const protect = args.protect === undefined ? undefined : reviewPath(call, "protect", args.protect, base);
  const result = acceptCandidate({
    suite: args.suite ?? "date", candidate, store, target: args.target, member: args.member, heldOut, protect,
    onRead: path => {
      call.read(path);
      // Inputs come back from reviewPath as real paths, so a working directory reached through an alias or a link contains them by its real path only.
      const realBase = realpathSync.native(base);
      if (!containsPath(base, path) && !containsPath(realBase, path)) denyReviewRead(call, path, "Guard input must stay inside the working directory.");
      const real = realpathSync.native(path);
      if (real !== path) call.read(real);
      if (!containsPath(realBase, real)) denyReviewRead(call, path, "Guard input resolves outside the working directory.");
    },
  });
  return {...result, status: "ok"};
};

const projectTool: Handler<"project"> = async (call, args) => {
  const { approved, cwd, runsDir } = call.ctx;
  const output = resolve(runsDir);
  const guard = new Guard({ sourceDir: cwd, sandboxDir: output, allowedHosts: [], approved, dryRun: false });
  call.propose(guard, { kind: "write", path: output });
  const manifest = reviewPath(call, "manifest", args.manifest, resolve(cwd));
  try {
    const r = await reviewProject({
      root: cwd, manifest, sha256: args.sha256, runsDir: output, runId: call.ctx.nextRunId(),
      registry: () => call.ctx.registry,
      cliArgv: [process.execPath, fileURLToPath(new URL("../rewa-cli.js", import.meta.url))],
      log: () => undefined,
    });
    return { ...r, status: "ok" };
  } catch (e) {
    // Same as the CLI: a manifest that does not match the owner's pin or its schema is a usage error.
    return { status: "ok", decision: "usage", exitCode: 2, reason: e instanceof Error ? e.message : String(e) };
  }
};

const HANDLERS: { [N in ToolName]: Handler<N> } = {
  list_pairs: listPairs,
  plan,
  record: recordTool,
  replay: replayTool,
  fuzz: fuzzTool,
  gate: gateTool,
  parity_report: parityReport,
  audit_verify: auditVerify,
  evidence_check: evidenceCheck,
  review: reviewTool,
  guard: guardTool,
  project: projectTool,
  handoff: async (_call, args) => {
    try {
      return {status:"ok", ...handoff(args.source, args.evidence === undefined ? undefined : JSON.parse(args.evidence))};
    } catch {
      throw invalid([{ field:"handoff", message:"Use the supported C# template and one optional Evidence record." }]);
    }
  },
};

/** Validates and runs one tool call. Never throws: every failure is a result. */
export async function runTool(ctx: ToolContext, name: string, args: unknown): Promise<ToolOutcome> {
  const ignoredApprovalFields = approvalFields(args);
  if (!isToolName(name)) {
    return {
      result: { status: "not found", tool: name, errors: [{ field: "name", message: `unknown tool "${name}". Tools: ${TOOL_NAMES.join(", ")}` }] },
      actions: [],
      ignoredApprovalFields,
    };
  }
  const v = validateArgs(name, args);
  if (!v.ok) return { result: { status: "invalid arguments", tool: name, errors: v.errors }, actions: [], ignoredApprovalFields };
  const call = new Call(ctx);
  try {
    const handler = HANDLERS[name] as Handler<ToolName>;
    const out = await handler(call, v.value);
    return { result: { ...out, tool: name }, actions: call.actions, ignoredApprovalFields };
  } catch (e) {
    if (e instanceof Stop) return { result: { ...e.result, tool: name }, actions: call.actions, ignoredApprovalFields };
    return { result: { status: "error", tool: name, message: (e as Error).message ?? String(e) }, actions: call.actions, ignoredApprovalFields };
  }
}
