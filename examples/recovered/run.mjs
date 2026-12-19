// Windows fixture only. Never compile arbitrary analysis text.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { join, delimiter } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { handoff } from "../../dist/rewa/handoff.js";
import { sha256Hex } from "../../dist/rewa/canonical.js";

const root = fileURLToPath(new URL("../../",import.meta.url));
const load = file => readFileSync(new URL(file,import.meta.url),"utf8");
const csc = join(process.env.SystemRoot || "C:\\Windows","Microsoft.NET","Framework64","v4.0.30319","csc.exe");
const args = process.argv.slice(2);
const extra = args.filter(x=>x!=="--bench");
if (extra.length>1 || extra.some(x=>! /^(-1|0|[1-9]\d{0,9})$/.test(x) || +x>2e9)) {
  console.error("Use node examples/recovered/run.mjs [units from -1 to 2000000000] [--bench]");
  process.exit(2);
}
if (!existsSync(csc)) {
  console.error("This fixture needs Windows x64 with the .NET Framework C# compiler.");
  process.exit(3);
}
const env = {GOPROXY:"off",GOSUMDB:"off",GOENV:"off",GOWORK:"off",GOTOOLCHAIN:"local",
  CGO_ENABLED:"0",GOMAXPROCS:"1",GOTELEMETRY:"off"};
for(const key of ["SystemRoot","TEMP","TMP","USERPROFILE","LOCALAPPDATA","PATH"]) env[key]=process.env[key];
if (spawnSync("go",["version"],{env,windowsHide:true,timeout:5000}).status!==0)
  env.PATH=join(homedir(),".local","go","bin")+delimiter+env.PATH;
mkdirSync(join(root,"runs"),{recursive:true});
const cwd=mkdtempSync(join(root,"runs","charge-"));
const save=(file,body)=>writeFileSync(join(cwd,file),body,{flag:"wx"});
function run(cmd,argv,input="") {
  const r=spawnSync(cmd,argv,{cwd,env,input,windowsHide:true,timeout:90000,encoding:"utf8"});
  if(r.error || r.status!==0) throw Error(r.error?.message || r.stderr || r.stdout);
  return r.stdout.trim();
}
const source=load("Recovered.cs"), reference=load("Reference.cs");
const port=handoff(source);
const values=[-1,0,1,999,1000,1001,1249,1250,1251,1499,1500,1501,1999999999,2000000000,...extra.map(Number)];
let seed=1219;
while(values.length<4096) {
  seed=(Math.imul(1664525,seed)+1013904223)>>>0;
  values.push(seed%2000000001);
}
const input=values.join("\n")+"\n";
save("inputs.txt",input);
function buildCs(name,body,type) {
  save(name+".cs",body);
  save(name+"Main.cs",load("Runner.cs").replaceAll("Rule.Charge",type+".Charge"));
  run(csc,["/nologo","/optimize+","/platform:x64","/out:"+name+".exe",name+".cs",name+"Main.cs"]);
}
function buildGo(name,body) {
  save(name+".go",body);
  run("go",["build","-o",name+".exe",name+".go","runner.go"]);
}
buildCs("original",reference,"Reference");
buildCs("recovered",source,"Recovered");
buildCs("wrongRecovery",source.replace("* 35","* 36"),"Recovered");
save("runner.go",load("runner.go"));
buildGo("port",port.go);
buildGo("wrongPort",port.go.replace(" + 249"," + 0"));
const execute=(name,argv=[])=>run(join(cwd,name+".exe"),argv,input).split(/\r?\n/);
const expected=execute("original");
if(expected.length!==values.length || expected.some(x=>! /^-?\d+$/.test(x))) throw Error("Incomplete reference");
const report={schema:"rewa.charge/1",scope:"synthetic C# tier rule",cases:values.length,
  distinct:new Set(values).size,go:run("go",["version"]),reference:sha256Hex(Buffer.from(reference)),
  inputs:sha256Hex(Buffer.from(input)),port,checks:{},timings:[]};
for (const name of ["recovered","wrongRecovery","port","wrongPort"]){
  const rows=execute(name);
  if(rows.length!==expected.length) throw Error("Incomplete "+name);
  const failures=rows.flatMap((v,i)=>v===expected[i]?[]:[{units:values[i],want:expected[i],got:v}]);
  report.checks[name]={differences:failures.length,first:failures[0]};
}
if(extra.length)report.extra={units:values[14],original:expected[14]};
const ok=Object.entries(report.checks).every(([k,v])=>(v.differences>0)===k.startsWith("wrong"));
if(ok && args.includes("--bench")){
  const rounds=2048;
  const checksum=expected.reduce((s,v)=>s+BigInt(v),0n);
  for(let i=0;i<9;i++){
    const row={};
    const order=["original","recovered","port"];
    for(const name of order.slice(i%3).concat(order.slice(0,i%3))){
      const [warm,total,ns]=execute(name,[String(rounds)]);
      if(BigInt(warm)!==checksum*100n || BigInt(total)!==checksum*BigInt(rounds) || !(Number(ns)>0))
        throw Error("Timing checksum or clock mismatch");
      row[name]=Number(ns)/1e6;
    }
    report.timings.push(row);
  }
  report.callsPerSample=values.length*rounds;
  report.medianMs=Object.fromEntries(["original","recovered","port"].map(k=>[k,report.timings.map(x=>x[k]).sort((a,b)=>a-b)[4]]));
}
report.decision=ok?"fixture checks passed":"failed";
save("report.json",JSON.stringify(report,null,2));
console.log("REWA · Rewrite Anything | C# reconstruction → Go");
console.log(report.decision,report.cases,"rows",report.checks,report.extra??"");
if(report.medianMs)console.log("Median compute time in ms",report.medianMs);
console.log(join(cwd,"report.json"));
process.exitCode=ok?0:1;
