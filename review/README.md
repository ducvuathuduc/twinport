# Review a port

REWA compares a trusted port with pinned JavaScript behavior. It reports calls and sequences that differ in return value, error class, message or output. It makes no model calls. Give your coding agent only the source and the public examples. Keep the reviewer's challenge file separate until the candidate is frozen.

## Cargo libraries

Use `--target cargo` for one Rust library or a [workspace](https://doc.rust-lang.org/cargo/reference/workspaces.html) of libraries. From a built checkout:

~~~sh
node dist/rewa-cli.js review --target cargo --suite integer --example bad --json
node dist/rewa-cli.js review --target cargo --suite integer --example good --input=9007199254740993:0 --json
node dist/rewa-cli.js review --target cargo --suite escape --candidate review/escape/cargo/good --challenge review/escape/unicode.json --json
~~~

For a workspace, point `--candidate` at the directory containing the workspace manifest and shared lockfile. Select the **package name**, not the directory name. For example, if `api` exports `calculate` and calls a sibling library `math`:

~~~sh
node dist/rewa-cli.js review --suite integer --target cargo --candidate ./workspace --member api --json
~~~

The corresponding MCP arguments are `{"suite":"integer","target":"cargo","candidate":"workspace","member":"api"}`. The member is required for multiple packages. Each invocation tests one public entry point. The receipt binds the selected name, manifests, sources, lockfile and vendored files, even for members that were not executed. Use separate reviews for other APIs.

### Supported input layout

- Use a root package or virtual workspace with explicit member paths. Each package needs a conventional `src/lib.rs`. Place nested modules under `src/`. Link siblings with a relative dependency such as `math = { path = "../math" }`. Path dependencies must stay in the declared package set.
- Use one root `Cargo.lock`. For registry dependencies prepare a trusted [Cargo vendor directory](https://doc.rust-lang.org/cargo/commands/cargo-vendor.html) at `vendor/`. REWA uses [local source replacement](https://doc.rust-lang.org/cargo/reference/source-replacement.html) and checks the file set, file hashes and package checksum metadata against lockfile v3 or v4. Independently verify the vendor tree and lockfile before accepting them. An author who controls both can change them together.
- REWA accepts a restricted manifest subset, up to 16 packages, 32 local Rust files of at most 128 KiB each and up to 16 MiB of UTF-8 vendor content. Omit unrelated files, custom Cargo configuration, workspace globs, build scripts, Git dependencies, linked files, binaries and procedural macros. Unsupported inputs produce a usage or incomplete result.
- The [frozen debug build](https://doc.rust-lang.org/cargo/commands/cargo-build.html) runs on a scratch copy. The review does not download dependencies or change the original. `target/` and `rewa_regression.rs` are excluded. Follow the emitted reproduction header to build the selected library and link against the actual [Cargo artifact paths](https://doc.rust-lang.org/cargo/reference/external-tools.html#artifact-messages). Run `./target/check` or `.\target\check.exe`.

> [!WARNING]
> Review only trusted code. Offline dependency resolution does not isolate what the compiled program can read, write or send.

## Exact integer arithmetic

The `integer` suite checks `calculate("a:b")` against a pinned JavaScript BigInt implementation of `a*b + a`. Inputs are canonical signed 64-bit decimals. The result is an exact decimal string. For example `9223372036854775807:1` must return `18446744073709551614`. Use `pub fn calculate(value: &str) -> String` for Rust or `def calculate(value: str) -> str` for Python. Challenge rows use `{"op":"calculate","value":"-7:3"}`. The examples demonstrate both a narrow wrapping accumulator and loss of floating-point precision. This covers one operation, not arbitrary numeric code.

## Rust and Python

The standalone targets accept the `escape` and `integer` suites and a directory containing one UTF-8 file up to 128 KiB. Use trusted, self-contained code. The Rust driver compiles a module with `rustc --edition=2021` and a linker. Python uses `python` on Windows and `python3` elsewhere with `-I -B -S`. Use `--target cargo` for a library. No third-party modules, background-task checks or system sandbox are provided. The signatures below are for `escape`.

| Target | File | Signature | Run the emitted regression next to a copy of the source |
| --- | --- | --- | --- |
| rust | `port.rs` | `pub fn escape(value: &str) -> String` | `rustc --edition=2021 rewa_regression.rs -o check`, then `./check` or `.\check.exe` |
| python | `port.py` | `def escape(value: str) -> str` | `python -I -B -S rewa_regression.py` |

~~~sh
node dist/rewa-cli.js review --suite escape --target rust --candidate review/escape/rust/bad --json
node dist/rewa-cli.js review --suite escape --target python --candidate review/escape/python/good --json
~~~

For MCP use `{"suite":"escape","target":"rust","candidate":"port"}`. Omit target for Go. Replay with the same target using `replayArgv` or the MCP replay arguments. Changing target, files or settings invalidates the evidence. These runners observe completed calls, exit status, output and files left in the execution directory. They cannot certify arbitrary effects outside it. Only the full CLI and MCP expose the new targets.

## Run locally

From the portable folder or a built checkout, with Node 22+ and Go 1.23+:

~~~sh
node try.mjs
node try.mjs escape review/escape/cache
node try.mjs date PORT 1e21
~~~

The first command reproduces a cache bug, writes a Go regression test and verifies the bundled repair. The second exits 1 on purpose. From a source checkout the CLI gives the full output:

~~~sh
node dist/rewa-cli.js review --suite escape --candidate review/escape/cache
node dist/rewa-cli.js review --suite date --candidate PORT --challenge private.json --json
~~~

## Unicode checks

The escape sequence pool includes composed and decomposed accents, an emoji variation selector and a joined emoji. Zero anchor and random budgets can remove this coverage. Use `--challenge review/escape/unicode.json` to require seven additional table cases and two explicit sequences. The comparison preserves the original Unicode code points, including combining marks and NUL. For example `✈️` and `✈` have distinct encodings even when they look similar.

## What one review runs

| Phase | Processes | What it catches |
| --- | --- | --- |
| Table | 2, each with every pinned row and reviewer row | Wrong value, class or message on one input |
| Anchor sessions | 1 fresh process per value | A,A,A,A from the first call, then A,B,A, A,A,B, A,A,B,A, A,B,B,A, A,B,C,A and A,B,C,A,B,C windows around that value |
| Short sessions | 1 fresh process per A,A,B pair, while the session budget lasts | A wrong third call after a repeated pair at process start |
| Required sequences | 1 fresh process each, never truncated | Any history the reviewer lists in the challenge file |
| Warm stream | 2, each running all anchor and required sessions back to back plus seeded random calls | State that leaks across sessions, counters that fire after many calls, order effects |

Defaults: seed 20261219, 12000 calls across anchor sessions, 160 fresh processes, 512 random calls, 300 reduction runs. Change them with `--seed`, `--budget`, `--sessions`, `--random-calls` and `--shrink-runs` (MCP: `seed`, `budget`, `sessions`, `randomCalls`, `shrinkRuns`). The result lists `coverage` and `limits`, including how many ordered value pairs the anchor sessions reached. On the escape suite every pair is reached. On the date suite, with 87 distinct values, the defaults reach 1305 of 7482 ordered pairs.

A state bug that needs a history longer or different from this schedule can still pass. Put that history in the challenge file as a required sequence.

## Failing sequences and regression tests

For the shortest table difference, or else the earliest sequence miss, REWA keeps the failing final call and its wrong result fixed and removes earlier calls with delta debugging (ddmin). It then tries shorter values for the remaining calls. Every attempt starts a fresh process. The reduced sequence is replayed twice and checked against the pinned oracle. `sequence.reduction.stop` is `1-minimal` when no single call can be removed, or `budget` when the run limit stopped the search. This is a local minimum, never a claim about the shortest possible counterexample.

The Go test `rewa_regression_test.go` is written next to the receipt. REWA compiles it against a copy of the candidate and emits it only if it fails there (`regressionCheck: "fails on this candidate"`). It checks every call of the sequence against the pinned oracle and needs nothing from REWA. Copy it into the package directory inside your Go module; a bare flat directory needs a `go.mod` first:

~~~sh
cp runs/review-ID/rewa_regression_test.go path/to/your/port/
cd path/to/your/port
go mod init port        # only if the directory is not inside a module yet
go test -count=1 -run '^TestREWASequence$' .
~~~

Check the output for `--- FAIL: TestREWASequence`: `go test` also exits 1 when it cannot build. REWA never writes into the candidate. Review ignores `*_test.go`, `go.mod` and `go.sum` beside the package, so you can keep the test there and review again. The date test sets `time.Local` to UTC, like the runner. A candidate that changes `time.Local` itself fails review but can pass this test, because the test overrides the zone; `regressionCheck` then says the test was not emitted.

## Challenge files

A challenge file is either an array of rows or an object with `cases` and `sequences`.

~~~json
{
  "cases": [{"op": "escape", "value": "ZZ<&"}],
  "sequences": [[{"op": "escape", "value": "abc"}, {"op": "escape", "value": "abc"}, {"op": "escape", "value": ""}]]
}
~~~

Every row has exactly `op` and `value`, both strings. Date accepts `format` (milliseconds or `invalid`), `float` (number, `nan`, `inf`, `-inf`), `datetime` (integer milliseconds within ±8.64e15) and `string`. Escape accepts `escape` with up to 1024 UTF-16 code units and no lone surrogates. Limits: 256 cases, 64 sequences of 1 to 256 calls, 4096 sequence calls, 256 KiB. Any other field, row or operation is a usage error (exit 2). Reviewer rows join the table and the sequence plan; required sequences always run in full. A witness may reveal a private input, so use synthetic data.

## Output, side effects and exit codes

The runner sends observations through a file, so stdout and stderr belong to the candidate. The suites expect pure functions, so any output on either stream fails the review as `side-effect`, and so does output beyond the 1 MiB capture limit and any goroutine still running after the last call: in a real program that background work would keep running and could print or change state later. For Go, the second table run and the second warm run wait 500 ms before exiting to capture delayed output. The runner pins `time.Local` to UTC before the candidate initializes, because Go on Windows ignores `TZ`. A panic recovered inside a call is compared as `["", "rewa:panic", message]`. Output that is not valid UTF-8 is reported as hex with class `rewa:invalid-utf8` instead of being replaced. A process that crashes outright fails as `candidate-crash`.

| Exit | Decision | `failure.kind` | Next action |
| --- | --- | --- | --- |
| 0 | passed | none | Inspect `coverage` and `limits`. Re-run with the printed verify command before merge. |
| 1 | failed | behavioral-mismatch, side-effect, candidate-crash | Read `witness` or `sequence`, run the emitted test, fix, review again. |
| 2 | usage | invalid-input, unsupported-candidate, output-inside-candidate | Fix the arguments, the challenge file or the candidate layout. |
| 3 | incomplete | unsupported-construct, toolchain-unavailable, build-failure, candidate-timeout, oracle-failure, runner-failure, protocol-violation, untrusted-asset, permission-denied | Remove the construct, restore the toolchain or pinned package, or fix the build. Nothing was certified. |
| 4 | invalid | stale-evidence, candidate-changed | The receipt does not match the current files, inputs, settings or toolchain. Create new evidence. |

## Where output goes

CLI output defaults to `runs/` in the working directory. If that would fall inside the candidate, for example with `--candidate .`, output goes to `~/.rewa/runs` and the result says so. An explicit `--runs-dir` inside the candidate is refused. The JSON result carries `replayArgv`, the exact argument vector to recheck the receipt; agents should run it directly instead of parsing the printed shell line. On Windows, Windows PowerShell 5.1 drops double quotes inside native arguments, so when an argument contains `"` the result adds `replayNote`: use PowerShell 7.3+ or `replayArgv`. When a receipt is invalid, `next.verifyAgain` and `next.newReview` are listed separately: a new review creates new evidence and never confirms the old receipt.

## Coding agent

Run one of these commands **from the built checkout** with a temporary host profile. It registers a local Node process and enables gated writes and execution for this server.

```sh
codex mcp add rewa-beta -- node dist/mcp/main.js --approve
claude mcp add rewa-beta -- node dist/mcp/main.js --approve
```

For Windows PowerShell use the corresponding `.cmd` launcher. If the host starts elsewhere, set its working directory to the project and use the absolute entry path. Without `--approve` the server refuses review. MCP receipts go under the per-user `.twinport/runs` directory. Unknown argument fields are rejected, so a misspelt `challenge` cannot silently narrow a review. `status: "ok"` only means the tool ran; read `decision` and `exitCode`. The result includes `replay`, the arguments that recheck the same receipt.

> Port the UTC calendar date caller to Go in port/. Check its public behavior against date-fns. Use review with suite date and candidate port. Show me the input and both outcomes. Fix the smallest mismatch and call review again with the returned replay arguments. Explain which callers are still outside scope.

| Step | Tool arguments or action | Expected decision |
| --- | --- | --- |
| 1 | `{"suite":"date","candidate":"port","input":"invalid"}` on the bundled bad port | failed, four differences |
| 2 | Ask the agent to fix the message and repeat step 1 | passed |
| 3 | Send the `replay.arguments` from step 2 | passed, `verified` is true |
| 4 | Change `input` to `-86400001` and omit `verify` | passed, 1969-12-30 |
| 5 | Append a space to the candidate and repeat step 3 | invalid |

To remove the registration, use `codex mcp remove rewa-beta` or `claude mcp remove rewa-beta`, then restart the host. Host inference and billing depend on your account.

## Reviewer's check

Use an independent trusted installation in CI, outside the candidate's control:

```sh
node dist/rewa-cli.js review --suite date --candidate review/date/good --challenge review/more.json --json
```

The v5 receipt binds the candidate files, pinned contract, oracle and runner, the reviewer rows and sequences, the full schedule and its settings, the effects policy, Node, the target toolchain and the engine files, plus a digest of every observation. It is unsigned. Verification recomputes everything from trusted package bytes and the current candidate. Older receipts need the build that issued them. A receipt cannot establish authorship or detect every hardcoded answer: a candidate can still special-case the entire known schedule. Keep additional cases private until review.

## Scope

| Suite | Source | API | Observations |
| --- | --- | --- | --- |
| date | [date-fns](https://github.com/date-fns/date-fns/blob/a9739fb3e5384a810e90d7376446f6d84ecc5029/pkgs/core/src/format/index.ts#L368-L371) | IsValid(any) bool, Format(float64) (string, string, string) | 118 range and 27 year rows overlap. Eight UTC calendar checks use yyyy-MM-dd. Invalid Date crosses as NaN. Return value, error class and message compared exactly. |
| integer | [Integer oracle](integer/oracle.cjs) | calculate(string) → string | Signed 64-bit inputs and exact decimal output. Rust, Cargo and Python only. |
| escape | [Lodash](escape/README.md) | Escape(string) string for Go, escape for Rust and Python | Eight fixed string cases and a single apostrophe. No JavaScript coercion. |

For Go, a pass covers the reviewer's GOOS/GOARCH, which the receipt binds through the Go version string: `int` size, floating-point fusion (FMA on arm64) and similar details may differ on other platforms, so review on each platform you ship. A candidate is a flat directory of production `.go` files in package `port`. The `go.mod` of its module, beside the package or the nearest one above it, sets the language version review builds with (for example loop variables before 1.22, `panic(nil)` before 1.21). Review parses it with `go mod edit -json` and binds it into the candidate digest; a file Go cannot parse, `godebug` lines and go versions below 1.18 (a missing go line means 1.16) are refused. Files named for an OS or architecture (`x_windows.go`, `x_amd64.go`) are refused, because another platform would build a different package. Allowed direct imports are time, math, fmt, strings and strconv. Before the build, review refuses with `incomplete`/`unsupported-construct` anything whose effect depends on scheduling or the host: `go` statements, channels, `select`, timers (`time.AfterFunc`, `NewTimer`, `NewTicker`, `Tick`, `After`), stdin reads (`fmt.Scan`, `Scanln`, `Scanf`) and dot imports. `time.Local` is a UTC zone named `Local` before the candidate package initializes, as on a host set to UTC, so package-level values that capture the zone see UTC too. That leaves stdout, stderr and timing as side channels; REWA captures the first two, and as a second line of defence fails any run that leaves a goroutine behind. The runner copies files to a temporary directory, disables Go downloads and cgo, and limits child runtime. It does not isolate the operating system, network or filesystem. Use a disposable machine for untrusted changes. No evidence covers other formats, locales, concurrency, I/O, transactions or services.

The earlier `check`, `verify`, `project` and Relate graph use their contract and traces. A review receipt cannot close an older graph obligation.

## Add an adapter

1. Start from the [escape contract](escape/contract.json). Pin source provenance, license, caller, required observations, effects and sequence policy before writing the port.
2. Build a self-contained oracle and compare it to upstream tests. From source, run `node scripts/review/rebuild-escape.mjs --check` or `node scripts/review/rebuild-date.mjs`. Check hashes and inspect the diff. Preserve license notices.
3. Add a runner like [main.go](escape/main.go) that reads calls from stdin, recovers panics per call and writes observations to `REWA_OBSERVATIONS`. Add a matching candidate and a one-change negative control.
4. Extend the suite selector, reviewed hashes, input validation and regression test generator in `src/rewa/review.ts`, the CLI and the MCP schema. Run `npm run build` and `npm test -- tests/rewa tests/mcp`. Test a wrong class, a missing oracle, a stale receipt, a state bug and a fresh input. Require another reviewer to approve any changed expectation.

Adapters are compiled into the trusted package. No arbitrary plugin is loaded during review.
