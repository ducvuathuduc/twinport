import type { CommandSpec } from "../command.js";
import { CliStop } from "../shared.js";
import { reviewProject } from "../../rewa/project.js";
import { rewaRunId, rewaRunsDir } from "./check.js";

export const projectCommand: CommandSpec = {
  name: "project",
  summary: "check every owner-pinned contract and independently rerun passes",
  usesLlm: false,
  flags: [
    { name: "manifest", kind: "file", value: "<file>", description: "Owner-reviewed rewa.project/1 file.", required: true, example: "--manifest project.json" },
    { name: "sha256", kind: "string", value: "<digest>", description: "Trusted SHA-256 of the exact manifest bytes.", required: true, example: "--sha256 <digest>" },
    { name: "runs-dir", kind: "path", value: "<dir>", description: "Parent for check and verification evidence.", example: "--runs-dir runs" },
    { name: "json", kind: "boolean", description: "Print one rewa.review/1 JSON document." },
  ],
  examples: ["project --manifest project.json --sha256 <digest>"],
  async run(flags, ctx) {
    const { io } = ctx;
    try {
      const r = await reviewProject({
        root: ctx.cwd, manifest: flags.manifest as string, sha256: flags.sha256 as string,
        runsDir: rewaRunsDir(flags, ctx), runId: rewaRunId(ctx, "project"),
        registry: ctx.registry, cliArgv: [process.execPath, process.argv[1]],
        log: line => io.err(line + "\n"),
      });
      if (flags.json) io.out(JSON.stringify(r, null, 2) + "\n");
      else {
        const count = r.contracts.length;
        io.out("REWA  /  " + r.decision.toUpperCase() + "  /  " + count + (count === 1 ? " contract" : " contracts") + "\n");
        if (!r.contracts.length) io.out("  The owner has not pinned any contracts.\n");
        for (const row of r.contracts) {
          io.out("  " + row.decision.toUpperCase() + "  " + row.contract + "\n    " + row.reason + "\n");
          if (row.witness) {
            const { input, expected, actual } = row.witness;
            io.out("    input " + JSON.stringify(input) + "\n    expected " + JSON.stringify(expected) + "\n    actual " + JSON.stringify(actual) + "\n");
            io.out("    replay argv " + JSON.stringify(row.replay) + "\n");
          }
        }
        io.out("  Evidence  " + r.report + "\n");
      }
      return r.exitCode;
    } catch (e) {
      throw new CliStop(2, e instanceof Error ? e.message : String(e));
    }
  },
};
