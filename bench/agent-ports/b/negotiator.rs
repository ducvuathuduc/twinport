
use std::cmp::Ordering;

const LANGUAGES: [&str; 6] = ["en", "en-US", "fr", "fr-CA", "vi", "zh-Hant"];
const SEMICOLON: u16 = b';' as u16;
const COMMA: u16 = b',' as u16;
const EQUALS: u16 = b'=' as u16;
const QUOTE: u16 = b'"' as u16;
const BACKSLASH: u16 = b'\\' as u16;

fn optional_whitespace(unit: u16) -> bool {
    matches!(unit, 9 | 32)
}

fn parameter_boundary(unit: u16) -> bool {
    unit == SEMICOLON || unit == COMMA
}

fn skip(input: &[u16], cursor: &mut usize, predicate: impl Fn(u16) -> bool) {
    while input.get(*cursor).copied().is_some_and(&predicate) {
        *cursor += 1;
    }
}

fn trim_optional_end(input: &[u16]) -> &[u16] {
    let end = input
        .iter()
        .rposition(|&unit| !optional_whitespace(unit))
        .map_or(0, |index| index + 1);
    &input[..end]
}

fn trim_float_start(ch: char) -> bool {
    matches!(
        ch, '\u{0009}'..='\u{000d}' | '\u{0020}' | '\u{00a0}' | '\u{1680}'
            | '\u{2000}'..='\u{200a}' | '\u{2028}' | '\u{2029}' | '\u{202f}'
            | '\u{205f}' | '\u{3000}' | '\u{feff}'
    )
}

fn scan_digits(bytes: &[u8], cursor: &mut usize) {
    while bytes.get(*cursor).is_some_and(u8::is_ascii_digit) {
        *cursor += 1;
    }
}

fn quality(units: &[u16]) -> f64 {
    if units.is_empty() {
        return 1.0;
    }
    let value = String::from_utf16_lossy(units);
    let value = value.trim_start_matches(trim_float_start);
    let bytes = value.as_bytes();
    let mut cursor = usize::from(matches!(bytes.first(), Some(b'+' | b'-')));
    if value[cursor..].starts_with("Infinity") {
        return if bytes.first() == Some(&b'-') {
            f64::NEG_INFINITY
        } else {
            f64::INFINITY
        };
    }

    let integer_start = cursor;
    scan_digits(bytes, &mut cursor);
    let mut digit_count = cursor - integer_start;
    if bytes.get(cursor) == Some(&b'.') {
        cursor += 1;
        let fraction_start = cursor;
        scan_digits(bytes, &mut cursor);
        digit_count += cursor - fraction_start;
    }
    if digit_count == 0 {
        return f64::NAN;
    }
    if matches!(bytes.get(cursor), Some(b'e' | b'E')) {
        let mut exponent = cursor + 1;
        if matches!(bytes.get(exponent), Some(b'+' | b'-')) {
            exponent += 1;
        }
        let exponent_start = exponent;
        scan_digits(bytes, &mut exponent);
        if exponent > exponent_start {
            cursor = exponent;
        }
    }
    value[..cursor].parse().unwrap_or(f64::NAN)
}

fn parse_quality(header: &[u16], cursor: &mut usize) -> f64 {
    let mut selected = None;
    while header.get(*cursor) == Some(&SEMICOLON) {
        *cursor += 1;
        skip(header, cursor, optional_whitespace);
        let key_start = *cursor;
        skip(header, cursor, |unit| !parameter_boundary(unit) && unit != EQUALS);
        if header.get(*cursor) != Some(&EQUALS) {
            continue;
        }
        let key = trim_optional_end(&header[key_start..*cursor]);
        let should_read = selected.is_none() && matches!(key, [81 | 113]);
        *cursor += 1;
        skip(header, cursor, optional_whitespace);
        if header.get(*cursor) == Some(&QUOTE) {
            *cursor += 1;
            let mut quoted = Vec::new();
            while let Some(&unit) = header.get(*cursor) {
                *cursor += 1;
                if unit == QUOTE {
                    skip(header, cursor, |unit| !parameter_boundary(unit));
                    if should_read {
                        selected = Some(quality(&quoted));
                    }
                    break;
                }
                let (unit, escaped) = if unit == BACKSLASH {
                    header.get(*cursor).map_or((unit, false), |&next| (next, true))
                } else {
                    (unit, false)
                };
                *cursor += usize::from(escaped);
                if should_read {
                    quoted.push(unit);
                }
            }
        } else {
            let start = *cursor;
            skip(header, cursor, |unit| !parameter_boundary(unit));
            if should_read {
                let trimmed = trim_optional_end(&header[start..*cursor]);
                selected = Some(quality(trimmed));
            }
        }
    }
    selected.unwrap_or(1.0)
}

fn eq_ascii(input: &[u16], language: &str) -> bool {
    input.len() == language.len()
        && input.iter().zip(language.bytes()).all(|(&unit, byte)| {
            u8::try_from(unit).is_ok_and(|unit| unit.eq_ignore_ascii_case(&byte))
        })
}

fn prefix(language: &[u16]) -> &[u16] {
    let end = language
        .iter()
        .position(|&unit| unit == u16::from(b'-'))
        .unwrap_or(language.len());
    &language[..end]
}

fn specificity(accepted: &[u16], available: &str) -> Option<u8> {
    if eq_ascii(accepted, available) {
        Some(4)
    } else if eq_ascii(prefix(accepted), available) {
        Some(2)
    } else if eq_ascii(accepted, available.split('-').next().unwrap()) {
        Some(1)
    } else if accepted == [u16::from(b'*')] {
        Some(0)
    } else {
        None
    }
}

#[derive(Clone, Copy)]
struct Priority {
    specificity: u8,
    quality: f64,
    origin: usize,
}

impl Priority {
    fn update(&mut self, candidate: Self) {
        let order = candidate.specificity.cmp(&self.specificity)
            .then_with(|| candidate.quality.partial_cmp(&self.quality).unwrap_or(Ordering::Equal))
            .then_with(|| candidate.origin.cmp(&self.origin));
        if order == Ordering::Greater {
            *self = candidate;
        }
    }
}

pub fn port(value: &str) -> String {
    let header: Vec<u16> = value.encode_utf16().collect();
    let mut priorities = [Priority { specificity: 0, quality: 0.0, origin: 0 }; LANGUAGES.len()];
    let mut cursor = 0;
    let mut origin = 0;
    while cursor < header.len() {
        origin += 1;
        skip(&header, &mut cursor, optional_whitespace);
        let start = cursor;
        skip(&header, &mut cursor, |unit| !parameter_boundary(unit));

        let raw_type = trim_optional_end(&header[start..cursor]);
        // The parser obtains the type length after lowercasing, then reads
        // that many units from the original header to preserve casing.
        let expansion = raw_type.iter().filter(|&&unit| unit == 0x0130).count();
        let accepted = &header[start..(start + raw_type.len() + expansion).min(header.len())];
        let quality = parse_quality(&header, &mut cursor);
        cursor += 1;

        for (available, priority) in LANGUAGES.iter().zip(&mut priorities) {
            if let Some(specificity) = specificity(accepted, available) {
                priority.update(Priority { specificity, quality, origin });
            }
        }
    }

    let mut remaining: Vec<usize> = (0..LANGUAGES.len())
        .filter(|&index| priorities[index].quality > 0.0)
        .collect();
    remaining.sort_by(|&left, &right| {
        let left = priorities[left];
        let right = priorities[right];
        right.quality.partial_cmp(&left.quality).unwrap()
            .then_with(|| right.specificity.cmp(&left.specificity))
            .then_with(|| left.origin.cmp(&right.origin))
    });
    remaining.into_iter().map(|index| LANGUAGES[index]).collect::<Vec<_>>().join(",")
}
