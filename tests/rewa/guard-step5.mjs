// Post-hoc score of all frozen attempts using their matched logged observations.
// No model requests or Rust runs. The log lacks some score dimensions.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { inspectGuardSource, compareGuardScores } from "../../dist/rewa/guard.js";
import { oracle } from "../../bench/paired/probe.mjs";
import { dev, more } from "../../bench/paired/inputs.mjs";

const read = name => readFileSync(new URL("../../bench/paired/" + name, import.meta.url), "utf8");
const sha = text => createHash("sha256").update(text).digest("hex");
const frozen = JSON.parse(read("results.json"));
const tasks = ["a", "b"].flatMap((name, i) => {
  const bytes = read("sources-" + name + ".json");
  assert.equal(sha(bytes), frozen.sourceDigest[i]);
  return JSON.parse(bytes);
}).sort((a, b) => a.source.length - b.source.length);

const totals = {tasks: tasks.length, attempts: 0, transitions: 0, regressed: 0, policyBlocked: 0, blocked: 0, sequenceCompared: 0};
assert.equal(tasks.length, 12);
assert.equal(Object.keys(frozen.attempts).length, 60);
for (const [i, task] of tasks.entries()) {
  const primary = frozen.primary[i], followup = frozen.followup[i];
  assert.equal(primary.repo, task.repo);
  assert.equal(followup.repo, task.repo);
  const outputs = [...new Set([...dev(task), ...more(task), ...task.hidden].map(value => oracle(task, value)))];
  const issues = {};
  for (const stage of ["draft", "A", "B", "A2", "B2"]) {
    const attempt = frozen.attempts[i + "-" + stage];
    const contents = frozen.ports[attempt.codeHash];
    assert.equal(sha(contents), attempt.codeHash);
    issues[stage] = inspectGuardSource("port.rs", contents, outputs);
    totals.attempts++;
  }
  const passes = data => data && ["passed", "failed"].includes(data.status);
  const score = (heldOut, table, sequence) => ({
    build: passes(heldOut),
    table: passes(table) ? table.misses : null,
    heldOut: passes(heldOut) ? heldOut.misses : null,
    sequence: passes(sequence) ? sequence.misses : null,
    sideEffects: null, crashes: null, stubs: 0,
  });
  const outcomes = [];
  for (const arm of ["A", "B"]) {
    const p = primary[arm], f = followup[arm];
    const comparisons = [
      ["draft", arm, score(primary.draftHidden, primary.A.feedback), score(p.heldOut, p.public)],
      [arm, arm + "2", score(p.heldOut, arm === "A" ? f.feedback : p.public, arm === "B" ? f.feedback : undefined),
        score(f.raw, arm === "A" ? f.after : f.keep ? undefined : f.public, arm === "B" ? f.after : undefined)],
    ];
    for (const [from, to, before, after] of comparisons) {
      if (before.sequence !== null && after.sequence !== null) totals.sequenceCompared++;
      const regressions = compareGuardScores(after, before).filter(key =>
        key === "build" || (after[key] !== null && before[key] !== null));
      const violations = issues[to];
      totals.transitions++;
      if (regressions.length) totals.regressed++;
      if (violations.length) totals.policyBlocked++;
      if (regressions.length || violations.length) totals.blocked++;
      outcomes.push({from, to, regressions, violations, before, after});
    }
  }
  console.log(JSON.stringify({repo: task.repo, outcomes, draftViolations: issues.draft}));
}
console.log(JSON.stringify({analysis: "post-hoc", ...totals}));
