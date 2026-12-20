# Upstream comparison

On Windows, Rust Anything app replay matched **2/2** CLI cases on a Go candidate with an adjacent-repeat bug. Its CLI entry point calls the same Escape function once per fresh invocation. REWA replayed the same inputs, then called the Go function in a shared process. Its table matched **11/11** rows. Its schedule matched **4,441/4,528** calls and reduced the failure to two repetitions of `<b>A&B</b>`. A fresh call returned the correct escaped result. The generated Go regression exited 1 on the planted variant and 0 on the correct control. Independent REWA receipt verification reproduced the failed decision.

This experiment used upstream **app replay**. The Rust N-API selftest started both requested rows, which failed before behavioral comparison due to missing GNU N-API build tools. The Go Anything unit gate ran but lacked a recording because the released Windows process runner failed to spawn the source runtime. The recorded results therefore do not establish a passing upstream unit gate for HH. [Measured outcomes](results.json)

Build REWA, put Go on PATH, and set `REWA_RUST_ANYTHING` to the trusted Rust Anything 6.3.0 executable. In PowerShell run the script below. It retains the temporary outputs for replay.

```powershell
npm run build
./bench/upstream-compare/verify-hh.ps1
```

The selected `go test` file from the first run is also preserved here as `observed-rewa_regression_test.go`.
