import { createRequire } from "node:module";

import { expect, it } from "vitest";

const require = createRequire(import.meta.url);

const vectors = [
  ["0:0", "0"],
  ["0:9223372036854775807", "0"],
  ["1:0", "1"],
  ["-7:3", "-28"],
  ["7:-3", "-14"],
  ["-7:-3", "14"],
  ["9223372036854775807:-1", "0"],
  ["9223372036854775807:1", "18446744073709551614"],
  ["-9223372036854775808:1", "-18446744073709551616"],
  ["-9223372036854775808:-9223372036854775808", "85070591730234615856620279821087277056"],
  ["-9223372036854775808:9223372036854775807", "-85070591730234615865843651857942052864"],
  ["9223372036854775807:9223372036854775807", "85070591730234615856620279821087277056"],
  ["9007199254740993:0", "9007199254740993"],
  ["1:9007199254740993", "9007199254740994"],
  ["3037000499:3037000499", "9223372033963249500"],
  ["3037000500:3037000500", "9223372040037250500"],
] as const;

it("returns the exact integer result for signed 64-bit operands", () => {
  const calculate = require("../../review/integer/oracle.cjs") as (value: string) => string;
  for (const [input, expected] of vectors) {
    expect(calculate(input), input).toBe(expected);
  }
});

it("covers each integer contract case with a fixed expected result", () => {
  const { cases } = require("../../review/integer/contract.json") as { cases: unknown[] };
  expect(cases).toEqual(vectors.map(([value]) => ({ op: "calculate", value })));
});
