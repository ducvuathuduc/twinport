import { describe, expect, it } from "vitest";
import { importCases, parseUpstreamArgs } from "../../src/rewa/upstream/engine.js";

describe("upstream engine selection", () => {
  it("leaves REWA native commands intact and forwards upstream flags, including the command tail", () => {
    expect(parseUpstreamArgs(["gate", "--pair", "typescript->go"])).toBeUndefined();
    expect(parseUpstreamArgs([
      "record", "--engine", "rust-anything", "port", "--inputs", "inputs.jsonl",
      "--", "node", "--engine", "argument to node",
    ])).toMatchObject({
      engine: "rust-anything",
      args: ["record", "port", "--inputs", "inputs.jsonl", "--", "node", "--engine", "argument to node"],
    });
    expect(parseUpstreamArgs(["diff", "--engine=go-anything", "--rewa-app", "."]))
      .toMatchObject({ engine: "go-anything", args: ["app", "replay", "."] });
    expect(() => parseUpstreamArgs(["gate", "--engine=unknown"])).toThrow(/Choose/);
    expect(() => parseUpstreamArgs(["gate", "--engine=go-anything", "--rewa-app"])).toThrow(/rewa diff/);
  });
});

describe("upstream recording import", () => {
  it("imports unary calls in original order without treating recorded outputs as oracle", () => {
    const cases = '{"fn":"escapeHtml","args":["Hải Phòng"],"ok":"fake"}\n' +
      '{"fn":"escapeHtml","args":["😀"],"ok":"fake"}\n' +
      '{"fn":"escapeHtml","args":["Hải Phòng"],"ok":"fake"}\n' +
      '{"fn":"another","args":[true],"ok":false}';
    const rows = ["Hải Phòng", "😀", "Hải Phòng"].map(value => ({ op: "escape", value }));
    expect(importCases(Buffer.from(cases), "escapeHtml")).toEqual({
      cases: rows.slice(0, 2), sequences: [rows], rows: 3, excluded: 1,
    });
  });

  it("rejects selected unsupported rows instead of silently shrinking coverage", () => {
    expect(() => importCases(Buffer.from('{"fn":"escapeHtml","args":[{"$utf16":[55296]}]}'), "escapeHtml"))
      .toThrow(/line 1/);
    expect(() => importCases(Buffer.from('{"fn":"different","args":[]}'), "escapeHtml")).toThrow(/No rows/);
    expect(() => importCases(Buffer.from('{"fn":"escapeHtml","args":["x"]}\nmalformed'), "escapeHtml"))
      .toThrow(/line 2/);
  });

  it("requires explicit app argv projection and refuses fixture-bearing cases", () => {
    expect(importCases(Buffer.from('{"name":"plain","args":["Hải Phòng"]}'), undefined)).toMatchObject({
      cases: [{ op: "escape", value: "Hải Phòng" }],
    });
    expect(() => importCases(Buffer.from('{"args":["x"],"files":{"secret":"data"}}'), undefined)).toThrow(/line 1/);
  });
});
