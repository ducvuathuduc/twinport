import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, it, vi } from "vitest";
import * as cargo from "../../src/rewa/cargo.js";
import { review } from "../../src/rewa/review.js";

const runsDir = mkdtempSync(join(tmpdir(), "rewa integer "));
const base = { suite:"integer" as const, runsDir, sessions:2, randomCalls:4, input:"9007199254740993:0" };
afterAll(() => rmSync(runsDir, {recursive:true, force:true, maxRetries:3}));

it("enforces signed i64 pairs without coercion for both input forms", () => {
  const candidate = "review/integer/rust/good";
  for (const input of ["1", "01:0", "-0:0", "+1:3", "2.0:3", "2e2:0", "3:0:1", "9223372036854775808:0", "0:-9223372036854775809"]) {
    expect(review({...base, target:"rust", candidate, input})).toMatchObject({exitCode:2, failure:{kind:"invalid-input"}});
  }
  const challenge = join(runsDir, "invalid.json");
  writeFileSync(challenge, JSON.stringify({sequences:[[{op:"calculate", value:"1:1e3"}]]}));
  expect(review({...base,target:"rust",candidate,challenge})).toMatchObject({exitCode:2,failure:{kind:"invalid-input"}});
  expect(review({...base,target:"go",candidate})).toMatchObject({exitCode:2});
});

for (const target of ["cargo","rust","python"] as const) {
  const tool = target === "cargo" ? "cargo" : target === "rust" ? "rustc" : process.platform === "win32" ? "python" : "python3";
  it.skipIf(spawnSync(tool, ["--version"]).status !== 0)(target + " catches precision loss and verifies exact integer results", () => {
    const candidate = "review/integer/" + target;
    const bad = review({...base,target,candidate:candidate + "/bad"});
    expect(bad, JSON.stringify(bad.failure)).toMatchObject({exitCode:1, regressionCheck:"fails on this candidate",failure:{kind:"behavioral-mismatch"}});
    const cfg = {...base,target,candidate:candidate + "/good"};
    const ok = review(cfg);
    expect(ok, JSON.stringify(ok.failure)).toMatchObject({exitCode:0, checked:21, extra:{actual:["9007199254740993","",""]}});
    expect(review({...cfg,verify:ok.receipt})).toMatchObject({exitCode:0,verified:true});
  },120000);
}

it.skipIf(spawnSync("cargo", ["-V"]).status !== 0)("catches truncation at signed 32-bit boundaries with default probes", () => {
  const candidate = join(runsDir, "truncates-to-i32");
  cpSync("review/integer/cargo/good", candidate, {recursive: true});
  writeFileSync(join(candidate, "src", "lib.rs"), `
pub fn calculate(value: &str) -> String {
    let (lhs, rhs) = value.split_once(':').unwrap();
    let a: i128 = lhs.parse().unwrap();
    let b: i128 = rhs.parse().unwrap();
    if a.abs() == 2147483648 && b == 0 { return (a as i32).wrapping_abs().to_string(); }
    (a * b + a).to_string()
}
`);
  const r = review({suite:"integer", target:"cargo", candidate, runsDir, sessions: 2, randomCalls: 0});
  expect(r, JSON.stringify(r.failure)).toMatchObject({decision:"failed", failures:1, regressionCheck:"fails on this candidate"});
  expect(r.witness).toMatchObject({ value: "2147483648:0", expected: ["2147483648", "", ""], actual: ["-2147483648", "", ""] });
}, 60000);

it.skipIf(spawnSync("cargo", ["-V"]).status !== 0)("binds nested source and lockfile bytes without building in the candidate", () => {
  const candidate = join(runsDir,"library");
  cpSync("review/integer/cargo/good",candidate,{recursive:true});
  const before = readdirSync(candidate,{recursive:true});
  const settings = {...base,target:"cargo" as const,candidate,runsDir:join(runsDir,"runs")};
  const r = review(settings);
  expect(r, JSON.stringify(r.failure)).toMatchObject({exitCode:0});
  expect(readdirSync(candidate,{recursive:true})).toEqual(before);
  for (const file of ["Cargo.lock", ...before.map(String).filter(f => f.endsWith(".rs") && !f.endsWith("lib.rs"))]) {
    const other = mkdtempSync(join(runsDir,"modified "));
    cpSync(candidate,other,{recursive:true});
    writeFileSync(join(other,file),"\n",{flag:"a"});
    expect(review({...settings,candidate:other,verify:r.receipt})).toMatchObject({exitCode:4});
  }
},120000);

it.skipIf(spawnSync("cargo", ["-V"]).status !== 0)("preserves the observed mismatch if only the reproducer fails to build", () => {
  const original = cargo.buildCargo;
  const stub = vi.spyOn(cargo, "buildCargo").mockImplementationOnce((...args) => ({
    ...original(...args),
    compileRegression() { throw new cargo.CargoError("build-failure", "reproducer build failed"); },
  }));
  try {
    const result = review({...base,target:"cargo",candidate:"review/integer/cargo/bad"});
    expect(result).toMatchObject({decision:"failed",exitCode:1,failure:{kind:"behavioral-mismatch"},
      regressionCheck:"did not build, not emitted",receipt:expect.any(String)});
    expect(result.witness).toBeDefined();
    expect(result.regression).toBeUndefined();
  } finally { stub.mockRestore(); }
},120000);
