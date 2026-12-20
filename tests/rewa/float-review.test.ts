import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, it } from "vitest";
import { review } from "../../src/rewa/review.js";

const runsDir = mkdtempSync(join(tmpdir(), "rewa-float-"));
afterAll(() => rmSync(runsDir, {recursive: true, force: true}));
const suite = "float" as const;
const rust = spawnSync("rustc", ["--version"]).status === 0;
const cargo = spawnSync("cargo", ["--version"]).status === 0;

it.skipIf(!rust)("preserves negative zero and NaN and verifies the receipt", () => {
  const candidate = "review/float/rust/good";
  const opts = {suite, candidate, runsDir, target:"rust" as const};
  const pass = review({...opts, input:"-0"});
  expect(pass, JSON.stringify(pass.failure)).toMatchObject({decision:"passed", coverage:{scheduleMode:"short"},
    extra:{expected:["-0","",""], actual:["-0","",""]}});
  expect(review({...opts, input:"-0", verify:pass.receipt})).toMatchObject({decision:"passed", verified:true});
  expect(review({...opts, input:"nan", sessions:0, randomCalls:0})).toMatchObject({
    decision:"passed", extra:{expected:["nan","",""], actual:["nan","",""]},
  });
}, 60000);

it.skipIf(!rust)("emits a native Rust reproducer for collapsed signed zero and counts all divergences", () => {
  const result = review({suite, target:"rust", candidate:"review/float/rust/bad", runsDir, sessions:0, randomCalls:0});
  expect(result, JSON.stringify(result.failure)).toMatchObject({decision:"failed", failures:3,
    witness:{value:"-0", expected:["-0","",""], actual:["0","",""]}, regressionCheck:"fails on this candidate"});
}, 60000);

it.skipIf(!cargo)("runs positive and negative Cargo controls", () => {
  const a = review({suite, target:"cargo", candidate:"review/float/cargo/good", runsDir, input:"-1e999"});
  expect(a, JSON.stringify(a.failure)).toMatchObject({decision:"passed", coverage:{scheduleMode:"short"},
    extra:{actual:["-inf","",""]}});
  const bad = review({suite, target:"cargo", candidate:"review/float/cargo/bad", runsDir, sessions:0, randomCalls:0});
  expect(bad, JSON.stringify(bad.failure)).toMatchObject({decision:"failed", failures:3,
    witness:{value:"-0"}, regressionCheck:"fails on this candidate"});
}, 60000);

it("validates float challenge rows and keeps integer signed-zero rejection", () => {
  const path = join(runsDir, "mixed.json");
  writeFileSync(path, JSON.stringify([{op:"calculate",value:"0:1"}]));
  const candidate = "review/float/rust/good";
  expect(review({suite, target:"rust", candidate, runsDir, challenge:path})).toMatchObject({decision:"usage", failure:{kind:"invalid-input"}});
  expect(review({suite:"integer", target:"rust", candidate, runsDir, input:"-0:1"})).toMatchObject({decision:"usage", failure:{kind:"invalid-input"}});
  expect(review({suite, target:"python", candidate, runsDir})).toMatchObject({decision:"usage", failure:{kind:"unsupported-candidate"}});
});
