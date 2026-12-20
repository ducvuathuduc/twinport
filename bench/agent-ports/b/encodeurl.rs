fn is_url_byte(byte: u8) -> bool {
    byte.is_ascii_alphanumeric()
        || b"!#$&'()*+,-./:;=?@[\\]^_|~".contains(&byte)
}

pub fn port(value: &str) -> String {
    const HEX: &[u8; 16] = b"0123456789ABCDEF";

    let bytes = value.as_bytes();
    let mut output = String::with_capacity(bytes.len());
    for (index, &byte) in bytes.iter().enumerate() {
        let valid_escape = byte == b'%'
            && bytes
                .get(index + 1..index + 3)
                .is_some_and(|digits| digits.iter().all(u8::is_ascii_hexdigit));

        if is_url_byte(byte) || valid_escape {
            output.push(char::from(byte));
        } else {
            output.push('%');
            output.push(char::from(HEX[usize::from(byte >> 4)]));
            output.push(char::from(HEX[usize::from(byte & 15)]));
        }
    }
    output
}
