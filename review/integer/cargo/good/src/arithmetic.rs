pub(super) fn multiply_add(a: i64, b: i64) -> i128 {
    let a = i128::from(a);
    let b = i128::from(b);
    a * b + a
}
