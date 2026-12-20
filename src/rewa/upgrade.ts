import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { canonicalDigest, canonicalJson, sha256Hex, type Json } from "./canonical.js";

type Difference = {
  index: number;
  before: Json;
  after: Json;
};

type Scope = {
  oldVersion: string;
  newVersion: string;
  originalSha256: string;
  candidateSha256: string;
  inputsSha256: string;
};

export type UpgradeApproval = {
  version: 1;
  reviewer: string;
  date: string;
  scope: Scope;
  pair: "runtime" | "code";
  predicate: { kind: "equals" } & Difference;
};

export type NodeUpgradeOptions = {
  oldNode: string;
  newNode: string;
  original: string;
  candidate: string;
  inputs: Json[];
  approvals?: UpgradeApproval[];
};

type Stage = { values: Json[]; error?: undefined } | { values?: undefined; error: string };

function stageDifference(before: Stage, after: Stage): Difference[] {
  if (!before.values || !after.values) return [];
  const values = after.values;
  return before.values.flatMap((value, index) =>
    canonicalJson(value) === canonicalJson(values[index]) ? [] : [{ index, before: value, after: values[index] }]);
}

function validateApproval(approval: UpgradeApproval, count: number): boolean {
  if (!approval || approval.version !== 1 || typeof approval.reviewer !== "string" || !approval.reviewer.trim() ||
      typeof approval.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(approval.date) ||
      !["runtime", "code"].includes(approval.pair) || !approval.scope ||
      approval.predicate?.kind !== "equals") return false;
  const date = new Date(approval.date + "T00:00:00Z");
  const { index, before, after } = approval.predicate;
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === approval.date &&
    Number.isInteger(index) && index >= 0 && index < count && before !== undefined && after !== undefined;
}

/**
 * Run trusted, self-contained JS modules against two local Node executables.
 * Each module reads a JSON array on stdin and returns one JSON result per input.
 * Neither the working directory nor the reduced environment is a sandbox.
 */
export function upgradeNode(options: NodeUpgradeOptions) {
  const { oldNode, newNode, original, candidate, inputs, approvals = [] } = options;
  if (![oldNode, newNode].every(isAbsolute)) throw Error("Use absolute Node executable paths.");
  if (!Array.isArray(inputs) || !inputs.length || inputs.length > 4096) throw Error("Provide 1 to 4096 JSON inputs.");
  const input = canonicalJson(inputs);
  if (Buffer.byteLength(input) > 1024 * 1024) throw Error("Inputs exceed 1 MiB.");
  if (!Array.isArray(approvals) || !approvals.every(approval => validateApproval(approval, inputs.length))) throw Error("Invalid upgrade approval.");

  const root = mkdtempSync(join(tmpdir(), "rewa-upgrade-"));
  try {
    const env: NodeJS.ProcessEnv = { TZ: "UTC", LANG: "C", LC_ALL: "C" };
    if (process.platform === "win32") env.SystemRoot = process.env.SystemRoot;
    const run = (command: string, args: string[], cwd: string) => spawnSync(command, args, {
      cwd, env, input, encoding: "utf8", windowsHide: true, timeout: 5000, maxBuffer: 1024 * 1024, killSignal: "SIGKILL",
    });
    const version = (command: string) => {
      const result = run(command, ["--version"], root);
      const observed = result.stdout?.trim();
      if (result.error || result.status !== 0 || !/^v\d+\.\d+\.\d+$/.test(observed ?? "")) {
        throw Error("Could not identify Node runtime: " + command);
      }
      return observed!;
    };
    const oldVersion = version(oldNode);
    const newVersion = version(newNode);
    if (oldVersion === newVersion) throw Error("Upgrade requires distinct Node versions.");
    const scope: Scope = {
      oldVersion, newVersion,
      originalSha256: sha256Hex(original),
      candidateSha256: sha256Hex(candidate),
      inputsSha256: sha256Hex(input),
    };

    const cwd = join(root, "run");
    const execute = (command: string, source: string): Stage => {
      mkdirSync(cwd);
      try {
        const artifact = join(cwd, "artifact.mjs");
        writeFileSync(artifact, source, { flag: "wx" });
        const result = run(command, [artifact], cwd);
        if (result.error || result.status !== 0) {
          return { error: (result.error as NodeJS.ErrnoException | undefined)?.code ?? ("Process exited with " + (result.signal ?? result.status)) };
        }
        try {
          const values = JSON.parse(result.stdout);
          if (Array.isArray(values) && values.length === inputs.length) {
            canonicalJson(values);
            return { values };
          }
        } catch {
          // Treat parse failures and non-finite numbers as incomplete observations.
        }
        return { error: "Expected one JSON array result for each input." };
      } finally {
        rmSync(cwd, { recursive: true, force: true });
      }
    };
    const stages = {
      originalOld: execute(oldNode, original),
      originalNew: execute(newNode, original),
      candidateNew: execute(newNode, candidate),
    };
    const runtime = stageDifference(stages.originalOld, stages.originalNew);
    const code = stageDifference(stages.originalNew, stages.candidateNew);
    const endToEnd = stageDifference(stages.originalOld, stages.candidateNew);
    const scopeDigest = canonicalDigest(scope);
    const deltas = (["runtime", "code"] as const).flatMap(pair =>
      (pair === "runtime" ? runtime : code).map(delta => {
        const approval = approvals.find(({ scope, pair: approvedPair, predicate }) => {
          const { kind, ...approvedDelta } = predicate;
          return approvedPair === pair && canonicalDigest(scope) === scopeDigest &&
            canonicalJson(delta) === canonicalJson(approvedDelta);
        });
        return { pair, ...delta, approval };
      }));
    const decision = Object.values(stages).some(stage => stage.error) ? "unverified"
      : deltas.some(delta => !delta.approval) ? "different"
      : deltas.length ? "approved-deltas" : "matched";
    return { schema: "rewa.upgrade.node/1", decision, scope, stages, runtime, code, endToEnd, deltas };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
