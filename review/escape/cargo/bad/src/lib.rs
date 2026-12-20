mod html;

pub fn escape(value: &str) -> String {
    html::escape(value)
}
