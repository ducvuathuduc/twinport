// Replay only the frozen submissions. This entry point has no model calls.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dev, more } from "./inputs.mjs";
import { probe } from "./probe.mjs";

const read = file => readFileSync(new URL(file, import.meta.url), "utf8");
const hash = text => createHash("sha256").update(text).digest("hex");
const { attempts, ports, primary, followup, sourceDigest } = JSON.parse(read("results.json"));
const tasks = ["a", "b"].flatMap((name, i) => {
  const text = read("sources-" + name + ".json");
  assert.equal(hash(text), sourceDigest[i], "Upstream tasks changed");
  return JSON.parse(text);
}).sort((a,b) => a.source.length - b.source.length);
assert.equal(tasks.length, 12);
assert.equal(new Set(tasks.map(t => t.repo)).size, tasks.length);
assert.equal(Object.keys(attempts).length, tasks.length * 5);
const audit = process.argv.includes("--audit") ? JSON.parse(read("audit-inputs.json")) : null;
const totals = {draft:0, A:0, B:0, A2:0, B2:0, selectedA:0, selectedB:0};
const control = process.argv.includes("--control");
const cache = new Map();
const outcome = r => ({status:r.status, calls:r.calls, misses:r.misses, first:r.first});
for (const [i, task] of tasks.entries()) {
  const [p, f] = [primary[i], followup[i]];
  assert.equal(p.repo, task.repo);
  assert.equal(f.repo, task.repo);
  const inputs = audit ? audit[task.fn] : task.hidden;
  assert.equal(new Set(inputs).size, inputs.length);
  if (audit) {
    assert.equal(inputs.length, 20);
    assert.ok(!inputs.some(x => task.examples.includes(x) || task.hidden.includes(x)));
  }
  const summary = {repo:task.repo};
  if (control) {
    for (const [label,values,digest,feedback] of [
      ["first",dev(task),p.draft,p.B.feedback],
      ["followup",more(task),p.B.sha256,f.B.feedback],
    ]) {
      assert.ok(!values.some(x => task.hidden.includes(x) || audit?.[task.fn].includes(x)));
      const code = ports[digest];
      assert.equal(hash(code),digest);
      const flat = probe(task, code, values);
      assert.ok(!["incomplete","refused"].includes(flat.status));
      summary[label] = {flat:flat.status, scheduled:feedback.status,
        sameFirst:JSON.stringify(flat.first)===JSON.stringify(feedback.first),
        plainCalls:flat.calls,scheduledCalls:feedback.calls};
    }
    console.log(JSON.stringify(summary));
    continue;
  }
  for (const arm of ["draft","A","B","A2","B2"]) {
    const meta = attempts[i+"-"+arm];
    assert.ok(meta.capped && meta.exit === 0 && meta.stop === "stop" && meta.model === "step-5");
    const code = ports[meta.codeHash];
    assert.equal(hash(code), meta.codeHash);
    const key = task.repo + "/" + meta.codeHash;
    if (!cache.has(key)) {
      const result = probe(task, code, [...task.examples, ...inputs]);
      if (result.status === "incomplete") throw Error(result.detail);
      cache.set(key, result);
    }
    const actual = cache.get(key);
    if (!audit) {
      const expected = arm === "draft" ? p.draftHidden :
        arm.endsWith("2") ? f[arm[0]].raw : p[arm].heldOut;
      // Compare hidden cases alone to the logged run, independent of the examples.
      const hiddenKey = "hidden/" + key;
      if (!cache.has(hiddenKey)) cache.set(hiddenKey, probe(task, code, inputs));
      assert.deepEqual(outcome(cache.get(hiddenKey)), outcome(expected), key);
    }
    summary[arm] = actual.status;
    totals[arm] += Number(actual.status === "passed");
  }
  for (const arm of ["A","B"]) {
    const selected = f[arm].keep ? arm : arm+"2";
    assert.equal(f[arm].sha256, attempts[i+"-"+selected].codeHash);
    summary["selected"+arm] = summary[selected];
    totals["selected"+arm] += Number(summary[selected] === "passed");
  }
  console.log(JSON.stringify(summary));
}
if (!control) console.log(JSON.stringify({tasks:tasks.length, audit:!!audit, totals}));
