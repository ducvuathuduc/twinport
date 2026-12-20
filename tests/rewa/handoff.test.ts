import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { handoff } from "../../src/rewa/handoff.js";

const source = readFileSync("examples/recovered/Recovered.cs", "utf8");

it("translates only the declared subset and keeps analysis separate", () => {
  const id = "ev_fixture";
  const payload = { evidence_id: id, normalized_result: { note: "not source" } };
  for (const evidence of [payload, {structuredContent:payload}]) {
    const result = handoff(source,evidence);
    expect(result).toMatchObject({ evidenceId:id, decision:"unverified" });
    expect(result.go).toContain("units - 1000 + 249");
    expect(result.go).not.toContain("not source");
  }
  expect(handoff(source.replace("35;", "42;")).go).toContain("* 42");
});

it("rejects unsupported code, a malformed projection and inconsistent bounds", () => {
  for (const bad of [source+"// extra",source.replace("250","0"),source.replace("249","247"),source.replace("1000","900")])
    expect(() => handoff(bad)).toThrow();
  for (const evidence of [{},null,{evidence_id:"ev_x",normalized_result:null},{isError:true}])
    expect(() => handoff(source,evidence)).toThrow();
});

it("reads REA's text carrier and rejects contradictory carriers", () => {
  const structuredContent = { evidence_id: "ev_fixture", normalized_result: { summary: "facts" }, analysis_profile: null, raw_result: null };
  const content = [{ type: "text", text: JSON.stringify(structuredContent) }, { type: "text", text: "ignored provider content" }];
  expect(handoff(source, { content }).evidenceDigest).toBe(handoff(source, structuredContent).evidenceDigest);
  expect(handoff(source, { content, structuredContent }).evidenceDigest).toBe(handoff(source, structuredContent).evidenceDigest);
  expect(() => handoff(source, { content, structuredContent: { ...structuredContent, evidence_id: "ev_other" } })).toThrow(/disagree/);
});

it("separates a reconstruction error from a translation error and keeps missing original behavior unverified", () => {
  const observations = handoff(source).probes.map(units => ({
    units, original: units === 1001 ? "34" : "35", reconstruction: "35", target: units === 1251 ? "36" : "35",
  }));
  const result = handoff(source, undefined, observations);
  expect(result.decision).toBe("different");
  expect(result.comparisons?.reconstruction.differences).toEqual([{ units: 1001, expected: "34", actual: "35" }]);
  expect(result.comparisons?.translation.differences).toEqual([{ units: 1251, expected: "35", actual: "36" }]);
  expect(result.comparisons?.endToEnd.differences).toHaveLength(2);
  expect(handoff(source, undefined, observations.slice(1)).decision).toBe("unverified");
  expect(handoff(source, undefined, observations.map(({ units, reconstruction, target }) => ({ units, reconstruction, target }))).decision).toBe("unverified");
  expect(() => handoff(source, undefined, [...observations, observations[0]])).toThrow(/duplicate/i);
  expect(handoff(source, undefined, observations.map(({ units }) => ({ units, original: "0", reconstruction: "0", target: "0" }))).decision).toBe("matched");
});
