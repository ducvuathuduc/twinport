import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Call, PATTERNS, ddmin, distinct, planSequences } from "../../src/rewa/sequence.js";

const vals = (n: number): Call[] => Array.from({ length: n }, (_, i) => ({ op: "escape", value: "v" + i }));
const opts = { seed: 7, budget: 12000, sessions: 160, randomCalls: 64 };

/** Does `s` contain the pattern (letters map to distinct values, A = anchor) as a contiguous window? */
function hasWindow(s: Call[], pattern: string, anchor: string): boolean {
  outer: for (let i = 0; i + pattern.length <= s.length; i++) {
    const bind = new Map<string, string>();
    for (let j = 0; j < pattern.length; j++) {
      const v = s[i + j].value;
      const p = pattern[j];
      if (p === "A" && v !== anchor) continue outer;
      if (bind.has(p) ? bind.get(p) !== v : [...bind.values()].includes(v) || (p !== "A" && v === anchor)) continue outer;
      bind.set(p, v);
    }
    return true;
  }
  return false;
}

describe("planSequences", () => {
  it("is deterministic for a seed and changes partner order with another seed", () => {
    const a = planSequences(vals(40), 0, [], opts);
    expect(planSequences(vals(40), 0, [], opts)).toEqual(a);
    expect(planSequences(vals(40), 0, [], { ...opts, seed: 8 }).anchors).not.toEqual(a.anchors);
  });

  it("embeds every listed pattern around each anchor, starting with A,A,A,A", () => {
    const plan = planSequences(vals(9), 0, [], opts);
    expect(plan.anchors).toHaveLength(9);
    for (const s of plan.anchors) {
      const a = s[0].value;
      expect(s.slice(0, 4).every(c => c.value === a)).toBe(true);
      for (const p of PATTERNS) expect(hasWindow(s, p, a), p + " around " + a).toBe(true);
    }
    expect(plan.coverage).toMatchObject({ values: 9, orderedPairs: 72, pairsCovered: 72, shortSessions: 72, shortPairsSkipped: 0 });
  });

  it("pairs every anchor with priority values first and keeps required sequences intact", () => {
    const required = [[{ op: "escape", value: "x" }, { op: "escape", value: "x" }]];
    const plan = planSequences(vals(100), 2, required, { ...opts, budget: 100 * 40 });
    for (const [i, s] of plan.anchors.entries()) {
      if (i < 2) continue;
      expect(s[4].value).toBe("v0");
      expect(s[12].value).toBe("v1");
    }
    expect(plan.required).toEqual(required);
    expect(plan.coverage.anchorValuesSkipped).toBe(0);
    expect(plan.coverage.pairsCovered).toBeLessThan(plan.coverage.orderedPairs);
  });

  it("stays within the call and session budgets and reports what it skipped", () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: 60 }), fc.integer({ min: 0, max: 5000 }), fc.integer({ min: 0, max: 80 }), (n, budget, sessions) => {
      const plan = planSequences(vals(n), 0, [], { seed: 1, budget, sessions, randomCalls: 10 });
      expect(plan.anchors.length + plan.short.length).toBeLessThanOrEqual(sessions);
      const calls = plan.anchors.reduce((t, s) => t + s.length, 0);
      expect(calls).toBeLessThanOrEqual(Math.max(budget, plan.anchors.length * 4));
      expect(plan.coverage.anchorValuesSkipped).toBe(n - plan.anchors.length);
      expect(plan.coverage.shortSessions + plan.coverage.shortPairsSkipped).toBe(n * (n - 1));
    }));
  });

  it("deduplicates values in priority order", () => {
    expect(distinct([{ op: "a", value: "1" }, { op: "b", value: "1" }, { op: "a", value: "1" }])).toEqual([{ op: "a", value: "1" }, { op: "b", value: "1" }]);
  });
});

describe("ddmin", () => {
  it("finds a 1-minimal subset for a monotone failure", () => {
    fc.assert(fc.property(fc.array(fc.integer({ min: 0, max: 30 }), { minLength: 1, maxLength: 80 }), fc.integer({ min: 0, max: 30 }), fc.integer({ min: 0, max: 30 }), (xs, a, b) => {
      const items = [...xs, a, b];
      const fails = (s: number[]) => s.includes(a) && s.includes(b);
      const r = ddmin(items, fails, 10000);
      expect(r.stop).toBe("1-minimal");
      expect(fails(r.items)).toBe(true);
      for (let i = 0; i < r.items.length; i++) expect(fails(r.items.filter((_, j) => j !== i))).toBe(false);
    }));
  });

  it("returns the empty prefix when the final call fails alone", () => {
    expect(ddmin([1, 2, 3], () => true, 10)).toEqual({ items: [], runs: 1, stop: "1-minimal" });
  });

  it("keeps a count-dependent failure at its length", () => {
    const r = ddmin(Array.from({ length: 200 }, (_, i) => i), s => s.length >= 36, 5000);
    expect(r.items).toHaveLength(36);
  });

  it("stops at the run budget and says so", () => {
    const r = ddmin(Array.from({ length: 200 }, (_, i) => i), s => s.length >= 36, 3);
    expect(r).toMatchObject({ stop: "budget", runs: 3 });
  });
});
