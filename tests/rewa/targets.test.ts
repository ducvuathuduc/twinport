import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, it } from "vitest";
import { review } from "../../src/rewa/review.js";

const runsDir = mkdtempSync(join(tmpdir(), "REWA targets "));
afterAll(() => rmSync(runsDir, { recursive: true, force: true, maxRetries: 3 }));
const challenge = join(runsDir, "challenge.json");
const value = "\uFEFF\u0000\u2028🙂 Việt\n<&'\"";
writeFileSync(challenge, JSON.stringify({ sequences: [[value, value].map(value => ({op:"escape", value}))] }));

for (const target of ["rust", "python"] as const) {
  const rust = target === "rust";
  const cmd = rust ? "rustc" : process.platform === "win32" ? "python" : "python3";
  const src = rust ? "port.rs" : "port.py";
  const options = { suite: "escape" as const, target, runsDir, challenge, sessions: 0, randomCalls: 12 };
  const good = "review/escape/" + target + "/good", bad = "review/escape/" + target + "/bad";
  it(target + " rejects unsupported suites and unexpected files", () => {
    expect(review({...options, suite:"date", candidate:"review/date/good"})).toMatchObject({exitCode:2});
    expect(review({...options, candidate:"review/escape/good"})).toMatchObject({exitCode:2});
  });
  it.skipIf(spawnSync(cmd, ["--version"]).status !== 0)(target + " verifies the actual candidate and emits a standalone reproduction", () => {
    const r = review({...options, candidate:bad});
    expect(r, JSON.stringify(r.failure)).toMatchObject({target, exitCode:1, failures:0, reviewerSequences:1, regressionCheck:"fails on this candidate"});
    expect(review({...options, candidate:bad, verify:r.receipt})).toMatchObject({verified:true,exitCode:1});
    expect(review({...options, candidate:good, verify:r.receipt})).toMatchObject({exitCode:4});
    const ok = review({...options, candidate:good});
    expect(ok).toMatchObject({target, exitCode:0});
    expect(review({...options, candidate:good, verify:ok.receipt})).toMatchObject({exitCode:0, verified:true});
    const test = r.regression!;
    expect(readFileSync(test,"utf8")).toContain("REWA mismatch");
    for (const candidate of [bad, good]) {
      const cwd = mkdtempSync(join(runsDir, "native "));
      copyFileSync(join(candidate, src), join(cwd, src));
      const file = rust ? "regression.rs" : "regression.py";
      copyFileSync(test, join(cwd, file));
      const exe = join(cwd, process.platform === "win32" ? "check.exe" : "check");
      if (rust) expect(spawnSync(cmd, ["--edition=2021",file,"-o",exe], {cwd}).status).toBe(0);
      const result = spawnSync(rust ? exe : cmd, rust ? [] : ["-I","-B","-S",file], {cwd,encoding:"utf8"});
      if (candidate === bad) expect(result.stderr).toContain("REWA mismatch");
      expect(result.status === 0).toBe(candidate === good);
    }
  }, 120000);
}
