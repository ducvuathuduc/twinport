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
