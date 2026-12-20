import { canonicalDigest, sha256Hex } from "./canonical.js";

// Deliberately small grammar. Only decimal constants cross into generated code.
const rule = /^public static class Recovered \{ public static long Charge\(long units\) \{ if \(units < 0\) return -1; if \(units <= (\d+)\) return 0; return \(\(units - (\d+) \+ (\d+)\) \/ (\d+)\) \* (\d+); \} \}$/;
const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);

type Evidence = Record<string, unknown> & { evidence_id: string };
function readEvidence(evidence: unknown): Evidence {
  if (!object(evidence) || evidence.isError) throw Error("Expected a successful REA result.");
  let record = "structuredContent" in evidence ? evidence.structuredContent : evidence;
  if ("content" in evidence && !("evidence_id" in evidence)) {
    const first = Array.isArray(evidence.content) ? evidence.content[0] : undefined;
    if (!object(first) || first.type !== "text" || typeof first.text !== "string") {
      throw Error("Expected Evidence in the first text block.");
    }
    const parsed: unknown = JSON.parse(first.text);
    if ("structuredContent" in evidence && canonicalDigest(record) !== canonicalDigest(parsed)) {
      throw Error("REA structured and text content disagree.");
    }
    record = parsed;
  }
  if (!object(record) || typeof record.evidence_id !== "string" ||
      !/^ev_[a-zA-Z0-9_-]{1,128}$/.test(record.evidence_id) || !object(record.normalized_result) ||
      ("analysis_profile" in record && record.analysis_profile !== null && !object(record.analysis_profile))) {
    throw Error("Expected one Evidence record with evidence_id and normalized_result.");
  }
  return record as Evidence;
}

export type ChargeObservation = {
  units: number;
  original?: string;
  reconstruction?: string;
  target?: string;
};

type Stage = Exclude<keyof ChargeObservation, "units">;
const stages = ["original", "reconstruction", "target"] as const;

function compare(probes: number[], rows: ChargeObservation[]) {
  if (!Array.isArray(rows) || rows.length > 4096) throw Error("Expected up to 4096 Charge observations.");
  const seen = new Set<number>();
  for (const row of rows) {
    if (!row || !Number.isInteger(row.units) || row.units < -1 || row.units > 2e9) {
      throw Error("Observation units are outside the Charge domain.");
    }
    if (seen.has(row.units)) throw Error("Duplicate observation units.");
    seen.add(row.units);
    for (const stage of stages) {
      const result = row[stage];
      if (result !== undefined && (typeof result !== "string" || !/^(?:0|-?[1-9]\d{0,18})$/.test(result) ||
          BigInt(result) < -(2n ** 63n) || BigInt(result) >= 2n ** 63n)) {
        throw Error("Expected Charge observations as canonical signed int64 strings.");
      }
    }
  }
  const comparePair = (left: Stage, right: Stage) => {
    const differences: { units: number; expected: string; actual: string }[] = [];
    let checked = 0;
    for (const row of rows) {
      const expected = row[left], actual = row[right];
      if (expected === undefined || actual === undefined) continue;
      checked++;
      if (expected !== actual) differences.push({ units: row.units, expected, actual });
    }
    return { checked, differences };
  };
  return {
    requiredProbesMissing: probes.filter(units => !seen.has(units)),
    incompleteRows: rows.filter(row => stages.some(stage => row[stage] === undefined)).map(row => row.units),
    reconstruction: comparePair("original", "reconstruction"),
    translation: comparePair("reconstruction", "target"),
    endToEnd: comparePair("original", "target"),
    observationsSha256: canonicalDigest(rows),
  };
}

/** Observations are caller-supplied measurements. REA analysis is provenance only. */
export function handoff(source: string, evidence?: unknown, observations?: ChargeObservation[]) {
  const match = source.length <= 4096 && rule.exec(source.trim().replace(/[ \t\r\n]+/g, " "));
  if (!match || !match.slice(1).every(x => /^(0|[1-9][0-9]{0,8})$/.test(x))) {
    throw Error("Unsupported reconstruction. Use the exact Charge(long units) template and decimal constants.");
  }
  const [free, start, add, block, cents] = match.slice(1).map(Number);
  if (free !== start || block < 1 || add !== block - 1) throw Error("Inconsistent tier or rounding constants.");
  const record = evidence === undefined ? undefined : readEvidence(evidence);
  const go = [
    "package main", "", "func Charge(units int64) int64 {",
    "\tif units < 0 {", "\t\treturn -1", "\t}",
    "\tif units <= " + free + " {", "\t\treturn 0", "\t}",
    "\treturn ((units - " + free + " + " + add + ") / " + block + ") * " + cents, "}", "",
  ].join("\n");
  const probes = [...new Set([-1, 0, free, free + 1, free + block, free + block + 1, 2e9])];
  const comparisons = observations === undefined ? undefined : compare(probes, observations);
  const decision = !comparisons || comparisons.requiredProbesMissing.length || comparisons.incompleteRows.length
    ? "unverified"
    : comparisons.reconstruction.differences.length || comparisons.translation.differences.length || comparisons.endToEnd.differences.length
      ? "different" : "matched";
  return {
    decision, evidenceId: record?.evidence_id, evidenceDigest: record ? canonicalDigest(record) : undefined,
    sourceKind: "reconstruction", reconstructionSha256: sha256Hex(Buffer.from(source)),
    go, goSha256: sha256Hex(Buffer.from(go)), domain: "signed integer units from -1 to 2000000000",
    probes, comparisons,
    next: decision === "unverified"
      ? "Collect original, reconstruction and target results for the missing probes."
      : "The decision covers only the caller-supplied observations.",
  };
}
