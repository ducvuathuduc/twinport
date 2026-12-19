// The host owns both the manifest digest and the checkout. Never take scope from a candidate receipt.
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { z } from "zod";
import { sha256Hex } from "./canonical.js";
import { type Contract, loadContract } from "./contract.js";
import { candidateDigest, fileSha256 } from "./digest.js";
import { type CheckOptions, type CheckResult, runCheck } from "./check.js";
import { type Decision, runVerify } from "./verify.js";
import { EXIT, rollUp } from "./status.js";

const text = z.string().trim().min(1);
const manifest = z.object({
  schema: z.literal("rewa.project/1"),
  contracts: z.array(z.object({
    contract: text, digest: z.string().regex(/^[0-9a-f]{64}$/),
    candidate: text, entries: z.array(text).nonempty(),
  }).strict()),
}).strict();

export type Pin = z.infer<typeof manifest>["contracts"][number];

export function projectPin(bytes: Buffer, expected: string): Pin[] {
  // Hex is case-insensitive; PowerShell's Get-FileHash prints uppercase.
  if (!/^[0-9a-fA-F]{64}$/.test(expected)) throw new Error("The pin must be 64 hexadecimal characters");
  if (sha256Hex(bytes) !== expected.toLowerCase()) throw new Error("Project digest differs from the owner's pin");
  const { contracts } = manifest.parse(JSON.parse(bytes.toString("utf8")));
  if (new Set(contracts.map(c => c.digest)).size !== contracts.length) throw new Error("Duplicate contract digest");
  return contracts;
}

export function uncovered(pin: Pin, c: Contract): string[] {
  return pin.entries.filter(entry => !c.obligations.some(o => o.entry === entry && o.criticality === "required"));
}

export function projectDecision(rows: readonly Decision[]): Decision {
  if (rows.includes("failed")) return "failed";
  if (rows.includes("invalid")) return "invalid";
  return rollUp(rows.filter(row => row !== "invalid"));
}

function inside(root: string, path: string): string {
  const abs = resolve(root, path);
  if (!existsSync(abs)) throw new Error("Missing " + path + ". Create the pinned checkout first; the example's README or smoke script shows how.");
  for (const p of [abs, realpathSync(abs)]) {
    const rel = relative(root, p);
    if (rel === ".." || rel.startsWith(".." + sep) || isAbsolute(rel)) throw new Error("Outside project: " + path);
  }
  return abs;
}

// The legacy file digester omits symlinks. Do not let their targets escape the review.
function snapshot(dir: string): string {
  function walk(path: string): void {
    if (lstatSync(path).isSymbolicLink()) throw new Error("Use ordinary files in the candidate");
    for (const e of readdirSync(path, { withFileTypes: true })) {
      if (e.isDirectory()) walk(join(path, e.name));
      else if (!e.isFile()) throw new Error("Unsupported candidate file: " + e.name);
    }
  }
  walk(dir);
  return candidateDigest(dir, []).sha256;
}

interface Review {
  contract: string;
  decision: Decision;
  reason: string;
  tree?: string;
  receipt?: string;
  open?: CheckResult["open"];
  witness?: CheckResult["witnesses"][number];
  replay?: string[];
  missingEntries?: string[];
  verified?: boolean;
}

type Options = Pick<CheckOptions, "root" | "runsDir" | "runId" | "registry" | "cliArgv" | "log"> &
  { manifest: string; sha256: string };

export async function reviewProject(o: Options) {
  const root = realpathSync(o.root);
  const pins = projectPin(readFileSync(o.manifest), o.sha256);
  const dir = join(o.runsDir, o.runId);
  if (existsSync(dir)) throw new Error("Choose a fresh project run directory");
  mkdirSync(dir, { recursive: true });
  const reviews: Review[] = [];
  const recheck: Array<() => void> = [];
  for (const [i, pin] of pins.entries()) {
    const row: Review = { contract: pin.contract, decision: "incomplete", reason: "Missing contract" };
    reviews.push(row);
    if (!existsSync(resolve(root, pin.contract))) continue;
    try {
      const contractPath = inside(root, pin.contract);
      const { contract, digest } = loadContract(contractPath);
      if (digest !== pin.digest) {
        row.decision = "invalid";
        row.reason = "Contract digest differs from the project pin";
        continue;
      }
      row.missingEntries = uncovered(pin, contract);
      const candidateDir = inside(root, pin.candidate);
      inside(root, contract.source.repo);
      for (const ob of contract.obligations) {
        if (ob.oracle && existsSync(resolve(root, ob.oracle.path))) inside(root, ob.oracle.path);
      }
      row.tree = snapshot(candidateDir);
      const opts = { ...o, root, contract, contractDigest: digest, contractPath, candidateDir, runsDir: dir };
      const { result, receiptPath } = await runCheck({ ...opts, runId: "check-" + i });
      row.receipt = result.receipt;
      row.open = result.open;
      row.witness = result.witnesses[0];
      row.replay = result.replay;
      row.decision = result.status;
      row.reason = result.open.map(x => x.id + " " + x.status).join(", ");
      if (result.status === "passed") {
        const verify = await runVerify({ ...opts, runId: "verify-" + i, receiptPath });
        row.decision = verify.decision;
        row.verified = verify.rerun?.status === "passed" && verify.decision === "passed";
        row.reason = verify.reason;
        if (row.decision === "passed" && !row.verified) {
          row.decision = "incomplete";
          row.reason = "No independent rerun";
        }
      }
      if (row.missingEntries.length) {
        row.reason += " | Missing required entries: " + row.missingEntries.join(", ");
        if (row.decision === "passed") row.decision = "incomplete";
      }
      recheck.push(() => {
        if (row.decision !== "passed") return;
        try {
          if (row.tree === snapshot(candidateDir) && loadContract(contractPath).digest === pin.digest &&
            contract.obligations.every(ob => !ob.oracle || fileSha256(inside(root, ob.oracle.path)) === ob.oracle.sha256)) return;
        } catch { /* input was removed or is no longer readable */ }
        row.decision = "invalid";
        row.reason = "Project inputs changed during review";
      });
    } catch (e) {
      row.decision = "incomplete";
      row.reason = e instanceof Error ? e.message : String(e);
    }
  }
  recheck.forEach(check => check());
  const decision = projectDecision(reviews.map(r => r.decision));
  const output = join(dir, "project.json");
  const result = { schema: "rewa.review/1", sha256: o.sha256.toLowerCase(), decision, exitCode: EXIT[decision],
    report: relative(root, output).split(sep).join("/"), contracts: reviews };
  writeFileSync(output, JSON.stringify(result, null, 2) + "\n");
  return result;
}
