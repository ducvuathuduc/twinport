import { spawnSync } from "node:child_process";
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { sha256Hex } from "../canonical.js";
import { outputInsideCandidate, review } from "../review.js";
import { distinct, type Call } from "../sequence.js";

type Engine = "rust-anything" | "go-anything";
interface Args {
  engine: Engine;
  args: string[];
  inputs?: string;
  fn?: string;
  candidate?: string;
  runsDir?: string;
}

export function parseUpstreamArgs(argv: readonly string[]): Args | undefined {
  const [command, ...rest] = argv;
  if (!["record", "diff", "gate", "selftest"].includes(command)) return;
  const options: Record<string, string> = {};
  const args: string[] = [];
  let app = false;
  const separator = rest.indexOf("--");
  const flags = separator === -1 ? rest : rest.slice(0, separator);
  if (!flags.some(flag => flag === "--engine" || flag.startsWith("--engine="))) return;
  for (let i = 0; i < flags.length; i++) {
    const flag = flags[i];
    if (flag === "--rewa-app") {
      app = true;
      continue;
    }
    const [key] = flag.split("=", 1);
    if (!["--engine", "--rewa-inputs", "--rewa-function", "--rewa-candidate", "--rewa-runs-dir"].includes(key)) {
      if (key.startsWith("--rewa-")) throw new Error("Unknown upstream adapter option: " + key);
      args.push(flag);
      continue;
    }
    const value = flag.startsWith(key + "=") ? flag.slice(key.length + 1) : flags[++i];
    if (!value || value.startsWith("--") || Object.hasOwn(options, key)) throw new Error("Supply one value for " + key);
    options[key] = value;
  }
  const engine = options["--engine"];
  if (engine !== "go-anything" && engine !== "rust-anything") throw new Error("Choose rust-anything or go-anything.");
  if (app && command !== "record" && command !== "diff") throw new Error("Use rewa diff --rewa-app for app replay.");
  const inputs = options["--rewa-inputs"];
  const candidate = options["--rewa-candidate"];
  const fn = options["--rewa-function"];
  if (Boolean(inputs) !== Boolean(candidate) || (fn && !inputs) || (inputs && !app && !fn)) {
    throw new Error("For ordered escape review, supply --rewa-inputs, --rewa-candidate and (for function rows) --rewa-function.");
  }
  if (inputs && command !== "diff" && command !== "gate") throw new Error("Use diff or gate to run ordered review.");
  const subcommand = app ? ["app", command === "record" ? "record" : "replay"] : [command];
  return {
    engine, args: [...subcommand, ...args, ...(separator === -1 ? [] : rest.slice(separator))],
    inputs, fn, candidate, runsDir: options["--rewa-runs-dir"],
  };
}

export function importCases(bytes: Buffer, fn: string | undefined) {
  if (bytes.length > 256 * 1024) throw new Error("Recording input must be at most 256 KiB.");
  const calls: Call[] = [];
  let excluded = 0;
  for (const [i, line] of new TextDecoder("utf-8", { fatal: true }).decode(bytes).split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    let parsed: unknown;
    try { parsed = JSON.parse(line); }
    catch { throw new Error("Invalid JSON on recording line " + (i + 1)); }
    const fail = () => new Error("Unsupported unary string call on recording line " + (i + 1));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw fail();
    const row = parsed as Record<string, unknown>;
    if (fn !== undefined && typeof row.fn !== "string") throw fail();
    if (fn !== undefined && row.fn !== fn) {
      excluded++;
      continue;
    }
    if (fn === undefined && Object.keys(row).some(key => key !== "name" && key !== "args")) throw fail();
    if (Object.hasOwn(row, "kwargs") || !Array.isArray(row.args) || row.args.length !== 1 ||
        typeof row.args[0] !== "string" || row.args[0].length > 8192) throw fail();
    calls.push({ op: "escape", value: row.args[0] });
    if (calls.length > 256) throw new Error("Select at most 256 recording rows for ordered review.");
  }
  if (calls.length === 0) throw new Error("No rows match the selected recording function.");
  return { cases: distinct(calls), sequences: [calls], rows: calls.length, excluded };
}

/**
 * External executables run with the caller's privileges. Use trusted engines and
 * projects. The outer receipt records observations without granting REWA parity.
 */
export function runUpstreamCli(argv: readonly string[]): number | undefined {
  try {
    const request = parseUpstreamArgs(argv);
    if (!request) return;
    const { engine, args, inputs, fn, candidate } = request;
    const runsDir = resolve(request.runsDir ?? "runs");
    const executable = (engine === "rust-anything" ? process.env.REWA_RUST_ANYTHING : process.env.REWA_GO_ANYTHING) ?? engine;
    let imported: ReturnType<typeof importCases> | undefined;
    let inputBytes: Buffer | undefined;
    if (inputs && candidate) {
      if (outputInsideCandidate(resolve(candidate), runsDir)) throw new Error("Use an output directory outside the candidate.");
      const stat = lstatSync(inputs);
      if (!stat.isFile() || stat.size > 256 * 1024) throw new Error("Expected an input JSONL file of at most 256 KiB.");
      inputBytes = readFileSync(inputs);
      imported = importCases(inputBytes, fn);
    }
    const version = spawnSync(executable, ["--version"], { encoding: "utf8", timeout: 10_000, maxBuffer: 64 * 1024, shell: false, windowsHide: true });
    if (version.error || version.status !== 0) {
      process.stderr.write("REWA could not identify " + engine + ". Install its native executable or set " +
        (engine === "rust-anything" ? "REWA_RUST_ANYTHING.\n" : "REWA_GO_ANYTHING.\n"));
      return 3;
    }
    const result = spawnSync(executable, args, { timeout: 300_000, maxBuffer: 16 * 1024 * 1024, shell: false, windowsHide: true });
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    if (result.error) process.stderr.write(result.error.message + "\n");

    mkdirSync(runsDir, { recursive: true });
    const evidence = mkdtempSync(join(runsDir, "upstream-"));
    let ordered: ReturnType<typeof review> | undefined;
    let challenge: string | undefined;
    if (result.status === 0 && !result.error && imported && candidate) {
      challenge = join(evidence, "challenge.json");
      writeFileSync(challenge, JSON.stringify({ cases: imported.cases, sequences: imported.sequences }) + "\n", { flag: "wx" });
      ordered = review({ suite: "escape", candidate: resolve(candidate), challenge, runsDir });
    }
    const receipt = join(evidence, "receipt.json");
    writeFileSync(receipt, JSON.stringify({
      schema: "rewa.upstream-receipt/1",
      engine, version: version.stdout.trim(), operation: argv[0], argvSha256: sha256Hex(JSON.stringify(args)),
      upstream: { exitCode: result.status, signal: result.signal, error: (result.error as NodeJS.ErrnoException | undefined)?.code,
        stdoutSha256: sha256Hex(result.stdout ?? Buffer.alloc(0)), stderrSha256: sha256Hex(result.stderr ?? Buffer.alloc(0)) },
      imported: inputBytes && imported && { sha256: sha256Hex(inputBytes), selected: imported.rows, excluded: imported.excluded, challenge },
      ordered: ordered && { decision: ordered.decision, receipt: ordered.receipt, regression: ordered.regression, reason: ordered.reason },
    }, null, 2) + "\n", { flag: "wx" });
    process.stderr.write("REWA upstream receipt: " + receipt + "\n");
    if (ordered) process.stderr.write("REWA ordered review: " + ordered.decision + "\n");
    if (result.error || result.status === null) return 3;
    return result.status || ordered?.exitCode || 0;
  } catch (error) {
    process.stderr.write("REWA upstream: " + (error instanceof Error ? error.message : String(error)) + "\n");
    return 2;
  }
}
