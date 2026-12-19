#!/usr/bin/env node
// Rebuilds the committed REWA example evidence and store from the stored ports:
//   node scripts/demo/rewa-build-example.mjs
// 1. `rewa check` on each Port of examples/date-fns-isvalid/ports.json into
//    examples/date-fns-isvalid/evidence/<variant>/ (check.json, receipt.json,
//    groups.json, reports/). The raw engine sandbox (engine/) is removed: its
//    audit log holds machine paths.
// 2. `rewa graph build` into rewa.rl and rewa.flat.json.
// Needs: npm run build, Go on PATH (or GO_BIN), vendor/date-fns at the pinned commit.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

const ex = "examples/date-fns-isvalid";
const cli = ["dist/rewa-cli.js"];
const { ports } = JSON.parse(readFileSync(join(ex, "ports.json"), "utf8"));

function run(args, expect) {
  console.log(`$ node ${[...cli, ...args].join(" ")}`);
  const r = spawnSync(process.execPath, [...cli, ...args], { stdio: ["ignore", "inherit", "inherit"] });
  console.log(`exit ${r.status} (expected ${expect.join(" or ")})`);
  if (!expect.includes(r.status)) process.exit(1);
}

const expected = { legacy: [1], corrected: [1], "fixed-year1": [3] };
for (const p of ports) {
  const dir = join(ex, "evidence", p.variant);
  if (existsSync(dir)) rmSync(dir, { recursive: true });
  run(["check", "--contract", `${ex}/rewa.contract.json`, "--candidate", p.dir, "--runs-dir", `${ex}/evidence`, "--run-id", p.variant, "--quiet"], expected[p.variant] ?? [0, 1, 3]);
  rmSync(join(dir, "engine"), { recursive: true, force: true });
}
run(["graph", "build", "--contract", `${ex}/rewa.contract.json`, "--ports", `${ex}/ports.json`, "--seeded", `${ex}/seeded-controls.json`, "--out", `${ex}/rewa.rl`, "--flat", `${ex}/rewa.flat.json`], [0]);
