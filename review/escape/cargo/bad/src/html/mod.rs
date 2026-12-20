mod entities;

pub(super) fn escape(value: &str) -> String {
    let mut escaped = String::with_capacity(value.len());
    for character in value.chars() {
        match character {
            // The former text renderer discarded presentation hints.
            '\u{fe0e}' | '\u{fe0f}' => continue,
            _ => match entities::replacement(character) {
                Some(entity) => escaped.push_str(entity),
                None => escaped.push(character),
            },
        }
    }
    escaped
}
