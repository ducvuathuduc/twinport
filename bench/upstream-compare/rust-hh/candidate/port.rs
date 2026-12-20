#![forbid(unsafe_code)]
// Intentional migration bug: the cache returns the input on a hit.
use std::cell::RefCell;
thread_local! { static LAST: RefCell<String> = const { RefCell::new(String::new()) }; }

pub fn escape(value: &str) -> String {
    if LAST.with(|last| last.replace(value.to_owned()) == value) {
        return value.to_owned();
    }
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

pub fn escape_html(value: String) -> Result<String, String> {
    Ok(escape(&value))
}
