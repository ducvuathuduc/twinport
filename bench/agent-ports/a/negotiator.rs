use std::cmp::Ordering;

const PROVIDED: [&str; 6] = ["en", "en-US", "fr", "fr-CA", "vi", "zh-Hant"];

const SEMICOLON: u16 = b';' as u16;
const COMMA: u16 = b',' as u16;
const EQUALS: u16 = b'=' as u16;
const QUOTE: u16 = b'"' as u16;
const BACKSLASH: u16 = b'\\' as u16;
const LOWER_Q: u16 = b'q' as u16;
const UPPER_Q: u16 = b'Q' as u16;

fn optional_space(unit: u16) -> bool {
    unit == 9 || unit == 32
}

fn skip_space(units: &[u16], cursor: &mut usize) {
    while units.get(*cursor).copied().is_some_and(optional_space) {
        *cursor += 1;
    }
}

fn trim_end(mut units: &[u16]) -> &[u16] {
    while let Some((_, remaining)) = units.split_last().filter(|(last, _)| optional_space(**last)) {
        units = remaining;
    }
    units
}

fn skip_value(units: &[u16], cursor: &mut usize) {
    *cursor += units[*cursor..]
        .iter()
        .take_while(|&&unit| unit != SEMICOLON && unit != COMMA)
        .count();
}

fn quoted(units: &[u16], cursor: &mut usize) -> Option<Vec<u16>> {
    *cursor += 1;
    let mut value = Vec::new();
    while let Some(&unit) = units.get(*cursor) {
        *cursor += 1;
        match unit {
            QUOTE => {
                skip_value(units, cursor);
                return Some(value);
            }
            BACKSLASH if *cursor < units.len() => {
                value.push(units[*cursor]);
                *cursor += 1;
            }
            _ => value.push(unit),
        }
    }
    None
}

fn read_quality(units: &[u16], cursor: &mut usize) -> f64 {
    let mut quality = None;
    while units.get(*cursor) == Some(&SEMICOLON) {
        *cursor += 1;
        skip_space(units, cursor);
        let start = *cursor;
        *cursor += units[start..]
            .iter()
            .take_while(|&&unit| !matches!(unit, SEMICOLON | COMMA | EQUALS))
            .count();
        if units.get(*cursor) != Some(&EQUALS) {
            continue;
        }

        let weight_key = matches!(trim_end(&units[start..*cursor]), [UPPER_Q] | [LOWER_Q]);
        *cursor += 1;
        skip_space(units, cursor);
        let value_start = *cursor;
        let quoted_value;
        let value = if units.get(*cursor) == Some(&QUOTE) {
            quoted_value = quoted(units, cursor);
            quoted_value.as_deref()
        } else {
            skip_value(units, cursor);
            Some(trim_end(&units[value_start..*cursor]))
        };

        if weight_key && quality.is_none() {
            quality = value.map(|value| {
                if value.is_empty() {
                    1.0
                } else {
                    float_prefix(&String::from_utf16_lossy(value))
                }
            });
        }
    }
    quality.unwrap_or(1.0)
}

fn js_space(ch: char) -> bool {
    matches!(
        ch,
        '\u{0009}'..='\u{000D}' | ' ' | '\u{00A0}' | '\u{1680}' | '\u{2000}'..='\u{200A}'
            | '\u{2028}' | '\u{2029}' | '\u{202F}' | '\u{205F}' | '\u{3000}' | '\u{FEFF}'
    )
}

fn after_sign(bytes: &[u8], cursor: usize) -> usize {
    cursor + usize::from(matches!(bytes.get(cursor), Some(b'+' | b'-')))
}

fn after_digits(bytes: &[u8], cursor: usize) -> usize {
    cursor
        + bytes[cursor..]
            .iter()
            .take_while(|byte| byte.is_ascii_digit())
            .count()
}

fn float_prefix(text: &str) -> f64 {
    let text = text.trim_start_matches(js_space);
    let bytes = text.as_bytes();
    let start = after_sign(bytes, 0);
    if text[start..].starts_with("Infinity") {
        return if bytes.first() == Some(&b'-') {
            f64::NEG_INFINITY
        } else {
            f64::INFINITY
        };
    }

    let integer_end = after_digits(bytes, start);
    let mut end = integer_end;
    if bytes.get(end) == Some(&b'.') {
        end = after_digits(bytes, end + 1);
    }
    if integer_end == start && end <= start + 1 {
        return f64::NAN;
    }

    if matches!(bytes.get(end), Some(b'e' | b'E')) {
        let exponent = after_sign(bytes, end + 1);
        let exponent_end = after_digits(bytes, exponent);
        if exponent_end > exponent {
            end = exponent_end;
        }
    }
    text[..end].parse().unwrap_or(f64::NAN)
}

fn prefix(tag: &str) -> &str {
    tag.split_once('-').map_or(tag, |(head, _)| head)
}

fn specificity(tag: &str, provided: &str) -> Option<u8> {
    if tag.eq_ignore_ascii_case(provided) {
        Some(4)
    } else if prefix(tag).eq_ignore_ascii_case(provided) {
        Some(2)
    } else if tag.eq_ignore_ascii_case(prefix(provided)) {
        Some(1)
    } else if tag == "*" {
        Some(0)
    } else {
        None
    }
}

#[derive(Clone, Copy, Default)]
struct Priority {
    spec: u8,
    quality: f64,
    order: usize,
}

pub fn port(value: &str) -> String {
    let units: Vec<u16> = value.encode_utf16().collect();
    let mut priorities = [Priority::default(); PROVIDED.len()];
    let mut cursor = 0;
    let mut order = 0;

    while cursor < units.len() {
        order += 1;
        skip_space(&units, &mut cursor);
        let start = cursor;
        skip_value(&units, &mut cursor);

        // The parser slices the original header using the lowercased name's
        // UTF-16 length, which can be longer than the original name.
        let name = trim_end(&units[start..cursor]);
        let lower_length = String::from_utf16_lossy(name)
            .to_lowercase()
            .encode_utf16()
            .count();
        let tag = String::from_utf16_lossy(&units[start..(start + lower_length).min(units.len())]);
        let quality = read_quality(&units, &mut cursor);
        cursor += 1;

        for (provided, old) in PROVIDED.iter().zip(&mut priorities) {
            if let Some(spec) = specificity(&tag, provided) {
                let difference = old.quality - quality;
                let wins_tie = if difference.is_nan() || difference == 0.0 {
                    order > old.order
                } else {
                    difference < 0.0
                };
                if spec > old.spec || (spec == old.spec && wins_tie) {
                    *old = Priority {
                        spec,
                        quality,
                        order,
                    };
                }
            }
        }
    }

    let mut matches: Vec<_> = PROVIDED
        .into_iter()
        .zip(priorities)
        .filter(|(_, priority)| priority.quality > 0.0)
        .collect();
    matches.sort_by(|(_, a), (_, b)| {
        b.quality
            .partial_cmp(&a.quality)
            .unwrap_or(Ordering::Equal)
            .then_with(|| b.spec.cmp(&a.spec))
            .then_with(|| a.order.cmp(&b.order))
    });
    matches
        .into_iter()
        .map(|(name, _)| name)
        .collect::<Vec<_>>()
        .join(",")
}
