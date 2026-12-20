import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { CommandSpec } from "../command.js";
import { CliStop } from "../shared.js";
import { REVIEW_DEFAULTS, outputInsideCandidate, review } from "../../rewa/review.js";

const posix = (s: string) => /^[a-zA-Z0-9_./:=@%+,-]+$/.test(s) ? s : "'" + s.replaceAll("'", "'\\''") + "'";
const powershell = (s: string) => /^[a-zA-Z0-9_./:\\=@%+,-]+$/.test(s) ? s : "'" + s.replaceAll("'", "''") + "'";

/** One shell line for people. Agents should run `argv` directly and never parse this string. */
export function shellLine(argv: string[], platform = process.platform): string {
  if (platform === "win32") return "& " + argv.map(powershell).join(" ");
  return argv.map(posix).join(" ");
}

const SETTINGS = [
  { flag: "seed", key: "seed", description: "Seed for partner order and the random tail." },
  { flag: "budget", key: "budget", description: "Calls across fresh anchor sessions." },
  { flag: "sessions", key: "sessions", description: "Fresh processes for anchor and A,A,B sessions." },
  { flag: "random-calls", key: "randomCalls", description: "Seeded random calls in the warm stream." },
  { flag: "shrink-runs", key: "shrinkRuns", description: "Candidate runs spent on reducing a failing sequence." },
] as const;

export const reviewCommand: CommandSpec = {
  name: "review",
  summary: "compare a port with a bundled source, reduce failures to a native test and verify a receipt by rerunning it",
  usesLlm: false,
  flags: [
    {name:"suite",kind:"string",value:"<id>",description:"date (default), escape, integer or float.",example:"--suite date"},
    {name:"target",kind:"string",value:"<language>",description:"go (default), rust, python or cargo. Integer requires rust, python or cargo. Float requires rust or cargo.",example:"--target rust"},
    {name:"member",kind:"string",value:"<name>",description:"Cargo workspace package name (required for multiple libraries).",example:"--member frontend"},
    {name:"example",kind:"string",value:"<port>",description:"Run the bundled bad or good port.",example:"--example bad"},
    {name:"candidate",kind:"dir",value:"<dir>",description:"Your source directory or locked Cargo package, instead of --example.",example:"--candidate review/date/good"},
    {name:"input",kind:"string",allowEmpty:true,value:"<value>",description:"Append a timestamp in ms or invalid for date, text for escape, a:b for integer or a decimal, nan, inf or -inf for float. Use --input=VALUE for values that start with -.",example:"--input 1e21"},
    {name:"challenge",kind:"path",value:"<file>",description:"Reviewer rows, or an object with cases and required sequences.",example:"--challenge review/more.json"},
    {name:"schedule",kind:"string",value:"full",description:"Always run the full sequence schedule.",example:"--schedule full"},
    {name:"verify",kind:"path",value:"<file>",description:"Check a receipt and repeat the comparison.",example:"--verify runs/review-ID/receipt.json"},
    {name:"runs-dir",kind:"path",value:"<dir>",description:"Output parent, outside the candidate. Defaults to runs/, or ~/.rewa/runs when runs/ would fall inside the candidate.",example:"--runs-dir runs"},
    ...SETTINGS.map(s => ({ name: s.flag, kind: "int" as const, value: "<n>", description: s.description + " Default " + REVIEW_DEFAULTS[s.key] + ".", example: "--" + s.flag + " " + REVIEW_DEFAULTS[s.key] })),
    {name:"json",kind:"boolean",description:"Print a machine-readable decision."},
  ],
  examples:["review --example bad","review --suite escape --example good","review --candidate review/date/good --input 0 --json"],
  async run(flags,ctx) {
    const suite = flags.suite ?? "date";
    const example = flags.example;
    const member = flags.member as string | undefined;
    const target = flags.target ?? "go";
    if (target !== "go" && target !== "rust" && target !== "python" && target !== "cargo")
      throw new CliStop(2,"Choose --target go, rust, python or cargo.",true);
    if ((suite !== "date" && suite !== "escape" && suite !== "integer" && suite !== "float") || (example !== undefined && example !== "good" && example !== "bad") ||
        (example === undefined) === (flags.candidate === undefined))
      throw new CliStop(2,"Choose --suite date, escape, integer or float and exactly one of --candidate <dir> or --example good|bad.",true);
    const candidate = example === undefined ? resolve(ctx.cwd, String(flags.candidate)) :
      fileURLToPath(new URL("../../../review/" + suite + "/" + (target === "go" ? "" : target + "/") + example,import.meta.url));
    const input = flags.input as string | undefined;
    const challenge = flags.challenge === undefined ? undefined : resolve(ctx.cwd, String(flags.challenge));
    const schedule = flags.schedule as "full" | undefined;
    const verify = flags.verify === undefined ? undefined : resolve(ctx.cwd, String(flags.verify));
    let runsDir = flags["runs-dir"] === undefined ? join(ctx.cwd, "runs") : resolve(ctx.cwd, String(flags["runs-dir"]));
    let movedRuns = false;
    if (flags["runs-dir"] === undefined && outputInsideCandidate(candidate, runsDir)) {
      runsDir = join(homedir(), ".rewa", "runs");
      movedRuns = true;
    }
    const settings: Record<string, number> = {};
    for (const s of SETTINGS) if (flags[s.flag] !== undefined) settings[s.key] = Number(flags[s.flag]);
    const r = review({suite, target, member, candidate, input, challenge, runsDir, verify, schedule, ...settings});

    let script = process.argv[1] ?? "";
    try { script = realpathSync.native(script); } catch { /* keep the given path */ }
    const base = [process.execPath, ...process.execArgv, script, "review", "--suite", String(suite),
      ...(target === "go" ? [] : ["--target", target]),
      ...(member === undefined ? [] : ["--member", member]),
      ...(example ? ["--example", String(example)] : ["--candidate", candidate]),
      ...(challenge ? ["--challenge", challenge] : []),
      ...(schedule ? ["--schedule", schedule] : []),
      ...(input === undefined ? [] : ["--input=" + input]),
      "--runs-dir", runsDir,
      ...SETTINGS.flatMap(s => flags[s.flag] === undefined ? [] : ["--" + s.flag, String(flags[s.flag])])];
    const receipt = typeof r.receipt === "string" ? r.receipt : undefined;
    // A replay of the receipt just written, or of the receipt given. Never present a
    // new review as confirmation of an older receipt.
    const verifyArgv = receipt ? [...base, "--verify", receipt] : verify ? [...base, "--verify", verify] : undefined;
    const newArgv = base;
    const replay = verifyArgv ? shellLine(verifyArgv) : shellLine(newArgv);
    // Windows PowerShell 5.1 drops embedded double quotes when it calls a native program.
    const replayNote = process.platform === "win32" && (verifyArgv ?? newArgv).some(a => a.includes('"'))
      ? "An argument contains a double quote. Windows PowerShell 5.1 drops it; run the line in PowerShell 7.3+ or run replayArgv directly." : undefined;
    const next = r.decision === "invalid" ? {
      verifyAgain: { argv: verifyArgv, command: verifyArgv && shellLine(verifyArgv), meaning: "Checks the same receipt again. It stays invalid until the inputs match." },
      newReview: { argv: newArgv, command: shellLine(newArgv), meaning: "Creates new evidence for the current files. It does not validate the old receipt." },
    } : undefined;
    const display = (path:string) => relative(ctx.cwd,path).replaceAll("\\","/") || ".";
    if (flags.json) ctx.io.out(JSON.stringify({...r, runsDir, movedRuns, replay, replayArgv: verifyArgv ?? newArgv, replayNote, next}) + "\n");
    else {
      const lines = ["REWA   " + r.decision.toUpperCase() + (r.verified ? "   independently replayed" : "")];
      if (r.reason) lines.push(String(r.reason));
      if (r.failure) lines.push("Reason kind   " + r.failure.kind);
      if (typeof r.checked === "number" && r.failures !== undefined) {
        lines.push(String(r.caller), (r.checked - Number(r.failures)) + "/" + r.checked + " table rows matched   " + String(r.candidateSha256).slice(0,12));
        const cov = r.coverage;
        lines.push((Number(r.sequenceChecked) - Number(r.sequenceFailures)) + "/" + r.sequenceChecked + " ordered calls matched in " +
          cov.freshProcesses + " fresh processes and a warm stream of " + cov.warmCalls + " calls, run twice");
        if (r.reviewerSequences) lines.push(r.reviewerSequences + " required reviewer sequences ran in full");
        if (!r.stable) lines.push("Repeat runs disagreed. Inspect state and nondeterminism.");
        const s = r.sequence;
        // A one-call reduction of a table row repeats the witness below.
        if (s && !(r.witness && s.calls.length === 1)) {
          lines.push("Failing sequence   " + s.calls.length + " calls" + (s.confirmed ? ", reduced from " + s.reduction.from + " (" + s.reduction.stop + ", " + s.reduction.runs + " runs)" : ", not reduced"),
            "Calls   " + JSON.stringify(s.calls.map(c => c.value)),
            "Final call alone is correct   " + s.isolatedMatches,
            "Expected   " + JSON.stringify(s.expected), "Actual     " + JSON.stringify(s.actual));
        }
        for (const c of r.crashes ?? []) lines.push("Crash in " + c.process + "   " + c.detail.split("\n")[0]);
        for (const e of r.sideEffects ?? []) lines.push("Side effect on " + e.stream + " in " + e.process + "   " + JSON.stringify(e.sample));
        if ((r.sideEffectCount ?? 0) > (r.sideEffects?.length ?? 0)) lines.push("… " + (r.sideEffectCount - r.sideEffects.length) + " more side effects in the JSON receipt digest (" + r.sideEffectCount + " in total)");
        if ((r.crashCount ?? 0) > (r.crashes?.length ?? 0)) lines.push("… " + (r.crashCount - r.crashes.length) + " more crashed processes (" + r.crashCount + " in total)");
        if (!r.regression && r.regressionCheck) lines.push("Regression test   " + r.regressionCheck);
        if (r.regression) lines.push(({go:"Go",rust:"Rust",python:"Python",cargo:"Cargo"})[target] + " regression test   " + display(r.regression) + "   (" + r.regressionCheck + ")");
        const w = r.witness;
        if (w) lines.push("Smallest failing input by text length   " + w.op + " " + JSON.stringify(w.value),
          "Expected   " + JSON.stringify(w.expected), "Actual     " + JSON.stringify(w.actual));
        if (r.extra) lines.push("Extra input   " + JSON.stringify(r.extra));
        for (const l of r.limits ?? []) lines.push("Limit   " + l);
        lines.push(String(r.scope));
      }
      if (movedRuns) lines.push("Output moved outside the candidate   " + runsDir);
      if (next) lines.push("Verify the same receipt   " + (next.verifyAgain.command ?? "(no receipt)"), "Or create new evidence   " + next.newReview.command);
      else lines.push((verifyArgv ? "Verify again   " : "Run again   ") + replay);
      if (replayNote) lines.push("Note   " + replayNote);
      ctx.io.out(lines.join("\n") + "\n");
    }
    return r.exitCode;
  },
};
