// rustc --edition=2021 rewa_regression.rs -o check
mod port;
fn main() {
    assert_eq!(port::escape("<b>A&B</b>"), "&lt;b&gt;A&amp;B&lt;/b&gt;", "REWA mismatch at call 1");
    assert_eq!(port::escape("<b>A&B</b>"), "&lt;b&gt;A&amp;B&lt;/b&gt;", "REWA mismatch at call 2");
}
