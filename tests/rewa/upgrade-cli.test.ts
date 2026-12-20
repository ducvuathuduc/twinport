import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { run, REWA_COMMANDS } from "../../src/toolkit-cli.js";
import { REWA } from "../../src/product.js";

async function cli(args:string[]) {
  let out="", err="";
  const status=await run(args,{out:x=>out+=x,err:x=>err+=x},REWA,undefined,{commands:REWA_COMMANDS});
  return {out,err,status};
}

it("exposes upgrade and reports incomplete handoff observations", async () => {
  expect((await cli(["upgrade","--help"])).out).toContain("--old-node");
  const dir=mkdtempSync(join(tmpdir(),"upgrade-cli-"));
  try {
    const file=join(dir,"rows.json");
    writeFileSync(file,"[]");
    const r=await cli(["handoff","--source","examples/recovered/Recovered.cs","--observations",file]);
    expect(r.status).toBe(3);
    expect(JSON.parse(r.out).decision).toBe("unverified");
  } finally { rmSync(dir,{recursive:true}); }
});

const oldNode=process.env.REWA_TEST_OLD_NODE;
const newNode=process.env.REWA_TEST_NEW_NODE;
it.skipIf(!oldNode || !newNode)("compares trusted modules from files and exits nonzero for a code delta",async()=>{
  const dir=mkdtempSync(join(tmpdir(),"upgrade-cli-"));
  try {
    const paths=["old.mjs","new.mjs","inputs.json"].map(x=>join(dir,x));
    ["console.log('[1]')","console.log('[2]')","[1]"].forEach((s,i)=>writeFileSync(paths[i],s));
    const args=["upgrade","--old-node",oldNode!,"--new-node",newNode!,"--original",paths[0],"--inputs",paths[2],"--candidate"];
    const r=await cli([...args,paths[1]]);
    expect(r.status,r.err).toBe(1);
    expect(JSON.parse(r.out).code).toHaveLength(1);
    expect((await cli([...args,paths[0]])).status).toBe(0);
  } finally { rmSync(dir,{recursive:true}); }
});
