import { join } from "node:path";
import type { CommandSpec } from "../command.js";
import { CliStop } from "../shared.js";
import { acceptCandidate } from "../../rewa/guard.js";

export const guardCommand: CommandSpec = {
  name: "guard accept",
  positional: "candidate",
  summary: "score a trusted repair and retain the best candidate by digest",
  usesLlm: false,
  flags: [
    {name: "candidate", kind: "dir", required: true, value: "<dir>", description: "Directory containing the candidate source."},
    {name: "suite", kind: "string", value: "<id>", description: "date (default), escape, integer or float."},
    {name: "target", kind: "string", value: "<language>", description: "go (default), rust, python or cargo."},
    {name: "member", kind: "string", value: "<name>", description: "Cargo workspace package."},
    {name: "held-out", kind: "file", value: "<file>", description: "Trusted reviewer cases and sequences, using the review challenge format."},
    {name: "protect", kind: "file", value: "<file>", description: "Additional owner-controlled file to pin in the store."},
    {name: "store", kind: "path", value: "<dir>", description: "Dedicated store for this candidate lineage. Defaults to repair-guard under the runs directory."},
    {name: "runs-dir", kind: "path", value: "<dir>", description: "Parent of the default repair-guard store."},
  ],
  examples: ["guard accept review/date/good --store ../date-guard"],
  async run(flags, ctx) {
    const suite = flags.suite ?? "date", target = flags.target ?? "go";
    if (suite !== "date" && suite !== "escape" && suite !== "integer" && suite !== "float")
      throw new CliStop(2, "Choose --suite date, escape, integer or float.", true);
    if (target !== "go" && target !== "rust" && target !== "python" && target !== "cargo")
      throw new CliStop(2, "Choose --target go, rust, python or cargo.", true);
    try {
      const result = acceptCandidate({
        suite, target, candidate: String(flags.candidate),
        store: flags.store as string | undefined ?? join(ctx.runsDir, "repair-guard"),
        member: flags.member as string | undefined,
        heldOut: flags["held-out"] as string | undefined,
        protect: flags.protect as string | undefined,
      });
      ctx.io.out(JSON.stringify(result) + "\n");
      return result.accepted ? 0 : 1;
    } catch (error) {
      throw new CliStop(3, (error as Error).message, false);
    }
  },
};
