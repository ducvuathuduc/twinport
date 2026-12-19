#!/usr/bin/env node
// Summarizes a clean-clone timing run (task 6.4) into docs/evidence/rewa/.
//   node scripts/studies/rewa-timing.mjs <clean-clone root> <out-basename>
// Reads <root>/clean-clone.log (PHASE lines) and every runs/demo-*/manifest.json
// in <root>/rewa. Writes <out-basename>.json and copies the log (secret-scanned
// by `npm run secret-scan` like every tracked file), with home paths removed.

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const [root, base] = process.argv.slice(2);
if (!root || !base) throw new Error("usage: node scripts/studies/rewa-timing.mjs <clean-clone root> <out-basename>");
const scrub = (s) => s.split(homedir()).join("~").split(homedir().replace(/\\/g, "/")).join("~");
const log = readFileSync(join(root, "clean-clone.log"), "utf8");
const phases = [...log.matchAll(/^PHASE (\S+) exit=(\d+) ms=(\d+)/gm)].map((m) => ({ phase: m[1], exit: Number(m[2]), ms: Number(m[3]) }));
const head = /^HEAD ([0-9a-f]{40})/m.exec(log)?.[1];
const runsDir = join(root, "rewa", "runs");
const demos = readdirSync(runsDir).filter((d) => d.startsWith("demo-")).sort().map((d) => JSON.parse(readFileSync(join(runsDir, d, "manifest.json"), "utf8")));
const stat = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))];
  return { n: s.length, min: s[0], median: q(0.5), max: s[s.length - 1], values: xs };
};
const warm = demos.slice(1);
const stepMs = (m, n) => m.steps[n - 1].ms;
const bytes = (m, n) => Buffer.byteLength(readFileSync(join(root, "rewa", m.steps[n - 1].stdout)), "utf8");
const summary = {
  schema: "rewa.timing/1",
  commit: head,
  machine: demos[0]?.machine,
  cache: "npm cache warm (same Windows user had run npm ci before); date-fns cloned from GitHub in the cold run only; Go build cache warm",
  clone: log.split(/\r?\n/).find((line) => line.startsWith("CLONE_SOURCE "))?.slice("CLONE_SOURCE ".length) ?? "clone source not recorded",
  phases,
  demoRuns: demos.map((m) => ({ run: m.run, exits: m.steps.map((s) => s.exit).join(" "), totalStepMs: m.steps.reduce((a, s) => a + s.ms, 0) })),
  warm: {
    walkthroughMs: stat(phases.filter((p) => p.phase.startsWith("demo-warm")).map((p) => p.ms)),
    graphNextMs: stat(warm.map((m) => stepMs(m, 1))),
    failureToFirstWitnessMs: stat(warm.map((m) => stepMs(m, 3))),
    witnessReplayMs: stat(warm.map((m) => stepMs(m, 4))),
    verifyMs: stat(warm.map((m) => stepMs(m, 8))),
  },
  bytesReturned: demos[0] ? { graphNext: bytes(demos[0], 1), checkCorrected: bytes(demos[0], 3), verifyInvalid: bytes(demos[0], 8) } : null,
  note: "failureToFirstWitnessMs is step 3 (rewa check on the corrected port: two traces replayed, first Witness printed). Step times are wall clock of one CLI process each.",
};
writeFileSync(`${base}.json`, `${scrub(JSON.stringify(summary, null, 2))}\n`);
writeFileSync(`${base}.log`, scrub(log));
console.log(JSON.stringify(summary.warm, null, 1));
