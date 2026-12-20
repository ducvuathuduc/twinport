# Lane D · Adaptive review and Rust diagnostics

Review runs the table twice before executing sequence sessions. Go’s existing AST scan now keeps the full schedule for package variables, closures, initialization functions and use of the time package. A challenge, an explicit call or session budget, or `--schedule full` also keeps the full planner. A Go candidate with none of those signals gets a shorter schedule with up to 16 fresh sessions and 64 seeded random calls. The receipt binds the mode and generated schedule. The CLI replay command and MCP replay arguments preserve an explicit request.

Cargo build failures now include `failure.diagnostics` in CLI JSON and MCP results. The diagnostics carry compiler codes, severity, messages, source ranges and compiler suggestions when provided. Source ranges inside the scratch project are mapped to project-relative paths. The Windows Cargo fixture exercises a compiler error inside a selected workspace member’s dependency. [Cargo’s message format](https://doc.rust-lang.org/cargo/reference/external-tools.html#compiler-messages) and [rustc’s diagnostic format](https://doc.rust-lang.org/rustc/json.html#diagnostics) define the input.

The integer suite adds four signed 32-bit boundary inputs. A Cargo candidate that narrows an integer to 32 bits fails on `2147483648:0`, and its emitted Rust reproducer fails. The Rust and Cargo escape sequence pool adds `Hải Phòng` with a joined emoji. A standalone Rust candidate that drops low surrogates after UTF-16 encoding produces a wrong UTF-8 result and a failing Rust reproducer.

## Changes

- `src/rewa/review.ts`, `src/rewa/sequence.ts`, and `src/rewa/cargo.ts` implement scheduling, built-in probes and compiler feedback.
- `src/toolkit-cli/commands/review.ts` and `src/mcp/tools.ts` expose the explicit schedule request and preserve it in replay.
- `tests/rewa/adaptive-review.test.ts`, `tests/rewa/cargo-build.test.ts`, `tests/rewa/integer-review.test.ts`, `tests/rewa/unicode-ports.test.ts`, `tests/rewa/cli-paths.regression.test.ts`, and `tests/mcp/review-challenge.regression.test.ts` cover the new behavior.

## Checks

Windows x64, Node 22.23.5, Go 1.27.4, Cargo and rustc 1.100.1. The Rust toolchain was activated for the shell with `. "$HOME/tools/rewa-rust/Activate.ps1"`.

| Command | Exit | Result |
| --- | ---: | --- |
| `npm run build` | 0 | TypeScript compiled |
| `node node_modules/vitest/vitest.mjs run tests/rewa/adaptive-review.test.ts --maxWorkers 1 --minWorkers 1` | 1 then 0 | Reproduced the missing schedule selection and verified the fix |
| `node node_modules/vitest/vitest.mjs run tests/rewa/unicode-ports.test.ts tests/rewa/integer-review.test.ts tests/rewa/cargo-build.test.ts --maxWorkers 1 --minWorkers 1` | 0 | 49 passed, including the compiler, 32-bit and Unicode regressions reproduced individually with exit 1 |
| `node node_modules/vitest/vitest.mjs run tests/rewa/cli-paths.regression.test.ts tests/mcp/review-challenge.regression.test.ts -t 'explicit\|publishes challenge' --maxWorkers 1 --minWorkers 1` | 1 then 0 | All three selected tests passed after wiring both entry points |
| `git diff --check` | 0 | No whitespace errors |

A broader targeted process started during edits and used mixed snapshots. Its stateful and planner files passed all 32 tests. Its five integer and Unicode failures passed in the fresh 49-test run above.

## Paired fixed-candidate check

Ran `node bench/fixed-candidates/run.mjs <fresh-output-dir>` against `c5cb036` and against the implementation at `d7d125b`. Both commands exited 0. All 31 candidate IDs and verdicts matched in order. The parent commit in this run caught 23 wrong candidates, above the 22 recorded in older runs.

| Unified arm | Wrong caught | Correct passed | Incomplete | Calls | Summed review seconds | Whole script seconds |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Base | 23/25 | 6/6 | 0 | 122,512 | 247.250 | 329.520 |
| Adaptive | 23/25 | 6/6 | 0 | 111,200 | 229.494 | 307.689 |

Four candidates switched to the short schedule. Each went from 3,952 to 1,124 scheduled calls. The same two bugs escaped both arms, one triggered at call 5,000 and the other required an input absent from the benchmark. Concurrent development checks and a single ordered pair of runs limit what the wall-clock results establish. The call counts provide the direct measure of how much work was removed.

The original ledgers, summaries and provenance are in the local temporary output directories.

| Run | Directory under `%TEMP%` | Ledger SHA-256 |
| --- | --- | --- |
| Base | `rewa-lane-D-before-c5cb036` | `286cba2ed9b268b740564d135391149b8f29102d5a41f3341b14b356a10073b6` |
| Adaptive | `rewa-lane-D-after-dfad5e94-8f70-483d-8bfc-d49a164af770` | `3a3027d57483f6276bd8af5c9089d32f7a38e3bdd75c5d34f576c8d7280832c5` |

## Limits

The AST classifier is Go-only. Rust, Cargo and Python keep the full scheduler conservatively. The Rust integer caller accepts canonical signed integer pairs. NaN and negative zero need a separate floating-point caller contract and remain unverified by this lane. The string boundary supports Unicode scalar values and rejects lone UTF-16 surrogates. A short schedule still samples finite histories. Request the full schedule or supply required sequences for a known state transition. Full-suite verification belongs to integration.

