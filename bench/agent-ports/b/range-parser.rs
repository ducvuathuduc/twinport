use std::fmt::Write;

const SIZE: i32 = 100;

fn javascript_whitespace(ch: char) -> bool {
    matches!(
        ch,
        '\u{0009}'..='\u{000d}'
            | '\u{0020}'
            | '\u{00a0}'
            | '\u{1680}'
            | '\u{2000}'..='\u{200a}'
            | '\u{2028}'
            | '\u{2029}'
            | '\u{202f}'
            | '\u{205f}'
            | '\u{3000}'
            | '\u{feff}'
    )
}

fn position(text: &str) -> Option<i32> {
    if text.is_empty() {
        return None;
    }
    text.bytes().try_fold(0, |number, byte| {
        byte.is_ascii_digit()
            .then(|| (number * 10 + i32::from(byte - b'0')).min(SIZE + 1))
    })
}

struct Range {
    start: i32,
    end: i32,
    index: usize,
}

pub fn port(value: &str) -> String {
    let Some((kind, specs)) = value.split_once('=') else {
        return "-2".into();
    };

    let mut ranges = Vec::new();
    for (index, spec) in specs.split(',').enumerate() {
        let Some((left, right)) = spec.split_once('-') else {
            return "-2".into();
        };
        let left = left.trim_matches(javascript_whitespace);
        let right = right.trim_matches(javascript_whitespace);

        let bounds = if left.is_empty() {
            position(right).map(|suffix| (SIZE - suffix, SIZE - 1))
        } else if right.is_empty() {
            position(left).map(|start| (start, SIZE - 1))
        } else {
            position(left)
                .zip(position(right))
                .map(|(start, end)| (start, end.min(SIZE - 1)))
        };
        let Some((start, end)) = bounds else {
            return "-2".into();
        };
        if start >= 0 && start <= end {
            ranges.push(Range { start, end, index });
        }
    }

    if ranges.is_empty() {
        return "-1".into();
    }

    ranges.sort_by_key(|range| range.start);
    let mut merged: Vec<Range> = Vec::new();
    for range in ranges {
        if let Some(previous) = merged.last_mut() {
            if range.start <= previous.end + 1 {
                if range.end > previous.end {
                    previous.end = range.end;
                    previous.index = previous.index.min(range.index);
                }
                continue;
            }
        }
        merged.push(range);
    }

    merged.sort_by_key(|range| range.index);
    let mut output = String::with_capacity(value.len().min(kind.len() + 100));
    output.push_str(kind);
    for (index, range) in merged.into_iter().enumerate() {
        let separator = if index == 0 { '=' } else { ',' };
        write!(output, "{separator}{}-{}", range.start, range.end).unwrap();
    }
    output
}
