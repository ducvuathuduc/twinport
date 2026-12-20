import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, it } from "vitest";
import { review } from "../../src/rewa/review.js";

const runsDir = mkdtempSync(join(tmpdir(), "REWA Unicode "));
afterAll(() => rmSync(runsDir, { recursive: true, force: true, maxRetries: 3 }));

const challenge = "review/escape/unicode.json";
const { cases, sequences } = JSON.parse(readFileSync(challenge, "utf8")) as {
  cases: { value: string }[];
  sequences: { value: string }[][];
};
const expected = [
  "Việt &lt;&amp;&#39;",
  "Vie\u0323\u0302t &lt;&amp;&#39;",
  "🇻🇳&amp;🇨🇦",
  "👩\u200d💻&lt;&#39;👋🏽",
  "✈\ufe0f&gt;&quot;",
  "\ufeff\u0000&amp;\u2028&lt;\u2029&gt;\r\n𝄞é中",
  "&amp;amp; `/ / \ufffd",
];
const input = cases.map(call => call.value).join("|");
const options = { suite: "escape" as const, runsDir, sessions: 0, randomCalls: 0 };
const targets = [
  ["go", "go", "review/escape/good"],
  ["rust", "rustc", "review/escape/rust/good"],
  ["python", process.platform === "win32" ? "python" : "python3", "review/escape/python/good"],
  ["cargo", "cargo", "review/escape/cargo/good"],
] as const;

it("matches the exact code points and entities expected from Lodash", () => {
  const oracle = createRequire(import.meta.url)("../../review/escape/oracle.cjs") as (s: string) => string;
  expect(cases.map(call => oracle(call.value))).toEqual(expected);
  expect(cases[0].value).toBe(cases[1].value.normalize("NFC"));
  expect(expected[0]).not.toBe(expected[1]);
});

for (const [target, tool, candidate] of targets) {
  it.skipIf(spawnSync(tool, [target === "go" ? "version" : "--version"]).status !== 0)(
    target + " keeps Unicode intact in both individual calls and repeated sessions",
    () => {
      const result = review({ ...options, target, candidate, challenge, input });
      expect(result, JSON.stringify(result.failure)).toMatchObject({
        target,
        decision: "passed",
        failures: 0,
        sequenceFailures: 0,
        stable: true,
        reviewerCases: cases.length,
        reviewerSequences: sequences.length,
        coverage: { requiredSequences: sequences.length, freshProcesses: sequences.length },
        extra: { input, actual: [expected.join("|"), "", ""] },
      });
    },
    120_000,
  );
}

it.skipIf(spawnSync("rustc", ["--version"]).status !== 0)(
  "catches a broken UTF-16 round trip in the Vietnamese and emoji sequence probe",
  () => {
    const candidate = mkdtempSync(join(runsDir, "rust-lost-surrogates-"));
    const good = readFileSync("review/escape/rust/good/port.rs", "utf8");
    writeFileSync(join(candidate, "port.rs"), good.replace(
      "pub fn escape(",
      "fn escape_inner(",
    ) + `
pub fn escape(value: &str) -> String {
    if value.starts_with("Hải Phòng") {
        let bad: Vec<u16> = value.encode_utf16().filter(|unit| !matches!(*unit, 0xDC00..=0xDFFF)).collect();
        return escape_inner(&String::from_utf16_lossy(&bad));
    }
    escape_inner(value)
}
`);
    const got = review({...options, target:"rust", candidate, sessions:1});
    expect(got, JSON.stringify(got.failure)).toMatchObject({
      decision:"failed", failures:0, regressionCheck:"fails on this candidate",
    });
    expect(got.sequenceFailures).toBeGreaterThan(0);
  }, 60000,
);

it.skipIf(spawnSync("cargo", ["--version"]).status !== 0)(
  "catches dropped variation selectors through both the default schedule and an explicit challenge",
  () => {
    const cargo = { ...options, target: "cargo" as const, candidate: "review/escape/cargo/bad" };
    const baseline = review(cargo);
    expect(baseline, JSON.stringify(baseline.failure)).toMatchObject({ decision: "passed" });
    const standard = review({ ...cargo, sessions: 12, budget: 12000 });
    expect(standard).toMatchObject({decision:"failed", failures:0, failure:{kind:"behavioral-mismatch"}});
    expect(standard.sequenceFailures).toBeGreaterThan(0);
    const result = review({ ...cargo, challenge });
    expect(result, JSON.stringify(result.failure)).toMatchObject({
      decision: "failed",
      failure: { kind: "behavioral-mismatch" },
      failures: 1,
      witness: {
        value: "✈\ufe0f>\"",
        expected: ["✈\ufe0f&gt;&quot;", "", ""],
        actual: ["✈&gt;&quot;", "", ""],
      },
      regressionCheck: "fails on this candidate",
    });
    expect(result.sequenceFailures).toBeGreaterThan(0);
    expect(result.regression).toBeTypeOf("string");

    for (const candidate of [cargo.candidate, "review/escape/cargo/good"]) {
      const cwd = mkdtempSync(join(runsDir, "native-"));
      cpSync(candidate, cwd, { recursive: true });
      const file = "rewa_regression.rs";
      copyFileSync(result.regression!, join(cwd, file));
      const exe = join(cwd, process.platform === "win32" ? "check.exe" : "check");
      const targetDir = join(cwd, "target");
      const build = spawnSync("cargo", ["build", "--frozen", "--lib", "--target-dir", targetDir], { cwd, encoding: "utf8" });
      expect(build.status, build.stderr).toBe(0);
      const library = join(targetDir, "debug", "libescape_port.rlib");
      const compile = spawnSync("rustc", ["--edition=2021", "--extern", "port=" + library, file, "-o", exe], { cwd, encoding: "utf8" });
      expect(compile.status, compile.stderr).toBe(0);
      const test = spawnSync(exe, [], { cwd, encoding: "utf8" });
      if (candidate === cargo.candidate) {
        expect(test.status).not.toBe(0);
        expect(test.stderr).toContain("REWA mismatch");
      } else {
        expect(test.status, test.stderr).toBe(0);
      }
    }
  },
  120_000,
);
