// Call schedules and counterexample reduction for stateful review.
//
// Everything here is deterministic for a given seed and input list, so a
// receipt can bind the exact schedule. Nothing here runs a process.

export interface Call { op: string; value: string }

/** Ordered windows embedded in every anchor session. A is the anchor value. */
export const PATTERNS = ["A", "AA", "AAA", "AAAA", "ABA", "AAB", "AABA", "ABBA", "ABCA", "ABCABC"] as const;

export interface PlanOptions {
  /** Seed for partner order and the random tail. */
  seed: number;
  /** Upper bound on calls across anchor sessions. */
  budget: number;
  /** Upper bound on fresh processes for anchor and short sessions together. */
  sessions: number;
  /** Calls in the seeded random tail of the warm stream. */
  randomCalls: number;
}

export type ScheduleMode = "full" | "short";

export function scheduleOptions(options: PlanOptions, mode: ScheduleMode): PlanOptions {
  if (mode === "full") return options;
  return { ...options, budget: Math.min(options.budget, 384),
    sessions: Math.min(options.sessions, 16), randomCalls: Math.min(options.randomCalls, 64) };
}

export interface Plan {
  /** One fresh process each. Starts with A,A,A,A, then pair and triple blocks. */
  anchors: Call[][];
  /** One fresh process each: A,A,B. Fills the session budget after the anchors. */
  short: Call[][];
  /** Reviewer-required sequences. One fresh process each, never truncated. */
  required: Call[][];
  /** Seeded random calls appended to the warm stream. */
  random: Call[];
  coverage: {
    values: number;
    anchorSessions: number;
    anchorValuesSkipped: number;
    orderedPairs: number;
    pairsCovered: number;
    shortSessions: number;
    shortPairsSkipped: number;
    triples: number;
  };
}

/** mulberry32. Small, fast and reproducible across Node versions. */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: readonly T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const key = (c: Call) => c.op + "\u0000" + c.value;

/** Keeps the first occurrence of each op and value, in priority order. */
export function distinct(calls: readonly Call[]): Call[] {
  const seen = new Set<string>();
  const out: Call[] = [];
  for (const c of calls) {
    const k = key(c);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ op: c.op, value: c.value });
  }
  return out;
}

/**
 * Builds the schedule. `values` is in priority order: reviewer rows first, then
 * the literal input, then the pinned table. `priority` is how many leading values
 * every anchor must pair with before seeded partners.
 */
export function planSequences(values: readonly Call[], priority: number, required: readonly Call[][], o: PlanOptions): Plan {
  const rand = prng(o.seed);
  const vals = distinct(values);
  const n = vals.length;
  const anchorCount = Math.min(n, o.sessions, Math.floor(o.budget / 4));
  const perSession = anchorCount === 0 ? 0 : Math.floor(o.budget / anchorCount);
  // Prefix 4 calls, two triple blocks of 6, the rest in pair blocks of 8.
  const triples = n >= 3 && perSession >= 4 + 8 + 12 ? 2 : 0;
  const partnerSlots = Math.max(0, Math.floor((perSession - 4 - triples * 6) / 8));
  const anchors: Call[][] = [];
  const pairs = new Set<string>();
  for (let ai = 0; ai < anchorCount; ai++) {
    const a = vals[ai];
    const others = vals.map((_, i) => i).filter(i => i !== ai);
    const first = others.filter(i => i < priority);
    const rest = shuffle(others.filter(i => i >= priority), rand);
    const partners = [...first, ...rest].slice(0, partnerSlots);
    const s: Call[] = [a, a, a, a];
    for (const bi of partners) {
      const b = vals[bi];
      s.push(b, a, a, b, a, b, b, a);
      pairs.add(ai + ":" + bi);
    }
    for (let t = 0; t < triples; t++) {
      const [bi, ci] = shuffle(others, rand);
      s.push(vals[bi], vals[ci], a, vals[bi], vals[ci], a);
    }
    anchors.push(s);
  }
  const short: Call[][] = [];
  let shortTotal = 0;
  const room = Math.max(0, o.sessions - anchorCount);
  const shortPairs: [number, number][] = [];
  for (let ai = 0; ai < n; ai++) for (let bi = 0; bi < n; bi++) if (ai !== bi) shortPairs.push([ai, bi]);
  // Pairs that touch a priority value come first, the rest in seeded order.
  const ordered = [
    ...shortPairs.filter(([a, b]) => a < priority || b < priority),
    ...shuffle(shortPairs.filter(([a, b]) => a >= priority && b >= priority), rand),
  ];
  for (const [ai, bi] of ordered) {
    shortTotal++;
    if (short.length < room) short.push([vals[ai], vals[ai], vals[bi]]);
  }
  const random: Call[] = [];
  for (let i = 0; i < o.randomCalls && n; i++) random.push(vals[Math.floor(rand() * n)]);
  return {
    anchors, short, required: required.map(s => s.map(c => ({ op: c.op, value: c.value }))), random,
    coverage: {
      values: n,
      anchorSessions: anchors.length,
      anchorValuesSkipped: n - anchors.length,
      orderedPairs: n * (n - 1),
      pairsCovered: pairs.size,
      shortSessions: short.length,
      shortPairsSkipped: shortTotal - short.length,
      triples: anchors.length * triples,
    },
  };
}

export interface Reduction<T> { items: T[]; runs: number; stop: "1-minimal" | "budget" }

/**
 * Zeller's ddmin over a prefix. `fails(subset)` must be true for the input.
 * The result is 1-minimal only when the stop reason says so. It is a local
 * minimum, never a claim about the shortest possible counterexample.
 */
export function ddmin<T>(items: readonly T[], fails: (subset: T[]) => boolean, maxRuns: number): Reduction<T> {
  let current = [...items];
  let runs = 0;
  const test = (subset: T[]): boolean | undefined => {
    if (runs >= maxRuns) return undefined;
    runs++;
    return fails(subset);
  };
  if (current.length === 0) return { items: current, runs, stop: "1-minimal" };
  const empty = test([]);
  if (empty === undefined) return { items: current, runs, stop: "budget" };
  if (empty) return { items: [], runs, stop: "1-minimal" };
  let n = 2;
  while (current.length >= 2) {
    const size = Math.ceil(current.length / n);
    const chunks: T[][] = [];
    for (let i = 0; i < current.length; i += size) chunks.push(current.slice(i, i + size));
    let reduced = false;
    for (const chunk of chunks) {
      const r = test(chunk);
      if (r === undefined) return { items: current, runs, stop: "budget" };
      if (r) { current = chunk; n = 2; reduced = true; break; }
    }
    if (!reduced) {
      for (let i = 0; i < chunks.length; i++) {
        const complement = chunks.flatMap((c, j) => (j === i ? [] : c));
        const r = test(complement);
        if (r === undefined) return { items: current, runs, stop: "budget" };
        if (r) { current = complement; n = Math.max(n - 1, 2); reduced = true; break; }
      }
    }
    if (!reduced) {
      if (n >= current.length) break;
      n = Math.min(n * 2, current.length);
    }
  }
  // A single remaining item is 1-minimal: the empty prefix was tested first.
  return { items: current, runs, stop: "1-minimal" };
}
