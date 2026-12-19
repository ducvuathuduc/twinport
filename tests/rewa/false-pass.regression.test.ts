// Feature: rewa, release-handoff 1A and 1B: the two false passes reproduced on 553a975,
// driven through the real CLI (`check --json`, then `verify --json`).
//
// A. A Go port that returns the string "wrong result" on every input got
//    check exit 0 and verify exit 0: the classifier treated every tag difference
//    as a hidden numeric tag.
// B. A Contract whose exclusions cover all 118 recorded inputs reported
//    118 passed and 0 excluded: exclusions were applied to divergences only.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const CLI = join(ROOT, "dist", "rewa-cli.js");
const EX = "examples/date-fns-isvalid";
const PIN = "a9739fb3e5384a810e90d7376446f6d84ecc5029";
const GO_BIN = join(homedir(), ".local", "go", "bin");
const ENV = { ...process.env, PATH: `${GO_BIN}${delimiter}${process.env.PATH ?? ""}` };
const TIMEOUT = 180_000;

function probe(): { ok: boolean; reason: string } {
  if (!existsSync(CLI)) return { ok: false, reason: `${CLI} is missing; run npm run build first` };
  if (spawnSync("go", ["version"], { env: ENV, encoding: "utf8" }).status !== 0) return { ok: false, reason: "go is not on PATH" };
  const head = spawnSync("git", ["-C", join(ROOT, "vendor/date-fns"), "rev-parse", "HEAD"], { encoding: "utf8" });
  if (head.status !== 0 || head.stdout.trim() !== PIN) return { ok: false, reason: `vendor/date-fns is not at ${PIN}` };
  return { ok: true, reason: "" };
}
const pre = probe();
if (!pre.ok) console.warn(`false-pass.regression.test: skipping: ${pre.reason}`);

const BASE = mkdtempSync(join(tmpdir(), "rewa-falsepass-"));
afterAll(() => rmSync(BASE, { recursive: true, force: true }));
let n = 0;

interface ObligationJson {
  id: string;
  status: string;
  reasons: string[];
  cases?: number;
  passed?: number;
  failed?: number;
  excluded?: { count: number; rules: Record<string, number> };
}
interface CheckJson {
  status: string;
  counts: { run: number; passed: number; failed: number; excluded: number; byClass: Record<string, number> };
  obligations: ObligationJson[];
  run: { id: string };
}

function cli(args: string[]) {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: ROOT, env: ENV, encoding: "utf8", timeout: TIMEOUT });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

/** The example Contract with only ISVALID-RANGE-001, plus extra exclusions. */
function rangeContract(exclude: unknown[] = []): string {
  const raw = JSON.parse(readFileSync(join(ROOT, EX, "rewa.contract.json"), "utf8")) as Record<string, unknown>;
  delete raw.$schema;
  raw.obligations = (raw.obligations as { id: string }[]).filter((o) => o.id === "ISVALID-RANGE-001");
  raw.exclude = exclude;
  const file = join(BASE, `range-${++n}.contract.json`);
  writeFileSync(file, `${JSON.stringify(raw, null, 2)}\n`);
  return file;
}

function check(contract: string, candidate: string): { exit: number | null; json: CheckJson; receipt: string } {
  const runs = join(BASE, `runs-${++n}`);
  const r = cli(["check", "--contract", contract, "--candidate", candidate, "--runs-dir", runs, "--json"]);
  if (r.status === 2) throw new Error(`check usage error: ${r.stderr}`);
  const json = JSON.parse(r.stdout) as CheckJson;
  return { exit: r.status, json, receipt: join(runs, json.run.id, "receipt.json") };
}

function verify(receipt: string, contract: string, candidate: string): { exit: number | null; decision: string } {
  const r = cli(["verify", "--receipt", receipt, "--contract", contract, "--candidate", candidate, "--runs-dir", join(BASE, `vruns-${++n}`), "--json"]);
  const json = JSON.parse(r.stdout) as { decision: string };
  return { exit: r.status, decision: json.decision };
}

/** A copy of the fixed-year1 port whose IsValid returns the string "wrong result". */
function wrongStringPort(): string {
  const dir = join(BASE, `wrong-string-${++n}`);
  cpSync(join(ROOT, EX, "ports", "fixed-year1"), dir, { recursive: true });
  writeFileSync(join(dir, "isvalid.go"), 'package port\n\n// IsValid is a deliberately wrong candidate: it returns a string.\nfunc IsValid(date interface{}) string {\n\treturn "wrong result"\n}\n');
  return dir;
}

const sum = (o: ObligationJson): number => (o.passed ?? 0) + (o.failed ?? 0) + (o.excluded?.count ?? 0);

describe.skipIf(!pre.ok)("A. a string-returning port is never a pass", () => {
  it(
    "check fails it, verify of its receipt fails, and a forged pass receipt is rejected by the rerun",
    () => {
      const contract = rangeContract();
      const cand = wrongStringPort();
      const c = check(contract, cand);
      expect(c.exit).toBe(1);
      const ob = c.json.obligations[0];
      expect(ob.status).toBe("failed");
      expect(ob.failed).toBe(118);
      expect(ob.passed).toBe(0);
      expect(c.json.counts.byClass["wire-type"]).toBe(0);
      expect(verify(c.receipt, contract, cand)).toEqual({ exit: 1, decision: "failed" });

      const forged = JSON.parse(readFileSync(c.receipt, "utf8")) as { status: string; obligations: Record<string, string> };
      forged.status = "passed";
      forged.obligations["ISVALID-RANGE-001"] = "passed";
      writeFileSync(c.receipt, JSON.stringify(forged));
      expect(verify(c.receipt, contract, cand)).toEqual({ exit: 1, decision: "failed" });
    },
    TIMEOUT * 3,
  );

  it(
    "the correct candidate still passes check and verify on the same Contract",
    () => {
      const contract = rangeContract();
      const cand = join(ROOT, EX, "ports", "fixed-year1");
      const c = check(contract, cand);
      expect(c.exit).toBe(0);
      expect(c.json.obligations[0]).toMatchObject({ status: "passed", passed: 118, failed: 0 });
      expect(verify(c.receipt, contract, cand)).toEqual({ exit: 0, decision: "passed" });
    },
    TIMEOUT * 2,
  );
});

describe.skipIf(!pre.ok)("B. exclusions apply to every recorded case", () => {
  const all = [
    { rule: "EX-FLOAT", predicate: { arg: 0, t: "float" }, reason: "control: excludes every float input" },
    { rule: "EX-NULL", predicate: { arg: 0, t: "null" }, reason: "control: excludes every null input" },
    { rule: "EX-DATETIME", predicate: { arg: 0, t: "datetime" }, reason: "control: excludes every datetime input" },
  ];

  it(
    "all inputs excluded: incomplete (exit 3), 118 excluded, 0 passed, 0 failed, and verify does not accept it",
    () => {
      const contract = rangeContract(all);
      const cand = join(ROOT, EX, "ports", "fixed-year1");
      const c = check(contract, cand);
      expect(c.exit).toBe(3);
      const ob = c.json.obligations[0];
      expect(ob.status).toBe("incomplete");
      expect(ob.reasons).toContain("zero-cases");
      expect(ob).toMatchObject({ passed: 0, failed: 0, cases: 0 });
      expect(ob.excluded).toEqual({ count: 118, rules: { "EX-FLOAT": 70, "EX-NULL": 47, "EX-DATETIME": 1 } });
      expect(c.json.counts).toMatchObject({ run: 118, passed: 0, failed: 0, excluded: 118 });
      expect(verify(c.receipt, contract, cand)).toEqual({ exit: 3, decision: "incomplete" });
    },
    TIMEOUT * 2,
  );

  it(
    "mixed: excluding floats removes the legacy port's 10 float failures and counts every excluded match",
    () => {
      const contract = rangeContract([all[0]]);
      const c = check(contract, join(ROOT, EX, "ports", "legacy"));
      const ob = c.json.obligations[0];
      expect(ob.excluded).toEqual({ count: 70, rules: { "EX-FLOAT": 70 } });
      expect(ob).toMatchObject({ cases: 48, failed: 0, passed: 48, status: "passed" });
      expect(sum(ob)).toBe(118);
      expect(c.exit).toBe(0);
    },
    TIMEOUT,
  );

  it(
    "mixed: excluding nulls leaves the legacy port's float failures in place and reconciles to 118",
    () => {
      const contract = rangeContract([all[1]]);
      const c = check(contract, join(ROOT, EX, "ports", "legacy"));
      const ob = c.json.obligations[0];
      expect(ob.excluded).toEqual({ count: 47, rules: { "EX-NULL": 47 } });
      expect(ob).toMatchObject({ cases: 71, failed: 10, passed: 61, status: "failed" });
      expect(sum(ob)).toBe(118);
      expect(c.exit).toBe(1);
    },
    TIMEOUT,
  );
});

describe.skipIf(!pre.ok)("policy settings the engine cannot honor are refused", () => {
  it.each([
    ["signedZero false", (p: Record<string, { signedZero?: boolean }>) => (p.numeric.signedZero = false)],
    ["relative tolerance", (p: Record<string, { mode?: string }>) => (p.numeric.mode = "relative")],
  ])("%s exits 2 and names the field", (_name, mutate) => {
    const file = rangeContract();
    const raw = JSON.parse(readFileSync(file, "utf8")) as { policy: Record<string, never> };
    mutate(raw.policy as never);
    writeFileSync(file, JSON.stringify(raw));
    const r = cli(["check", "--contract", file, "--candidate", join(ROOT, EX, "ports", "fixed-year1"), "--runs-dir", join(BASE, `runs-${++n}`), "--json"]);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("/policy/");
  });
});
