import { readFileSync, statSync } from "node:fs";
import type { CommandSpec } from "../command.js";
import { CliStop } from "../shared.js";
import { handoff } from "../../rewa/handoff.js";

function read(file: string, limit: number) {
  const stat = statSync(file);
  if (!stat.isFile() || stat.size > limit) throw Error("Use a small local file.");
  return new TextDecoder("utf-8", {fatal:true}).decode(readFileSync(file));
}

export const handoffCommand: CommandSpec = {
  name:"handoff", usesLlm:false,
  summary:"preview a Go tier rule from reconstructed C# without executing it",
  flags:[
    {name:"source",kind:"path",required:true,value:"<file>",description:"Recovered.cs tier template.",example:"--source examples/recovered/Recovered.cs"},
    {name:"observations",kind:"file",value:"<file>",description:"Compare measured original, reconstruction and target rows.",example:"--observations rows.json"},
    {name:"evidence",kind:"path",value:"<file>",description:"Optional analysis JSON, up to 64 KiB.",example:"--evidence result.json"},
  ],
  examples:["handoff --source examples/recovered/Recovered.cs"],
  async run(flags,ctx) {
    try {
      const record = flags.evidence ? JSON.parse(read(String(flags.evidence),65536)) : undefined;
      const rows = flags.observations ? JSON.parse(read(String(flags.observations),1048576)) : undefined;
      const result = handoff(read(String(flags.source),4096),record,rows);
      ctx.io.out(JSON.stringify(result)+"\n");
      if (flags.observations && result.decision !== "matched") return result.decision === "different" ? 1 : 3;
      return 0;
    } catch(e) { throw new CliStop(2,e instanceof SyntaxError ? "Invalid Evidence or observations JSON." : (e as Error).message,true); }
  },
};
