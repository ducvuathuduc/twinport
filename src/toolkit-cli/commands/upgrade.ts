import { readFileSync, statSync } from "node:fs";
import { upgradeNode } from "../../rewa/upgrade.js";
import type { CommandSpec } from "../command.js";
import { CliStop } from "../shared.js";

const example = "upgrade --old-node ./node22 --new-node ./node24 --original original.mjs --candidate candidate.mjs --inputs inputs.json";
const file = (name:string,description:string,required=true) =>
  ({name,description,required,kind:"file" as const,value:"<file>"});

export const upgradeCommand: CommandSpec = {
  name:"upgrade", usesLlm:false,
  summary:"run trusted Node modules on two runtimes and separate runtime changes from code changes",
  flags:[
    file("old-node","Old Node executable."),
    file("new-node","New Node executable."),
    file("original","Trusted standalone ESM script reading a JSON array on stdin and printing a result array."),
    file("candidate","Trusted replacement script with the same protocol."),
    file("inputs","Nonempty JSON array of inputs."),
    file("approvals","Optional array of signed-off exact changes.",false),
  ],
  examples:[example],
  async run(flags,ctx) {
    function read(name:string) {
      const path=String(flags[name]);
      if(statSync(path).size>1024*1024) throw Error("File exceeds 1 MiB for --"+name);
      return new TextDecoder("utf-8",{fatal:true}).decode(readFileSync(path));
    }
    try {
      const result=upgradeNode({
        oldNode:String(flags["old-node"]),newNode:String(flags["new-node"]),
        original:read("original"),candidate:read("candidate"),
        inputs:JSON.parse(read("inputs")),approvals:flags.approvals?JSON.parse(read("approvals")):undefined,
      });
      ctx.io.out(JSON.stringify(result)+"\n");
      return result.decision==="unverified"?3:result.decision==="different"?1:0;
    } catch(e) {
      throw new CliStop(2,e instanceof SyntaxError?"Invalid inputs or approvals JSON.":(e as Error).message,true);
    }
  },
};
