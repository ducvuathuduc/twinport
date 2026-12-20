import { expect, it } from "vitest";
import { upgradeNode } from "../../src/rewa/upgrade.js";

const copy = `import { readFileSync } from "node:fs";
const input = JSON.parse(readFileSync(0, "utf8"));
console.log(JSON.stringify(input));`;

it("rejects the same runtime in both arms", () => {
  expect(() => upgradeNode({
    oldNode: process.execPath, newNode: process.execPath, original: copy, candidate: copy, inputs: [1],
  })).toThrow(/distinct Node versions/);
});

const oldNode = process.env.REWA_TEST_OLD_NODE;
const newNode = process.env.REWA_TEST_NEW_NODE;

it.skipIf(!oldNode || !newNode)("attributes observed Float16 changes to the runtime and detects an extra candidate change", () => {
  const original = copy.replace("JSON.stringify(input)", "JSON.stringify(input.map(x => typeof Float16Array === 'function' ? new Float16Array([x])[0] : x))");
  const candidate = original.replace("new Float16Array([x])[0]", "new Float16Array([x])[0] + 1");
  const options = { oldNode: oldNode!, newNode: newNode!, original, candidate, inputs: [1.0001, 2] };
  const first = upgradeNode(options);
  expect(first.decision).toBe("different");
  expect(first.runtime).toHaveLength(1);
  expect(first.code).toHaveLength(2);
  expect(first.endToEnd).toHaveLength(2);
  expect(first.stages.originalOld.values).toEqual([1.0001, 2]);
  expect(first.stages.originalNew.values).toEqual([1, 2]);
  expect(first.stages.candidateNew.values).toEqual([2, 3]);

  const sameCode = upgradeNode({ ...options, candidate: original });
  expect(sameCode.code).toEqual([]);
  const approval = {
    version: 1 as const, reviewer: "Fixture reviewer", date: "2026-12-20",
    scope: sameCode.scope, pair: "runtime" as const, predicate: { kind: "equals" as const, ...sameCode.runtime[0] },
  };
  expect(upgradeNode({ ...options, candidate: original, approvals: [approval] }).decision).toBe("approved-deltas");
  expect(upgradeNode({ ...options, approvals: [approval] }).decision).toBe("different");
  expect(upgradeNode({ ...options, candidate: original, inputs: [1.0001, 3], approvals: [approval] }).decision).toBe("different");
  expect(() => upgradeNode({ ...options, approvals: [{...approval, date: "2026-02-30"}] })).toThrow(/approval/i);
  expect(upgradeNode({ ...options, candidate: "console.log('[]')" }).decision).toBe("unverified");
});
