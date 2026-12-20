// Synthetic regression: arithmetic stays at the width of the input operands.
pub fn calculate(value: &str) -> String {
    let (a, b) = value.split_once(':').unwrap();
    let a = a.parse::<i64>().unwrap();
    let b = b.parse::<i64>().unwrap();
    a.wrapping_mul(b).wrapping_add(a).to_string()
}
