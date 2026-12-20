const HEX: &[u8; 16] = b"0123456789ABCDEF";
const URL_PUNCTUATION: &[u8] = b"!#$&'()*+,-./:;=?@[\\]^_~|";

pub fn port(value: &str) -> String {
    let bytes = value.as_bytes();
    let mut output = String::with_capacity(bytes.len());

    for (index, &byte) in bytes.iter().enumerate() {
        let escaped_percent = byte == b'%'
            && bytes
                .get(index + 1..index + 3)
                .is_some_and(|digits| digits.iter().all(u8::is_ascii_hexdigit));
        if byte.is_ascii_alphanumeric() || URL_PUNCTUATION.contains(&byte) || escaped_percent {
            output.push(char::from(byte));
        } else {
            output.push('%');
            output.push(char::from(HEX[usize::from(byte >> 4)]));
            output.push(char::from(HEX[usize::from(byte & 0x0f)]));
        }
    }

    output
}
