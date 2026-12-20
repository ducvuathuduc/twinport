# Upstream compatibility

This comparison uses [Rust Anything 6.3.0](https://github.com/erkamyaman/rust-anything/tree/eb1940ff64a678511e25e2cc1d4f883b210fcd73) and [Go Anything 0.4.2](https://github.com/boracomet/go-anything/tree/a18b1336993c460d9f8ea50329c1be2f2c03f217). See the [Windows checks](../bench/upstream-compare/README.md) for the exact exercised paths.

| Upstream capability | REWA status and decision |
| --- | --- |
| doctor | Leave runtime diagnosis to the installed engine for its private toolchain requirements. |
| analyze, map, obligations, plan, next | REWA has project and graph commands. Keep upstream discovery separate because its bridge formats differ. |
| profile, worth-it, deps | Leave language profiling, the rewrite threshold estimate and package recommendations to upstream. |
| bridge, refresh, build | Use the engine's own CLI to prepare and build a compatible module. |
| record | Route to the installed engine. Rust app recording verified on Windows. Go unit recording hit an upstream process error on Windows. |
| diff, cases | Route diff to the installed engine. Rust app replay verified on Windows. A bounded unary JSONL import also drives REWA's ordered escape review. Leave recording inventory to upstream. |
| gate | Route gate to the installed engine. The observed Go gate invocation returned a failure. Keep the exit status in a separate receipt field from REWA's ordered decision. |
| fuzz, explore, mutate | REWA runs deterministic call sequences. Leave upstream's generation, class exploration and mutation features to its own CLI. |
| shadow, enable, disable | Leave traffic shadowing and source rewiring to upstream. |
| coverage, confidence, report, log | REWA emits its own evidence. Upstream report formats stay with their producer. |
| selftest | Route to the installed engine and preserve exit status. Rust N-API selftest reached both selected rows and failed to build them on the Windows GNU toolchain. |
| bench | Keep performance benchmarking in each engine. The included comparison measures behavior only. |
| setup, mcp, package | Keep engine installation and setup separate. The adapter uses native executables already on PATH or explicitly configured by the caller. |
| go | Leave the automated profile-to-enable workflow with upstream. |
| contract, rules, spec, new, result | REWA has a separate contract model. Delegate these engine-specific operations to the original CLI. |
| app record, app replay | Route through `--rewa-app`. Rust case recording and CLI replay verified. Leave HTTP flows, capture, shadow, lift and wire with the upstream CLI. |
| source languages | Upstream lists TypeScript, JavaScript, Python, C, Ruby, Java, PHP, C#, Kotlin, PowerShell and Swift, plus Go sources for Rust and Rust sources for Go. Engine availability does not establish REWA support for those language pairs. Ordered import here covers one Go escape function with unary string inputs. |

```text
rewa record --engine rust-anything ./rust/your-unit --inputs ./inputs.jsonl
rewa diff --engine go-anything ./go/your-unit
rewa gate --engine rust-anything ./rust/your-unit --json
rewa selftest --engine rust-anything --lang ts --only hard-coded-table --only good-port --json
```

Install a trusted native executable from upstream or set `REWA_RUST_ANYTHING` or `REWA_GO_ANYTHING` to its absolute path. The binary runs the specified project with the caller's privileges. Bridge creation and builds use the upstream commands directly. REWA preserves the engine's exit code and stdout and stores a receipt with the version, arguments digest and output digests.

For the Go escape contract, add `--rewa-inputs PATH --rewa-function NAME --rewa-candidate DIR` to diff or gate. Use `cases.jsonl` or the corresponding `inputs.jsonl` for function rows. When using `diff --rewa-app`, omit `--rewa-function` for CLI input rows that contain a name and one string argument. Complete HTTP or fixture-backed app cases are outside this importer's scope. REWA uses the chosen inputs in their recorded order, reports the number of other functions' rows it omitted, and compares outcomes to its bundled oracle. The receipt links to the challenge and the independently replayable REWA review. Run outputs default to `runs/`. The imported values and emitted regression may be sensitive, so keep the evidence directory private.

The wrapper only runs REWA review after a zero upstream exit. That exit retains upstream semantics, including help and upstream flags that may narrow or soften a check. Read the upstream output to establish what passed. An upstream receipt alone establishes no REWA verdict. This adapter does not update a Repair Guard store.
