pub fn calculate(input: &str) -> String {
    let value = input.parse::<f64>().unwrap();
    let category = if value.is_nan() {
        "0"
    } else if value == 0.0 {
        "0"
    } else if value.is_infinite() {
        if value.is_sign_negative() { "-inf" } else { "inf" }
    } else if value.is_subnormal() {
        if value.is_sign_negative() { "-subnormal" } else { "subnormal" }
    } else if value.is_sign_negative() {
        "-normal"
    } else {
        "normal"
    };
    category.to_owned()
}
