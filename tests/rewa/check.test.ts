// Feature: rewa, task 2.3: integration tests for `rewa check` and `rewa evidence show`.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createDefaultRegistry } from "../../src/adapters/index.js";
import { parseTrace, printTrace } from "../../src/engine/trace-codec.js";
import { runCheck } from "../../src/rewa/check.js";
import { contractDigest, loadContract } from "../../src/rewa/contract.js";
import { fileSha256 } from "../../src/rewa/digest.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const CLI = join(ROOT, "dist", "rewa-cli.js");
const CONTRACT = "examples/date-fns-isvalid/rewa.contract.json";
const CORRECTED = "examples/date-fns-isvalid/ports/corrected";
const LEGACY = "examples/date-fns-isvalid/ports/legacy";
const PIN = "a9739fb3e5384a810e90d7376446f6d84ecc5029";
const GO_BIN = join(homedir(), ".local", "go", "bin");
const ENV = { ...process.env, PATH: `${GO_BIN}${delimiter}${process.env.PATH ?? ""}` };
const TIMEOUT = 120_000;

interface WitnessJson {
  evidence: string;
  obligation: string;
  input: unknown;
  expected: { provenance: { line: number | null } };
}

interface CheckJson {
  schema: string;
  status: string;
  obligations: { id: string; status: string }[];
  witnesses: WitnessJson[];
  replay: string[];
  run: { id: string };
}

function probe(): { ok: boolean; reason: string } {
  if (!existsSync(CLI)) return { ok: false, reason: `${CLI} is missing; run npm run build first` };
  const go = spawnSync("go", ["version"], { env: ENV, encoding: "utf8", timeout: 30_000 });
  if (go.status !== 0) return { ok: false, reason: `go version failed: ${go.error?.message ?? go.stderr.trim()}` };
  const head = spawnSync("git", ["-C", join(ROOT, "vendor/date-fns"), "rev-parse", "HEAD"], { encoding: "utf8", timeout: 30_000 });
  if (head.status !== 0) return { ok: false, reason: "vendor/date-fns is missing; clone it at the pinned commit" };
  const commit = head.stdout.trim();
  if (commit !== PIN) return { ok: false, reason: `vendor/date-fns is at ${commit}, the example pins ${PIN}` };
  return { ok: true, reason: "" };
}

const pre = probe();
if (!pre.ok) console.warn(`check.test: skipping: ${pre.reason}`);

const BASE = mkdtempSync(join(tmpdir(), "rewa-check-"));
afterAll(() => rmSync(BASE, { recursive: true, force: true }));
let runs = 0;
const freshRunsDir = (): string => join(BASE, `runs-${++runs}`);

interface Run {
  status: number | null;
  stdout: string;
  stderr: string;
  ms: number;
}

const times: number[] = [];

function runCli(args: string[]): Run {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: ROOT, env: ENV, encoding: "utf8", timeout: TIMEOUT });
  if (r.error !== undefined) throw r.error;
  const out = { status: r.status, stdout: r.stdout, stderr: r.stderr, ms: Date.now() - t0 };
  times.push(out.ms);
  return out;
}

interface Checked {
  run: Run;
  dir: string;
  json: CheckJson;
}

let corrected: Checked | undefined;
let legacy: Checked | undefined;

function correctedJson(): Checked {
  if (corrected === undefined) {
    const dir = freshRunsDir();
    const run = runCli(["check", "--contract", CONTRACT, "--candidate", CORRECTED, "--runs-dir", dir, "--json"]);
    corrected = { run, dir, json: JSON.parse(run.stdout) as CheckJson };
  }
  return corrected;
}

function legacyJson(): Checked {
  if (legacy === undefined) {
    const dir = freshRunsDir();
    const run = runCli(["check", "--contract", CONTRACT, "--candidate", LEGACY, "--runs-dir", dir, "--json"]);
    legacy = { run, dir, json: JSON.parse(run.stdout) as CheckJson };
  }
  return legacy;
}

function writeContract(name: string, mutate: (raw: Record<string, unknown>) => void): string {
  const raw = JSON.parse(readFileSync(join(ROOT, CONTRACT), "utf8")) as Record<string, unknown>;
  mutate(raw);
  const file = join(BASE, name);
  writeFileSync(file, `${JSON.stringify(raw, null, 2)}\n`);
  return file;
}

describe("rewa check on the date-fns example", () => {
  it.skipIf(!pre.ok)("refuses a recorded obligation when the policy ignores a required error message", () => {
    const contract = writeContract("ignored-message.json", (raw) => {
      const first = (raw.obligations as { observe: string[] }[])[0];
      first.observe.push("throw.message");
      raw.obligations = [first];
    });
    const check = runCli(["check", "--contract", contract, "--candidate", CORRECTED, "--runs-dir", freshRunsDir(), "--json"]);
    expect(check.status).toBe(3);
    expect(JSON.parse(check.stdout).obligations[0]).toMatchObject({
      status: "incomplete", reasons: ["refused"], detail: expect.stringContaining("throw.message")
    });
  }, TIMEOUT);

  it.skipIf(!pre.ok)(
    "counts each in-domain unrecordable entry once and keeps invocation gaps separate",
    async () => {
      const contractPath = join(ROOT, CONTRACT);
      const { contract } = loadContract(contractPath);
      const [obligation] = contract.obligations;
      const trace = parseTrace(readFileSync(join(ROOT, "examples/date-fns-isvalid/range.trace")));
      if (!trace.ok) throw new Error(trace.error.message);
      const [matching, excluded] = trace.entries;
      const { origin, zone, locale } = matching;
      const unrecordable = { origin, zone, locale, args: matching.args, unrecordable: { reason: "source could not record" } };
      const tracePath = join(BASE, "missing-cases.trace");
      writeFileSync(tracePath, printTrace(trace.meta, [
        matching,
        excluded,
        unrecordable,
        unrecordable,
        { ...unrecordable, args: excluded.args },
        { ...matching, args: [...matching.args, ...matching.args] },
      ], { keyValues: [] }));
      contract.obligations = [{ ...obligation, oracle: { kind: "trace", path: tracePath, sha256: fileSha256(tracePath) } }];
      contract.exclude = [{ rule: "EX-NULL", predicate: { arg: 0, t: "null" }, reason: "null is outside this contract" }];

      const registry = createDefaultRegistry();
      vi.stubEnv("PATH", ENV.PATH);
      try {
        const { result } = await runCheck({
          contract, contractPath, contractDigest: contractDigest(contract), root: ROOT,
          candidateDir: join(ROOT, "examples/date-fns-isvalid/ports/fixed-year1"),
          runsDir: freshRunsDir(), runId: "missing-cases", registry: () => registry, cliArgv: ["node", CLI],
        });
        expect(result.obligations[0]).toMatchObject({
          status: "incomplete",
          reasons: ["unrecordable", "invocation"],
          cases: 2,
          passed: 1,
          failed: 0,
          excluded: { count: 2, rules: { "EX-NULL": 2 } },
          unrecordable: 2,
        });
        expect(result.counts).toMatchObject({
          run: 3, passed: 1, failed: 0, excluded: 2, unrecordable: 2, byClass: { invocation: 1 },
        });
      } finally {
        vi.unstubAllEnvs();
        registry.disposeAll();
      }
    },
    TIMEOUT,
  );

  it.skipIf(!pre.ok)(
    "--json prints one Check_Result: failed, RANGE passed, YEAR1 failed, FORMAT incomplete, witness line 6",
    () => {
      const { run, json } = correctedJson();
      expect(run.status).toBe(1);
      expect(run.ms).toBeLessThan(TIMEOUT);
      expect(json.schema).toBe("rewa.check/1");
      expect(json.status).toBe("failed");
      const statuses = Object.fromEntries(json.obligations.map((o) => [o.id, o.status]));
      expect(statuses).toEqual({
        "ISVALID-RANGE-001": "passed",
        "ISVALID-YEAR1-001": "failed",
        "FORMAT-THROW-001": "incomplete",
      });
      expect(json.witnesses[0]?.expected.provenance.line).toBe(6);
    },
    TIMEOUT,
  );

  it.skipIf(!pre.ok)(
    "the legacy port exits 1",
    () => {
      const { run, json } = legacyJson();
      expect(run.status).toBe(1);
      expect(run.ms).toBeLessThan(TIMEOUT);
      expect(json.status).toBe("failed");
    },
    TIMEOUT,
  );

  it.skipIf(!pre.ok)(
    "the recorded replay argv reproduces the same status and first witness input",
    () => {
      const source = correctedJson().json;
      expect(source.replay[0]).toBe("node");
      const argv = [process.execPath, ...source.replay.slice(1), "--runs-dir", freshRunsDir(), "--json"];
      const t0 = Date.now();
      const r = spawnSync(argv[0], argv.slice(1), { cwd: ROOT, env: ENV, encoding: "utf8", timeout: TIMEOUT });
      if (r.error !== undefined) throw r.error;
      const ms = Date.now() - t0;
      times.push(ms);
      expect(ms).toBeLessThan(TIMEOUT);
      expect(r.status).toBe(1);
      const json = JSON.parse(r.stdout) as CheckJson;
      expect(json.status).toBe(source.status);
      expect(json.witnesses[0]?.input).toEqual(source.witnesses[0]?.input);
    },
    TIMEOUT,
  );

  it.skipIf(!pre.ok)(
    "text mode prints at most 12 lines",
    () => {
      const run = runCli(["check", "--contract", CONTRACT, "--candidate", CORRECTED, "--runs-dir", freshRunsDir()]);
      expect(run.status).toBe(1);
      expect(run.ms).toBeLessThan(TIMEOUT);
      const lines = run.stdout.split(/\r?\n/).filter((l) => l.trim() !== "");
      expect(lines.length).toBeLessThanOrEqual(12);
    },
    TIMEOUT,
  );

  it.skipIf(!pre.ok)(
    "--quiet prints one line",
    () => {
      const run = runCli(["check", "--contract", CONTRACT, "--candidate", CORRECTED, "--only", "ISVALID-YEAR1-001", "--runs-dir", freshRunsDir(), "--quiet"]);
      expect(run.status).toBe(1);
      expect(run.ms).toBeLessThan(TIMEOUT);
      expect(run.stdout.trim().split(/\r?\n/)).toHaveLength(1);
    },
    TIMEOUT,
  );

  it.skipIf(!pre.ok)(
    "an invalid Contract exits 2 and names /schema",
    () => {
      const file = writeContract("bad-schema.json", (raw) => {
        raw.schema = "x";
      });
      const run = runCli(["check", "--contract", file, "--candidate", CORRECTED, "--runs-dir", freshRunsDir()]);
      expect(run.status).toBe(2);
      expect(run.stderr).toContain("/schema");
    },
    TIMEOUT,
  );

  it.skipIf(!pre.ok)(
    "--only with an unknown Obligation exits 2",
    () => {
      const run = runCli(["check", "--contract", CONTRACT, "--candidate", CORRECTED, "--only", "NOPE-001", "--runs-dir", freshRunsDir()]);
      expect(run.status).toBe(2);
      expect(run.stderr).toContain("NOPE-001");
    },
    TIMEOUT,
  );

  it.skipIf(!pre.ok)(
    "a Contract whose source.repo is missing exits 2 with the clone fix",
    () => {
      const file = writeContract("missing-repo.json", (raw) => {
        raw.source = { ...(raw.source as Record<string, unknown>), repo: "vendor/does-not-exist" };
      });
      const run = runCli(["check", "--contract", file, "--candidate", CORRECTED, "--runs-dir", freshRunsDir()]);
      expect(run.status).toBe(2);
      expect(run.stderr).toContain("git clone");
    },
    TIMEOUT,
  );

  it.skipIf(!pre.ok)(
    "a Contract with no Obligations exits 3 (incomplete)",
    () => {
      const file = writeContract("no-obligations.json", (raw) => {
        raw.obligations = [];
      });
      const run = runCli(["check", "--contract", file, "--candidate", CORRECTED, "--runs-dir", freshRunsDir(), "--json"]);
      expect(run.status).toBe(3);
      const json = JSON.parse(run.stdout) as CheckJson;
      expect(json.status).toBe("incomplete");
      expect(json.obligations).toEqual([]);
    },
    TIMEOUT,
  );

  it.skipIf(!pre.ok)(
    "evidence show pages the legacy RANGE group",
    () => {
      const checked = legacyJson();
      const witness = checked.json.witnesses.find((w) => w.obligation === "ISVALID-RANGE-001");
      expect(witness).toBeDefined();
      const run = runCli(["evidence", "show", witness?.evidence as string, "--page", "1", "--runs-dir", checked.dir]);
      expect(run.status).toBe(0);
      const page = JSON.parse(run.stdout) as { schema: string; obligation: string; total: number; cases: unknown[] };
      expect(page.schema).toBe("rewa.evidence-page/1");
      expect(page.obligation).toBe("ISVALID-RANGE-001");
      expect(page.total).toBe(10);
      expect(page.cases).toHaveLength(10);
    },
    TIMEOUT,
  );

  it.skipIf(!pre.ok)(
    "every CLI run finishes under 120 s",
    () => {
      expect(times.length).toBeGreaterThan(0);
      for (const ms of times) expect(ms).toBeLessThan(TIMEOUT);
    },
    TIMEOUT,
  );
});
