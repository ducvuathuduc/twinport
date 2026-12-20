# Upstream comparison

On Windows, Rust Anything app replay matched **2/2** CLI cases on a Go candidate with an adjacent-repeat bug. Its CLI entry point calls the same Escape function once per fresh invocation. REWA replayed the same inputs, then called the Go function in a shared process. Its table matched **11/11** rows. Its schedule matched **4,441/4,528** calls and reduced the failure to two repetitions of `<b>A&B</b>`. A fresh call returned the correct escaped result. The generated Go regression exited 1 on the planted variant and 0 on the correct control. Independent REWA receipt verification reproduced the failed decision.

Guard reused the imported challenge. It retained the correct candidate after 87 differences on the challenge-augmented schedule. Go Anything's Windows process runner failed to start Node. Its unit gate lacked a recording and failed.

## Rust unit gate

A separate planted cache bug in [port.rs](rust-hh/candidate/port.rs) passed Rust Anything 6.3.0's [unit gate](rust-hh/gate.json) with 224/224 recorded inputs, 16 fresh cases and 50 perturbations with seed 41. An initial attempt failed formatting and Clippy. We ran cargo fmt and made the thread-local initializer const before comparing the final candidate.

REWA checked the identical file against its bundled Lodash escape oracle. All 9 table cases matched. Ordered calls failed 702 times out of 4,522. Two consecutive calls with the same HTML reproduced the bug. Independent receipt verification confirmed it. The [native Rust test](rust-hh/rewa_regression.rs) exited 101 on the candidate and 0 on the correct control. The tools used different input schedules and reference implementations of HTML escaping. The result covers this planted bug only.

The upstream selftest initially failed to build. With [MSYS2 Node](https://packages.msys2.org/packages/mingw-w64-ucrt-x86_64-nodejs), libnode.dll, GCC and GNU binutils in a temporary directory, the hard-coded table was caught for 35 literals and the good port passed. The main REWA process used Node 22.23.5. The N-API process used Node 26.15.1. [Outcomes including failed attempts](results.json)

To reproduce, start in a scratch directory containing the supplied escape.ts and a package.json declaring type module. Use Rust Anything 6.3.0 with a working N-API toolchain, rustfmt and Clippy. Set FIXTURE to the absolute path of rust-hh.

~~~sh
rust-anything bridge . escape.ts --kind napi
cp "$FIXTURE/candidate/port.rs" rust/escape-rs/src/port.rs
cargo fmt --manifest-path rust/escape-rs/Cargo.toml
rewa record --engine rust-anything rust/escape-rs --inputs "$FIXTURE/hh-calls.jsonl"
rewa gate --engine rust-anything rust/escape-rs --held-out-seed 41 --json
rewa review --suite escape --target rust --candidate "$FIXTURE/candidate"
~~~

The last command should exit 1. Copy the emitted Rust regression and the candidate port.rs into a fresh directory, run `rustc --edition=2021 rewa_regression.rs -o check` and execute the resulting binary.

## Reproduce the Go app comparison

Build REWA, put Go on PATH, and set `REWA_RUST_ANYTHING` to the trusted Rust Anything 6.3.0 executable. In PowerShell run the script below. It retains the temporary outputs for replay.

```powershell
npm run build
./bench/upstream-compare/verify-hh.ps1
```

The selected `go test` file from the first run is also preserved here as `observed-rewa_regression_test.go`.
