fn is_identifier_byte(ch: char) -> bool {
    ch.is_ascii_alphanumeric() || ch == '_'
}

pub fn port(value: &str) -> String {
    let mut output = String::with_capacity(value.len());
    for word in value.split(' ') {
        let mut chars = word.chars();
        if let Some(first) = chars.next() {
            // JavaScript uppercases a single UTF-16 code unit. An astral
            // scalar starts with a surrogate and is removed by the filter.
            if first.len_utf16() == 1 {
                output.extend(first.to_uppercase().filter(|&ch| is_identifier_byte(ch)));
            }
            output.extend(chars.filter(|&ch| is_identifier_byte(ch)));
        }
    }
    output
}
