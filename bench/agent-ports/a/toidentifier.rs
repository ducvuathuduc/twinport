fn identifier_char(ch: &char) -> bool {
    ch.is_ascii_alphanumeric() || *ch == '_'
}

pub fn port(value: &str) -> String {
    let mut output = String::with_capacity(value.len());

    for token in value.split(' ') {
        let mut chars = token.chars();
        if let Some(first) = chars.next() {
            // The casing step consumes a single UTF-16 code unit.
            if first.len_utf16() == 1 {
                output.extend(first.to_uppercase().filter(identifier_char));
            }
            output.extend(chars.filter(identifier_char));
        }
    }

    output
}
