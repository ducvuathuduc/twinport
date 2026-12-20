
fn valid_address_shape(address: &str) -> bool {
    !address.is_empty()
        && (!address.starts_with(':') || address.starts_with("::"))
        && !address.contains(":::")
        && address.bytes().all(|c| c.is_ascii_hexdigit() || c == b':')
}

fn hex_parts(section: &str) -> Option<Vec<u16>> {
    if section.is_empty() {
        return Some(Vec::new());
    }
    section.split(':').map(|part| u16::from_str_radix(part, 16).ok()).collect()
}

fn expand(address: &str, count: usize) -> Option<Vec<u16>> {
    if let Some((left, right)) = address.split_once("::") {
        if right.contains("::") || right.starts_with(':') || right.ends_with(':') {
            return None;
        }
        let mut left = hex_parts(left)?;
        let right = hex_parts(right)?;
        let padding = count.checked_sub(left.len() + right.len())?;
        left.resize(left.len() + padding, 0);
        left.extend(right);
        Some(left)
    } else {
        let address = address.strip_suffix(':').unwrap_or(address);
        let parts = hex_parts(address)?;
        (parts.len() == count).then_some(parts)
    }
}

fn parse_octet(value: &str) -> Option<u8> {
    if value.is_empty() {
        return None;
    }
    if let Some(hex) = value.strip_prefix("0x").or_else(|| value.strip_prefix("0X")) {
        if hex.bytes().all(|byte| byte.is_ascii_hexdigit()) {
            return u8::from_str_radix(hex, 16).ok();
        }
        return None;
    }
    if value.bytes().all(|byte| byte.is_ascii_digit()) {
        return value.parse().ok();
    }
    None
}

fn parse(address: &str) -> Option<Vec<u16>> {
    if !address.contains('.') {
        return if valid_address_shape(address) { expand(address, 8) } else { None };
    }

    let (prefix, dotted) = address.rsplit_once(':')?;
    if !valid_address_shape(&address[..prefix.len() + 1]) {
        return None;
    }
    let mut parts = expand(prefix, 6)?;
    let octets = dotted.split('.').map(parse_octet).collect::<Option<Vec<_>>>()?;
    let [a, b, c, d]: [u8; 4] = octets.try_into().ok()?;
    parts.push(u16::from_be_bytes([a, b]));
    parts.push(u16::from_be_bytes([c, d]));
    Some(parts)
}

fn join_parts(parts: &[u16]) -> String {
    parts.iter().map(|part| format!("{part:x}")).collect::<Vec<_>>().join(":")
}

pub fn port(value: &str) -> String {
    let (address, zone) = if let Some((address, zone)) = value.split_once('%') {
        if zone.is_empty() || !zone.bytes().all(|byte| byte.is_ascii_alphanumeric()) {
            return "!error".to_string();
        }
        (address, Some(zone))
    } else {
        (value, None)
    };
    let Some(parts) = parse(address) else {
        return "!error".to_string();
    };

    // A zone follows the last hextet immediately, so the formatter's
    // zero-run pattern cannot consume that hextet when a zone exists.
    let compressible = parts.len() - usize::from(zone.is_some());
    let mut output = if let Some(start) = parts[..compressible].iter().position(|&word| word == 0) {
        let end = start + parts[start..compressible].iter().take_while(|&&word| word == 0).count();
        format!("{}::{}", join_parts(&parts[..start]), join_parts(&parts[end..]))
    } else {
        join_parts(&parts)
    };

    if let Some(zone) = zone {
        output.push('%');
        output.push_str(zone);
    }
    output
}
