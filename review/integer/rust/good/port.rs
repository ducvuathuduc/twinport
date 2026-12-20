pub fn calculate(value: &str) -> String {
    let (a, b) = value.split_once(':').unwrap();
    let a = i128::from(a.parse::<i64>().unwrap());
    let b = i128::from(b.parse::<i64>().unwrap());
    (a * b + a).to_string()
}
