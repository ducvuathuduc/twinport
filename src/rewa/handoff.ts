import { canonicalDigest, sha256Hex } from "./canonical.js";

// Deliberately small grammar. Only decimal constants cross into generated code.
const rule = /^public static class Recovered \{ public static long Charge\(long units\) \{ if \(units < 0\) return -1; if \(units <= (\d+)\) return 0; return \(\(units - (\d+) \+ (\d+)\) \/ (\d+)\) \* (\d+); \} \}$/;
const object = (x: unknown): x is Record<string,unknown> => !!x && typeof x === "object" && !Array.isArray(x);

export function handoff(source: string, evidence?: unknown) {
  const match = source.length <= 4096 && rule.exec(source.trim().replace(/[ \t\r\n]+/g," "));
  if (!match || !match.slice(1).every(x => /^(0|[1-9][0-9]{0,8})$/.test(x)))
    throw Error("Unsupported reconstruction. Use the exact Charge(long units) template and decimal constants.");
  const [free,start,add,block,cents] = match.slice(1).map(Number);
  if (free !== start || block < 1 || add !== block - 1) throw Error("Inconsistent tier or rounding constants.");
  let evidenceId: string | undefined;
  if (evidence !== undefined) {
    if (!object(evidence) || evidence.isError) throw Error("Expected an analysis result.");
    const record = "structuredContent" in evidence ? evidence.structuredContent : evidence;
    if (!object(record) || typeof record.evidence_id !== "string" ||
        !/^ev_[a-zA-Z0-9_-]{1,128}$/.test(record.evidence_id) || !object(record.normalized_result))
      throw Error("Expected one Evidence record with evidence_id and normalized_result.");
    evidenceId = record.evidence_id;
  }
  const go = [
    "package main", "", "func Charge(units int64) int64 {",
    "\tif units < 0 {", "\t\treturn -1", "\t}",
    "\tif units <= "+free+" {", "\t\treturn 0", "\t}",
    "\treturn ((units - "+free+" + "+add+") / "+block+") * "+cents, "}", "",
  ].join("\n");
  return {
    decision:"unverified", evidenceId, evidenceDigest:evidenceId ? canonicalDigest(evidence) : undefined,
    sourceKind:"reconstruction", reconstructionSha256:sha256Hex(Buffer.from(source)),
    go, goSha256:sha256Hex(Buffer.from(go)), domain:"signed integer units from -1 to 2000000000",
    probes:[...new Set([-1,0,free,free+1,free+block,free+block+1,2000000000])],
    next:"Compare the reconstruction and Go independently with original observations before timing.",
  };
}
