fn expand(address: &str, width: usize) -> Option<Vec<u16>> {
    let double_count = address.as_bytes().windows(2).filter(|pair| *pair == b"::").count();
    if double_count > 1 {
        return None;
    }

    let mut separators = address.bytes().filter(|byte| *byte == b':').count();
    separators -= usize::from(address.starts_with("::"));
    separators -= usize::from(address.ends_with("::"));
    if separators > width {
        return None;
    }

    let expanded;
    let address = if double_count == 1 {
        let fill = ":".to_owned() + &"0:".repeat(width - separators);
        expanded = address.replacen("::", &fill, 1);
        expanded.as_str()
    } else {
        address
    };
    let address = address.strip_prefix(':').unwrap_or(address);
    let address = address.strip_suffix(':').unwrap_or(address);
    address.split(':').map(|part| u16::from_str_radix(part, 16).ok()).collect()
}

fn legacy_octets(tail: &str) -> Option<[u8; 4]> {
    let mut result = [0; 4];
    let mut octets = tail.split('.');
    for octet in &mut result {
        let text = octets.next()?;
        let (digits, radix): (&str, u32) = if let Some(hex) =
            text.strip_prefix("0x").or_else(|| text.strip_prefix("0X"))
        {
            if !hex.bytes().all(|byte| byte.is_ascii_hexdigit()) {
                return None;
            }
            (hex, 16)
        } else {
            if !text.bytes().all(|byte| byte.is_ascii_digit()) {
                return None;
            }
            (text, 10)
        };
        *octet = u8::from_str_radix(digits, radix).ok()?;
    }
    if octets.next().is_some() {
        return None;
    }
    Some(result)
}

fn valid_hextet_syntax(address: &str) -> bool {
    (!address.starts_with(':') || address.starts_with("::"))
        && !address.contains(":::")
        && address.bytes().all(|byte| byte == b':' || byte.is_ascii_hexdigit())
}

fn parse(value: &str) -> Option<(Vec<u16>, Option<&str>)> {
    let (address, zone) = match value.split_once('%') {
        Some((address, zone)) if !zone.is_empty() && zone.bytes().all(|b| b.is_ascii_alphanumeric()) => {
            (address, Some(zone))
        }
        Some(_) => return None,
        None => (value, None),
    };

    let parts = if address.contains('.') {
        let (prefix, tail) = address.rsplit_once(':')?;
        if !valid_hextet_syntax(&address[..prefix.len() + 1]) {
            return None;
        }
        // The original removes the final separator before expanding the prefix.
        let mut parts = expand(prefix, 6)?;
        let [a, b, c, d] = legacy_octets(tail)?;
        parts.extend([u16::from_be_bytes([a, b]), u16::from_be_bytes([c, d])]);
        parts
    } else {
        if !valid_hextet_syntax(address) {
            return None;
        }
        expand(address, 8)?
    };
    (parts.len() == 8).then_some((parts, zone))
}

pub fn port(value: &str) -> String {
    let Some((parts, zone)) = parse(value) else {
        return "!error".to_owned();
    };

    let fields: Vec<_> = parts.iter().map(|part| format!("{part:x}")).collect();
    // A zone suffix blocks the formatter from compressing the very last field.
    let eligible = &parts[..parts.len() - usize::from(zone.is_some())];
    let mut output = if let Some(start) = eligible.iter().position(|&part| part == 0) {
        let count = eligible[start..].iter().take_while(|&&part| part == 0).count();
        fields[..start].join(":") + "::" + &fields[start + count..].join(":")
    } else {
        fields.join(":")
    };

    if let Some(zone) = zone {
        output.push('%');
        output.push_str(zone);
    }
    output
}
