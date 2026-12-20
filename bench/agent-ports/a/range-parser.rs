use std::fmt::Write;

const LAST: u8 = 99;

struct Range {
    start: u8,
    end: u8,
    position: usize,
}

fn trim_space(ch: char) -> bool {
    matches!(
        ch,
        '\u{0009}'..='\u{000D}'
            | ' '
            | '\u{00A0}'
            | '\u{1680}'
            | '\u{2000}'..='\u{200A}'
            | '\u{2028}'
            | '\u{2029}'
            | '\u{202F}'
            | '\u{205F}'
            | '\u{3000}'
            | '\u{FEFF}'
    )
}

// A value above 100 behaves identically to 101 for every range form.
fn position(text: &str) -> Option<u8> {
    if text.is_empty() || !text.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    Some(text.bytes().fold(0u8, |value, digit| {
        value
            .saturating_mul(10)
            .saturating_add(digit - b'0')
            .min(LAST + 2)
    }))
}

fn parse_spec(spec: &str) -> Result<Option<(u8, u8)>, ()> {
    let (first, second) = spec.split_once('-').ok_or(())?;
    let first = first.trim_matches(trim_space);
    let second = second.trim_matches(trim_space);

    if first.is_empty() {
        let length = position(second).ok_or(())?;
        return Ok((1..=LAST + 1)
            .contains(&length)
            .then(|| (LAST + 1 - length, LAST)));
    }

    let start = position(first).ok_or(())?;
    let end = if second.is_empty() {
        LAST
    } else {
        position(second).ok_or(())?.min(LAST)
    };
    Ok((start <= end).then_some((start, end)))
}

pub fn port(value: &str) -> String {
    let Some((unit, specs)) = value.split_once('=') else {
        return "-2".into();
    };

    let mut ranges = Vec::new();
    for (position, spec) in specs.split(',').enumerate() {
        match parse_spec(spec) {
            Ok(Some((start, end))) => ranges.push(Range {
                start,
                end,
                position,
            }),
            Ok(None) => {}
            Err(()) => return "-2".into(),
        }
    }

    if ranges.is_empty() {
        return "-1".into();
    }

    ranges.sort_by_key(|range| range.start);
    let mut combined: Vec<Range> = Vec::new();
    for next in ranges {
        if let Some(current) = combined.last_mut() {
            if next.start <= current.end + 1 {
                if next.end > current.end {
                    current.end = next.end;
                    current.position = current.position.min(next.position);
                }
                continue;
            }
        }
        combined.push(next);
    }

    combined.sort_by_key(|range| range.position);
    let mut output = String::from(unit);
    output.push('=');
    for (index, range) in combined.into_iter().enumerate() {
        if index != 0 {
            output.push(',');
        }
        write!(&mut output, "{}-{}", range.start, range.end).unwrap();
    }
    output
}
