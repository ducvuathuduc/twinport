// Run after npm ci and checkout of the exact upstream revision used by rewa:demo.
import { buildSync } from "esbuild";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const cwd = "vendor/date-fns";
const commit = "a9739fb3e5384a810e90d7376446f6d84ecc5029";
const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
assert.equal(git("rev-parse","HEAD"),commit);
assert.equal(git("status","--porcelain","--untracked-files=all","--","pkgs/core/src","pkgs/core/LICENSE.md"),"");
const dir = "review/date";
mkdirSync(dir,{recursive:true});
buildSync({
  stdin: { contents: 'export { format } from "./format/index.ts"; export { isValid } from "./isValid/index.ts";', resolveDir: cwd + "/pkgs/core/src" },
  outfile: dir + "/oracle.cjs", platform:"node", format:"cjs", bundle:true, charset:"utf8",
});
writeFileSync(dir + "/LICENSE.md",git("show","HEAD:pkgs/core/LICENSE.md").replaceAll("\r\n","\n")+"\n");
const source = createRequire(import.meta.url)("../../review/date/oracle.cjs");
const cases = [];
for (const name of ["range","year-0001"]) {
  const lines = readFileSync("examples/date-fns-isvalid/"+name+".trace","utf8").trim().split(/\r?\n/).map(x=>JSON.parse(x));
  assert.equal(lines.shift().commit,commit);
  assert.equal(lines.length, name==="range" ? 118 : 27);
  for(const {args:[arg],obs} of lines){
    const value = arg.t==="datetime" ? arg.v.ms : arg.t==="null" ? "null" : arg.v;
    const input = arg.t==="datetime" ? new Date(+value) : arg.t==="null" ? null :
      value==="inf" ? Infinity : value==="-inf" ? -Infinity : Number(value);
    assert.equal(source.isValid(input),obs.value.v);
    cases.push({op:arg.t,value,group:name});
  }
}
for(const value of ["invalid","0","-62135596800000","951782400000","8640000000000000","-8640000000000000","8640000000000001","-8640000000000001"]){
  cases.push({op:"format",value,group:"FORMAT-THROW-001"});
}
const contract = {schema:"rewa.review/2",id:"date",source:"https://github.com/date-fns/date-fns/blob/"+commit+"/pkgs/core/src/format/index.ts#L368-L371",
 caller:"format(date, yyyy-MM-dd) -> toDate -> isValid (UTC)",cases};
writeFileSync(dir+"/contract.json",JSON.stringify(contract,null,2)+"\n");
