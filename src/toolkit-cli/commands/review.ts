import { fileURLToPath } from "node:url";
import { relative, resolve } from "node:path";
import type { CommandSpec } from "../command.js";
import { CliStop } from "../shared.js";
import { review } from "../../rewa/review.js";
import { rewaRunsDir } from "./check.js";

const quote = (s: string) => /^[a-zA-Z0-9_./:\\-]+$/.test(s) ? s :
  "'" + s.replaceAll("'", process.platform === "win32" ? "''" : "'\\''") + "'";

export const reviewCommand: CommandSpec = {
  name: "review",
  summary: "compare a Go caller with a bundled source and verify a receipt by rerunning it",
  usesLlm: false,
  flags: [
    {name:"suite",kind:"string",value:"<id>",description:"date (default) or escape.",example:"--suite date"},
    {name:"example",kind:"string",value:"<port>",description:"Run the bundled bad or good port.",example:"--example bad"},
    {name:"candidate",kind:"dir",value:"<dir>",description:"Your flat Go package port, instead of --example.",example:"--candidate review/date/good"},
    {name:"input",kind:"string",allowEmpty:true,value:"<value>",description:"Append a timestamp in ms or invalid for date, or text for escape.",example:"--input 1e21"},
    {name:"challenge",kind:"path",value:"<file>",description:"Append reviewer inputs from a local JSON array.",example:"--challenge review/more.json"},
    {name:"verify",kind:"path",value:"<file>",description:"Check a receipt and repeat the comparison.",example:"--verify runs/review-ID/receipt.json"},
    {name:"runs-dir",kind:"path",value:"<dir>",description:"Output parent. Defaults to runs/.",example:"--runs-dir runs"},
    {name:"json",kind:"boolean",description:"Print a machine-readable decision."},
  ],
  examples:["review --example bad","review --suite escape --example good","review --candidate review/date/good --input 0 --json"],
  async run(flags,ctx) {
    const suite = flags.suite ?? "date";
    const example = flags.example;
    if ((suite !== "date" && suite !== "escape") || (example !== undefined && example !== "good" && example !== "bad") ||
        (example === undefined) === (flags.candidate === undefined))
      throw new CliStop(2,"Choose --suite date or escape and exactly one of --candidate <dir> or --example good|bad.",true);
    const candidate = example === undefined ? String(flags.candidate) :
      fileURLToPath(new URL("../../../review/" + suite + "/" + example,import.meta.url));
    const input = flags.input as string | undefined;
    const challenge = flags.challenge as string | undefined;
    const r = review({suite, candidate, input, challenge, runsDir:rewaRunsDir(flags,ctx), verify:flags.verify as string | undefined});
    const display = (path:string) => relative(ctx.cwd,path).replaceAll("\\","/") || ".";
    const executable = resolve(ctx.cwd,"dist/rewa-cli.js") === process.argv[1] ? "node dist/rewa-cli.js" :
      process.argv[1]?.includes("node_modules") ? "npx --no-install rewa" : "rewa";
    const command = executable + " review --suite " + suite +
      (example ? " --example " + example : " --candidate " + quote(display(candidate))) +
      (flags["runs-dir"] ? " --runs-dir " + quote(display(String(flags["runs-dir"]))) : "") +
      (challenge ? " --challenge " + quote(display(challenge)) : "") +
      (input === undefined ? "" : " --input=" + quote(input));
    const replay = command + (r.receipt ? " --verify " + quote(display(r.receipt)) : "");
    if (flags.json) ctx.io.out(JSON.stringify({...r,replay}) + "\n");
    else {
      const lines = ["REWA   " + r.decision.toUpperCase() + (r.verified ? "   independently replayed" : "")];
      if (r.reason) lines.push(r.reason);
      if (r.checked && r.failures !== undefined) {
        lines.push(r.caller!, (r.checked-r.failures) + "/" + r.checked + " table rows matched   " + r.candidateSha256!.slice(0,12),
          (r.sequenceChecked!-r.sequenceFailures!) + "/" + r.sequenceChecked + " ordered calls matched");
        if (!r.stable) lines.push("Repeat runs disagreed. Inspect state and nondeterminism.");
        if (r.sequence && r.sequence.calls.length > 1) {
          lines.push("Replay in one process   " + JSON.stringify(r.sequence.calls),
            "Final call alone matched   " + r.sequence.isolatedMatches,
            "Expected   " + JSON.stringify(r.sequence.expected), "Actual     " + JSON.stringify(r.sequence.actual));
        } else if (r.sequence && r.failures === 0) lines.push("Call   " + JSON.stringify(r.sequence));
        else if (!r.sequence && r.sequenceFailures) lines.push("No stable short reproduction. Rerun the full review.");
        if (r.regression) lines.push("Go regression test   " + display(r.regression));
        const w = r.witness;
        if (w) lines.push("Smallest failing input by text length   " + w.op + " " + JSON.stringify(w.value),
          "Expected   " + JSON.stringify(w.expected), "Actual     " + JSON.stringify(w.actual));
        if (r.extra) lines.push("Extra input   " + JSON.stringify(r.extra));
        lines.push(r.scope!);
      }
      lines.push("Run again   " + replay);
      ctx.io.out(lines.join("\n") + "\n");
    }
    return r.exitCode;
  },
};
