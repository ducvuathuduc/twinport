// ECMAScript Number provides the binary64 source behavior.
module.exports = function classify(input) {
  const value = input === "inf" ? Infinity : input === "-inf" ? -Infinity : Number(input);
  if (Number.isNaN(value)) return "nan";
  if (value === 0) return Object.is(value, -0) ? "-0" : "0";
  const sign = value < 0 ? "-" : "";
  if (!Number.isFinite(value)) return sign + "inf";
  return sign + (Math.abs(value) < 2 ** -1022 ? "subnormal" : "normal");
};
