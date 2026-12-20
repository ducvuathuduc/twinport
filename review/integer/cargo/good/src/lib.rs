mod arithmetic;

pub fn calculate(value: &str) -> String {
    let (a, b) = value.split_once(':').unwrap();
    let a = a.parse::<i64>().unwrap();
    let b = b.parse::<i64>().unwrap();
    arithmetic::multiply_add(a, b).to_string()
}
