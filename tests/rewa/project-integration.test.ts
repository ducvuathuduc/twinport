// End-to-end project verification on the es-toolkit sum/mean example from the
// 52a0e22 beta line, through the built CLI. sum is correct in both candidates;
// the regression's mean returns 0 for [] where es-toolkit returns NaN, so only
// the public caller exposes it. Also checks that review and project work side
// by side in one runs directory after the merge.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "..", "..");
const CLI = join(ROOT, "dist", "rewa-cli.js");
const cache = join(ROOT, "examples/second/.cache/es-toolkit/src/math/mean.ts");
const go = spawnSync("go", ["version"]).status === 0;
const ready = go && existsSync(CLI) && existsSync(cache);
const runs = mkdtempSync(join(tmpdir(), "rewa project it "));
afterAll(() => rmSync(runs, { recursive: true, force: true, maxRetries: 3 }));

function rewa(...args: string[]) {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: ROOT, encoding: "utf8" });
  return { status: r.status, out: r.stdout, err: r.stderr };
}
const pin = (file: string) => createHash("sha256").update(readFileSync(join(ROOT, file))).digest("hex");

describe.skipIf(!ready)("project verification across two public entrypoints", () => {
  it("fails the caller mean on [] while its helper sum passes", () => {
    const m = "examples/second/project-regression.json";
    const r = rewa("project", "--manifest", m, "--sha256", pin(m), "--runs-dir", runs, "--json");
    expect(r.status).toBe(1);
    const report = JSON.parse(r.out);
    expect(report.decision).toBe("failed");
    const row = report.contracts[0];
    expect(row.decision).toBe("failed");
    expect(row.witness).toMatchObject({ input: [{ t: "list", v: [] }], expected: { value: { t: "float", v: "nan" } }, actual: { value: { t: "float", v: "0" } } });
    expect(row.replay).toBeInstanceOf(Array);
  }, 300000);

  it("passes the correct port only after an independent rerun", () => {
    const m = "examples/second/project-correct.json";
    const r = rewa("project", "--manifest", m, "--sha256", pin(m), "--runs-dir", runs, "--json");
    expect(r.status).toBe(0);
    const report = JSON.parse(r.out);
    expect(report.contracts.every((c: { decision: string; verified: boolean }) => c.decision === "passed" && c.verified)).toBe(true);
  }, 300000);

  it("refuses a manifest whose bytes differ from the owner's pin before running anything", () => {
    const m = "examples/second/project-correct.json";
    const copy = join(runs, "edited.json");
    copyFileSync(join(ROOT, m), copy);
    writeFileSync(copy, readFileSync(copy, "utf8") + " ");
    const r = rewa("project", "--manifest", copy, "--sha256", pin(m), "--runs-dir", runs, "--json");
    expect(r.status).toBe(2);
    expect(r.err).toContain("digest");
  }, 60000);

  it("keeps review and project usable side by side", () => {
    const review = rewa("review", "--suite", "escape", "--example", "bad", "--runs-dir", runs, "--json");
    expect(review.status).toBe(1);
    expect(JSON.parse(review.out)).toMatchObject({ decision: "failed", failure: { kind: "behavioral-mismatch" } });
    const help = rewa("project", "--help");
    expect(help.status).toBe(0);
    const handoff = rewa("handoff", "--source", "examples/recovered/Recovered.cs");
    expect(handoff.status).toBe(0);
    expect(JSON.parse(handoff.out)).toMatchObject({ decision: "unverified" });
  }, 180000);
});
