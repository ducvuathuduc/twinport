import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { loadContract } from "../../src/rewa/contract.js";
import { projectPin, uncovered, type Pin, projectDecision, reviewProject } from "../../src/rewa/project.js";
import { sha256Hex } from "../../src/rewa/canonical.js";

const path = "examples/date-fns-isvalid/rewa.contract.json";
const { contract, digest } = loadContract(path);
const pin: Pin = { contract: path, digest, candidate: "ports/good", entries: [contract.obligations[0].entry] };
const doc = (contracts: Pin[]) => Buffer.from(JSON.stringify({ schema: "rewa.project/1", contracts }));

describe("owner's project boundary", () => {
  it("writes a discoverable report outside the workspace without running unpinned contracts", async () => {
    const temp = mkdtempSync(join(tmpdir(), "review with spaces "));
    try {
      const root = process.cwd();
      const manifest = join(temp, "project.json");
      const bytes = doc([{ ...pin, contract: "absent.json" }, { ...pin, digest: "a".repeat(64) }]);
      writeFileSync(manifest, bytes);
      const result = await reviewProject({ root, runsDir: temp, runId: "test", manifest,
        sha256: sha256Hex(bytes), registry: () => { throw new Error("unexpected registry"); }, cliArgv: ["rewa"] });
      expect(result.contracts.map(c => c.decision)).toEqual(["incomplete", "invalid"]);
      expect(result.exitCode).toBe(4);
      expect(JSON.parse(readFileSync(resolve(root, result.report), "utf8"))).toEqual(result);
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  });
  it.each(["date-fns-isvalid/project", "second/project-correct", "second/project-regression"])(
    "keeps the checked-in %s manifest aligned with its owner contract", (file) => {
      const bytes = readFileSync("examples/" + file + ".json");
      const [row] = projectPin(bytes, sha256Hex(bytes));
      const loaded = loadContract(row.contract);
      expect(loaded.digest).toBe(row.digest);
      expect(uncovered(row, loaded.contract)).toEqual([]);
      expect(row.entries).toHaveLength(2);
    });
  it("rejects a changed manifest and duplicate contracts", () => {
    const bytes = doc([pin]);
    expect(() => projectPin(doc([]), sha256Hex(bytes))).toThrow(/digest/);
    const twice = doc([pin, pin]);
    expect(() => projectPin(twice, sha256Hex(twice))).toThrow(/duplicate/i);
    expect(projectPin(bytes, sha256Hex(bytes))).toEqual([pin]);
  });
  it("requires all declared public entrypoints to be mandatory", () => {
    const optional = structuredClone(contract);
    optional.obligations.forEach(o => o.criticality = "optional");
    expect(uncovered(pin, optional)).toEqual(pin.entries);
    expect(uncovered(pin, contract)).toEqual([]);
    expect(uncovered({ ...pin, entries: ["src/other.ts#other"] }, contract)).toHaveLength(1);
  });
  it("cannot pass empty or skipped work and keeps a confirmed failure", () => {
    expect(projectDecision([])).toBe("incomplete");
    expect(projectDecision(["passed","incomplete"])).toBe("incomplete");
    expect(projectDecision(["incomplete","failed"])).toBe("failed");
    expect(projectDecision(["passed","invalid"])).toBe("invalid");
    expect(projectDecision(["passed","passed"])).toBe("passed");
  });
});
