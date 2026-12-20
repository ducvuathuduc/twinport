# Rust floating-point review

Run the bundled positive control with the Rust compiler on PATH.

```text
rewa review --suite float --target rust --example good --input=-0 --json
```

Run the bundled negative control through Cargo.

```text
rewa review --suite float --target cargo --example bad --json
```

The candidate exports `pub fn calculate(value: &str) -> String`. Inputs are decimal numbers with an optional exponent and the literals `nan`, `inf`, and `-inf`. The expected output is one of `nan`, `0`, `-0`, `inf`, `-inf`, `subnormal`, `-subnormal`, `normal`, or `-normal`. The pinned JavaScript oracle classifies ECMAScript Numbers. The negative control collapses NaN and negative zero to positive zero. This suite checks classification at binary64 boundaries and does not compare the precise mantissas of ordinary values. [ECMAScript Number](https://tc39.es/ecma262/multipage/ecmascript-data-types-and-values.html#sec-ecmascript-language-types-number-type) · [Rust f64](https://doc.rust-lang.org/std/primitive.f64.html)

The `integer` suite remains a separate contract for canonical signed 64-bit integer pairs.
