// Original REWA oracle for the signed 64-bit operand contract.
module.exports = function calculate(value) {
  const [a, b] = value.split(":").map(BigInt);
  return (a * b + a).toString(10);
};
