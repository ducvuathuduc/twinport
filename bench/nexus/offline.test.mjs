import test from "node:test";
import assert from "node:assert/strict";
import { tasks, plan, score, summarize, prompt } from "./offline.mjs";
test("balanced deterministic schedule without audit feedback", () => {
  assert.equal(tasks.length,24);
  assert.equal(new Set(plan.map(p=>p.id)).size,72);
  for(const t of tasks) {
    assert.equal(plan.filter(p=>p.task===t).length,3);
    assert.ok(!t.audit.some(v=>t.dev.includes(v)));
    assert.ok(!prompt(t).includes(JSON.stringify(t.audit)));
  }
  assert.equal(summarize([]).arms.A.total,24);
  assert.equal(summarize([]).pairs.AB.ties,24);
});
test("real Rust and Go controls and negative cases", () => {
  const rust=tasks.find(t=>t.fn==="normalizeLocale" && t.lang==="ts");
  const go=tasks.find(t=>t.fn==="upperCaseFirst" && t.target==="go");
  assert.equal(score(rust,'pub fn port(value:&str)->String { value.to_lowercase().replacen("_","-",1) }',["EN_US"]).status,"passed");
  assert.equal(score(go,'package main; func Port(s string) string {return s}',["ABC"]).status,"passed");
  assert.equal(score(go,'package main; func Port(s string) string {return s}',["abc"]).status,"failed");
  assert.equal(score(go,'package main',["abc"]).status,"build-failure");
});

import { evaluate, replay } from "./offline.mjs";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

test("selection freezes before audit and missing rounds remain failures", () => {
  const cell=plan.find(p=>p.arm==="C");
  const check=(_,code,inputs)=>({status:(inputs.includes(cell.task.audit[0])?code==="last":code==="first")?"passed":"failed",misses:1});
  const row=evaluate(cell,["first","middle","last"].map(code=>({code})),check);
  assert.equal(row.selected,0);
  assert.equal(row.status,"failed");
  assert.equal(row.regressions,1);
  assert.equal(evaluate(cell,[{code:"first"}],check).status,"missing");
});
test("empty input records all missing rows and never overwrites", () => {
  const dir=mkdtempSync(join(tmpdir(),"offline-"));
  try {
    const ledger=join(dir,"test.jsonl");
    assert.equal(replay({},ledger).arms.C.wins,0);
    assert.equal(readFileSync(ledger,"utf8").trim().split("\n").length,72);
    assert.throws(()=>replay({},ledger),/EEXIST/);
  } finally { rmSync(dir,{recursive:true}); }
});
