import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, it } from "vitest";
import { review } from "../../src/rewa/review.js";

const root = mkdtempSync(join(tmpdir(), "rewa sequence "));
afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));

it("exposes a repeated call that passes the original table, then rejects stale evidence", () => {
  const candidate = join(root, "port");
  cpSync("review/escape/good", candidate, { recursive: true });
  const cfg = { suite: "escape" as const, candidate, runsDir: root };
  const file = join(candidate, "escape.go");
  const good = readFileSync(file, "utf8");
  writeFileSync(file, good.replace("func Escape", "var last string\nfunc Escape")
    .replace("return htmlEscapes", "if last == value { return value }; last = value; return htmlEscapes"));
  const r = review(cfg);
  expect(readFileSync(r.regression!, "utf8")).toContain("func TestREWASequence");
  expect(r).toMatchObject({ decision: "failed", exitCode: 1, checked: 9, failures: 0,
    regressionCheck: "fails on this candidate", sequence: { isolatedMatches: true, confirmed: true, calls: [
      { value: "<b>A&B</b>" }, { value: "<b>A&B</b>" },
    ], actual: ["<b>A&B</b>", "", ""], expected: ["&lt;b&gt;A&amp;B&lt;/b&gt;", "", ""] } });
  expect(review({ ...cfg, verify: r.receipt })).toMatchObject({ decision: "failed", verified: true });
  writeFileSync(file, good);
  expect(review({ ...cfg, verify: r.receipt }).exitCode).toBe(4);
  expect(review(cfg)).toMatchObject({ decision: "passed", sequenceFailures: 0 });
});
