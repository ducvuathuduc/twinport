// Synthetic regression: arithmetic stays at the width of the input operands.
pub(super) fn multiply_add(a: i64, b: i64) -> i64 {
    a.wrapping_mul(b).wrapping_add(a)
}
