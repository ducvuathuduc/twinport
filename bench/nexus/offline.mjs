// Trusted offline snapshots only. Like paired/probe, this executes real programs.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { oracle, probe } from "../paired/probe.mjs";
import { more } from "../paired/inputs.mjs";
import { ddmin, planSequences } from "../../dist/rewa/sequence.js";

const seed = 20261220;
const sha = x => createHash("sha256").update(x).digest("hex");
const read = f => JSON.parse(readFileSync(join(import.meta.dirname,"../paired",f+".json"),"utf8"));
const audit = read("audit-inputs");
const a = read("sources-a"), b = read("sources-b");
const group = (rows,lang,target) => rows.map(t => ({
  ...t, lang, target, id:[lang,target,t.fn].join("-"), audit:audit[t.fn], dev:more(t),
}));
export const tasks = [...group([...a,...b],"js","rust"), ...group(a,"js","go"), ...group(b,"ts","rust")];
export const plan = tasks.flatMap(task => ["A","B","C"].map(arm => ({
  task, arm, id:task.id+"-"+arm,
}))).sort((x,y) => sha(seed+x.id).localeCompare(sha(seed+y.id)));

export function prompt(t) {
  const wrapper = t.lang === "ts" ? "\nfunction entry(value: string): string { return String("+t.fn+"(value)); }" : "";
  return [
    "Translate "+t.lang+" to "+t.target+". Output only standalone standard-library source, no I/O or main.",
    t.target==="rust" ? "pub fn port(value: &str) -> String" : "package main with func Port(value string) string",
    "Return String("+t.fn+"(value)). Preserve Unicode behavior.",
    t.source+wrapper, JSON.stringify(t.examples.map(x=>[x,oracle(t,x)])),
  ].join("\n");
}

const driver = `package main
import ("encoding/json"; "os")
func main() {
  var inputs []string
  if json.NewDecoder(os.Stdin).Decode(&inputs)!=nil {os.Exit(2)}
  for i,v:=range inputs {inputs[i]=Port(v)}
  if json.NewEncoder(os.Stdout).Encode(inputs)!=nil {os.Exit(3)}
}`;

export function score(t,code,inputs,rewa=false) {
  if(typeof code!=="string" || Buffer.byteLength(code)>32768) return {status:"refused"};
  if(t.target==="rust") return probe(t,code,inputs,{rewa,seed});
  const cwd = mkdtempSync(join(tmpdir(),"rewa-go-"));
  try {
    const env = Object.fromEntries(["PATH","SystemRoot","WINDIR","LOCALAPPDATA","GOCACHE","GOROOT"].flatMap(k=>
      process.env[k] ? [[k,process.env[k]]] : []));
    Object.assign(env,{GOENV:"off",GOPROXY:"off",GOTOOLCHAIN:"local",CGO_ENABLED:"0",GOWORK:"off",
      TMP:cwd,TEMP:cwd,HOME:cwd,USERPROFILE:cwd});
    const opts = {cwd,env,encoding:"utf8",windowsHide:true,maxBuffer:1048576};
    const exe = join(cwd,"candidate.exe");
    writeFileSync(join(cwd,"driver.go"),driver);
    writeFileSync(join(cwd,"port.go"),code);
    const build = spawnSync("go",["build","-o",exe,"driver.go","port.go"],{...opts,timeout:30000});
    if(build.error) return {status:"incomplete",detail:build.error.code};
    if(build.status!==0) return {status:"build-failure",detail:build.stderr.slice(0,500)};
    const run = batch => {
      const r = spawnSync(exe,[],{...opts,env:{SystemRoot:env.SystemRoot},input:JSON.stringify(batch),timeout:2500});
      if(r.error || r.status!==0 || r.stderr) throw Error(r.error?.code ?? "crash or stderr");
      const out = JSON.parse(r.stdout);
      if(!Array.isArray(out)||out.length!==batch.length||out.some(x=>typeof x!=="string")) throw Error("protocol");
      return out;
    };
    const expected = new Map(inputs.map(x=>[x,oracle(t,x)]));
    const batches = [inputs];
    if(rewa) {
      const table = inputs.map(value=>({op:"port",value}));
      const p = planSequences(table,table.length,[],{seed,budget:Math.max(256,table.length*24),sessions:Math.max(12,table.length),randomCalls:128});
      batches.push(...[...p.anchors,...p.short,[...p.anchors.flat(),...p.random]].map(b=>b.map(c=>c.value)));
    }
    let misses=0, first, prefix;
    for(const batch of batches) {
      const rows = run(batch);
      for(const [i,input] of batch.entries()) if(rows[i]!==expected.get(input)) {
        misses++;
        if(!first) {
          first={input,expected:expected.get(input),actual:rows[i]};
          prefix=batch.slice(0,i);
        }
      }
    }
    if(!first) return {status:"passed",misses};
    if(!rewa) return {status:"failed",misses,first};
    const same = xs=>run([...xs,first.input]).at(-1)===first.actual;
    return {status:"failed",misses,first,witness:same(prefix)?[...ddmin(prefix,same,12).items,first.input]:undefined};
  } catch(e) { return {status:"incomplete",detail:e.message.slice(0,150)}; }
  finally { rmSync(cwd,{recursive:true,force:true,maxRetries:3}); }
}

function interval(n,total) {
  const z=1.959964, p=n/total, d=1+z*z/total;
  const center=(p+z*z/(2*total))/d;
  const half=z*Math.sqrt((p*(1-p)+z*z/(4*total))/total)/d;
  return [Math.max(0,center-half),Math.min(1,center+half)];
}

export function summarize(rows) {
  const passed = new Set(rows.filter(r=>r.status==="passed").map(r=>r.id));
  const arms={}, pairs={};
  for(const arm of "ABC") {
    const wins=tasks.filter(t=>passed.has(t.id+"-"+arm)).length;
    arms[arm]={wins,total:tasks.length,wilson95:interval(wins,tasks.length)};
  }
  for(const pair of ["AB","AC","BC"]) {
    const counts={wins:0,ties:0,losses:0};
    for(const t of tasks) {
      const [x,y]=[...pair].map(a=>passed.has(t.id+"-"+a));
      counts[x===y?"ties":x?"wins":"losses"]++;
    }
    pairs[pair]=counts;
  }
  return {arms,pairs};
}

// Each cell is three snapshots with code and optional provenance metadata.
// Scoring never requests a completion or shares audit observations with a model.
export function evaluate({task:t,arm,id}, snapshots, check=score) {
  const attempts=[];
  let best, regressions=0, firstVerifiedMs=null;
  const rank = r => r.status==="passed" ? 0 : r.status==="failed" ? 1+r.misses : Infinity;
  for(let i=0;i<3;i++) {
    const s=snapshots?.[i];
    const code=s?.code;
    const dev=typeof code==="string" ? check(t,code,arm==="A"?t.examples:t.dev,arm!=="A")
      : {status:"missing",detail:s?.error??null};
    if(attempts.at(-1)?.dev.status==="passed" && dev.status!=="passed") regressions++;
    const entry={round:i,digest:typeof code==="string"?sha(code):null,dev,
      requested:s?.requested??null,returned:s?.returned??null,tokens:s?.tokens??null,cost:s?.cost??null,
      elapsedMs:s?.elapsedMs??null,witnessLength:dev.witness?.length??null};
    attempts.push(entry);
    if(!best || arm!=="C" || rank(dev)<rank(best.dev)) best=entry;
  }
  // Freeze selection before consulting any audit outputs.
  for(const entry of attempts) {
    entry.audit=entry.digest ? check(t,snapshots[entry.round].code,[...t.examples,...t.audit],false) : {status:"missing"};
    if(entry.audit.status==="passed" && firstVerifiedMs===null) firstVerifiedMs=entry.elapsedMs;
  }
  const status=attempts.some(e=>!e.digest)?"missing":best.audit.status;
  return {id,arm,status,selected:best.round,attempts,regressions,firstVerifiedMs};
}

export function replay(input,ledger) {
  writeFileSync(ledger,"",{flag:"wx"});
  const rows=[];
  for(const cell of plan) {
    let row;
    try { row=evaluate(cell,input[cell.id]); }
    catch(e) { row={id:cell.id,arm:cell.arm,status:"error",detail:e.message}; }
    appendFileSync(ledger,JSON.stringify(row)+"\n");
    rows.push(row);
  }
  return summarize(rows);
}
if(process.argv[1] && resolve(process.argv[1])===import.meta.filename) {
  if(process.argv.length===3 && process.argv[2]==="plan") {
    console.log(JSON.stringify(plan.map(({id,task})=>({id,prompt:prompt(task)}))));
  } else if(process.argv.length===5 && process.argv[2]==="replay") {
    console.log(JSON.stringify(replay(JSON.parse(readFileSync(process.argv[3],"utf8")),process.argv[4]),null,2));
  } else throw Error("Use plan or replay <trusted-snapshots.json> <new-ledger.jsonl>");
}
