import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { afterAll, describe, expect, it } from "vitest";
import { review } from "../../src/rewa/review.js";

const root = mkdtempSync(join(tmpdir(),"review suite "));
afterAll(() => rmSync(root,{force:true,recursive:true,maxRetries:3}));
const candidate = join(root,"my port");
cpSync("review/date/good",candidate,{recursive:true});
const cfg = {suite:"date" as const, candidate, runsDir:join(root,"runs")};
const go = spawnSync("go",["version"]).status === 0;

describe.skipIf(!go)("caller conformance", () => {
  it("distinguishes message, class and missing throw, with a valid control", () => {
    const file = join(candidate,"format.go");
    const original = readFileSync(file,"utf8");
    for (const change of ['"RangeError", "Invalid date"','"TypeError", "Invalid time value"','"", ""']) {
      writeFileSync(file,original.replace('"RangeError", "Invalid time value"',change));
      expect(review(cfg)).toMatchObject({decision:"failed",failures:3,checked:153,witness:{value:"invalid"}});
    }
    writeFileSync(file,original);
  });
  it("seals extra inputs, dependencies and observations and replays independently", () => {
    const port = join(root,"sealed");
    cpSync("review/date/good",port,{recursive:true});
    const opts = {...cfg,candidate:port,challenge:"review/more.json"};
    const r = review(opts);
    expect(r).toMatchObject({decision:"passed",checked:157});
    const verify = r.receipt!;
    expect(review({...opts,verify})).toMatchObject({verified:true,exitCode:0});
    expect(review({...cfg,candidate:port,verify}).exitCode).toBe(4);
    const forged = join(root,"edited.json");
    const receipt = JSON.parse(readFileSync(verify,"utf8"));
    writeFileSync(forged,JSON.stringify({...receipt,observations:"0".repeat(64)}));
    expect(review({...opts,verify:forged}).exitCode).toBe(4);
    const dep = join(port,"isvalid.go");
    writeFileSync(dep,readFileSync(dep,"utf8")+" ");
    expect(review({...opts,verify}).exitCode).toBe(4);
  });
  it("reports invalid UTF-8 from a Go result as a difference, never as a replacement character", () => {
    const path = join(root,"bytes");
    cpSync("review/escape/good",path,{recursive:true});
    const file = join(path,"escape.go");
    writeFileSync(file,readFileSync(file,"utf8").replace("return htmlEscapes", 'if value == "�" { return string([]byte{255}) }\n return htmlEscapes'));
    expect(review({...cfg,suite:"escape",candidate:path,input:"�"})).toMatchObject({exitCode:1,decision:"failed",witness:{value:"�",actual:["0xff","rewa:invalid-utf8","0x 0x"]}});
  });
  it("catches a one-character escape difference and accepts a changed input after repair", () => {
    const escape = {...cfg,suite:"escape" as const,input:"Người 'thử' & 👋"};
    expect(review({...escape,candidate:"review/escape/bad"})).toMatchObject({exitCode:1,witness:{value:"'"}});
    expect(review({...escape,candidate:"review/escape/good"})).toMatchObject({exitCode:0,checked:10});
  });
});

it("rejects missing, empty and unsupported reviewer inputs as usage errors", () => {
  const challenge = join(root,"inputs.json");
  for(const data of [undefined,[],[{op:"string",value:"\ud800"}],[{op:"float",value:"true"}],[{op:"datetime",value:"1e21"}]]) {
    if(data) writeFileSync(challenge,JSON.stringify(data));
    expect(review({...cfg,challenge})).toMatchObject({exitCode:2,decision:"usage",failure:{kind:"invalid-input"}});
  }
});
