<div align="center">

<img src="https://raw.githubusercontent.com/ducvuathuduc/twinport/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/assets/readme/logo.png" alt="REWA pixel mark in pink and purple on a dark rounded tile" width="104">

# REWA: Rewrite Anything

**Check a rewrite against the original, and keep the test that shows what broke.**

Your coding agent writes the port. REWA runs the original and the port on the same calls, in fresh and long-running processes, reduces any difference to a short sequence and hands you a Go test that fails without REWA installed.

[![GitHub stars](https://img.shields.io/github/stars/ducvuathuduc/twinport?style=flat-square&logo=github)](https://github.com/ducvuathuduc/twinport)
[![Node.js runtime](https://img.shields.io/badge/node-22%2B-417346?style=flat-square)](#quickstart)
[![MIT license](https://img.shields.io/badge/license-MIT-bb9cff?style=flat-square)](LICENSE)
[![Follow on X](https://img.shields.io/badge/X-%40vtech_studio-202020?style=flat-square)](https://x.com/vtech_studio)

<p>English · <a href="README.vi.md">Tiếng Việt</a></p>

<a href="#quickstart"><img alt="Get started" src="https://img.shields.io/badge/Get%20started-ff80d9?style=for-the-badge" height="40"></a> <a href="docs/README.md"><img alt="Docs" src="https://img.shields.io/badge/Docs-bb9cff?style=for-the-badge" height="40"></a> <a href="bench/fixed-candidates/README.md"><img alt="Benchmark" src="https://img.shields.io/badge/Benchmark-16151c?style=for-the-badge" height="40"></a>

<br />

<img src="review/brand.svg" alt="REWA · Rewrite Anything. A repeated call returned raw HTML instead of escaped text." width="900" />

<sub>Node 22+ and Go 1.23+ · <code>node try.mjs</code> in the portable folder</sub>

</div>

## What REWA catches

A Go port of Lodash `escape` matches all 9 rows of the original table. Call it twice with the same HTML and its cache returns the raw input:

~~~text
REWA   FAILED
9/9 table rows matched
Failing sequence   2 calls, reduced from 2 (1-minimal)
Calls      ["<b>A&B</b>","<b>A&B</b>"]
Expected   ["&lt;b&gt;A&amp;B&lt;/b&gt;","",""]
Actual     ["<b>A&B</b>","",""]
Go regression test   runs/review-…/rewa_regression_test.go   (fails on this candidate)
~~~

The same review would fail a port that is wrong only on its third repeat, only on the first two calls of a process, only after call 37, or only when it prints to stderr. Each of those passed earlier REWA builds. A correct port passes, and the receipt lets a reviewer rerun the whole check on the exact files before merge.

## Quickstart

In the **portable folder** or a built checkout, run

~~~sh
node try.mjs
~~~

It needs no package install, account, key or network. It reproduces the cache bug above, writes the Go test under `runs/`, then verifies the bundled repair. From a source checkout, install and build first (`npm ci` needs the npm registry once):

~~~sh
npm ci
npm run build
node dist/rewa-cli.js review --suite escape --candidate review/escape/cache
~~~

## Use with your agent

From the built checkout, register the local server with a temporary host profile. `--approve` lets this server build and run code.

~~~sh
codex mcp add rewa-beta -- node dist/mcp/main.js --approve
claude mcp add rewa-beta -- node dist/mcp/main.js --approve
~~~

Then ask, for example:

> Port the UTC calendar date caller to Go in port/. Use REWA review with suite date and candidate port. Show me the failing calls and both outcomes, fix the smallest mismatch and call review again with the returned replay arguments.

`status: "ok"` only means the tool ran. Read `decision` and `exitCode`. [Agent setup and the MCP walkthrough](review/README.md#coding-agent)

<details>
<summary>Published MCP package · earlier tools only</summary>

The npm release `rewa-mcp@0.1.0` predates review, project and handoff. These commands register it without execution approval:

~~~sh
codex mcp add rewa -- npx -y rewa-mcp@0.1.0
claude mcp add rewa -- npx -y rewa-mcp@0.1.0
~~~

</details>

## Review your own Go port

Put the port in a flat directory as package `port`, then run

~~~sh
node dist/rewa-cli.js review --suite date --candidate path/to/port --challenge private.json --json
~~~

The challenge file holds inputs the agent never saw, and can list call sequences that must run in full. Exit codes: 0 passed, 1 failed, 2 usage, 3 incomplete, 4 invalid evidence. Copy the emitted test into your package and run `go test -count=1 -run '^TestREWASequence$' .` to reproduce without REWA. To check several owner-pinned contracts at once, use [`rewa project`](docs/project.md).

## How REWA works

1. **Pin** the source: a bundled oracle, its digest, the public caller and the observations that must match.
2. **Build** the candidate in a temporary copy, with downloads and cgo off and only stdout and stderr left as side channels.
3. **Compare** return value, error class, message and output on the table, on fresh-process sessions, on reviewer sequences and on a long warm stream, then reduce the first difference.
4. **Verify** by rerunning everything from the receipt on the files you are about to merge.

## What is supported

| Capability | Level | Where |
| --- | --- | --- |
| Go port of Lodash `escape` and of date-fns `format`/`isValid` (UTC) | Beta, tested | `review` in CLI, MCP, portable |
| Fresh-process and warm-stream sequences, reviewer sequences, ddmin reduction, native Go test | Beta, tested | `review` |
| Receipts bound to files, inputs, schedule and toolchain | Beta, tested | `review --verify`, MCP `verify` |
| Owner-pinned project manifest over several contracts, independent rerun of every pass | Beta, tested | `project` in CLI and MCP |
| TypeScript → Go contracts from recorded traces | Beta | `check`, `verify` |
| Reconstructed C# `Charge` rule → Go preview | Preview, always unverified | `handoff` |
| TypeScript or Python → Go, JavaScript or Python → TypeScript parity engine | Earlier release | `twinport` CLI and MCP |
| Rust targets, runtime upgrades, whole repositories | Research, not supported | [Roadmap](docs/roadmap.md) |

The published release lists 9<!--@mcp-tools-count--> MCP tools; this build adds `review`, `handoff` and `project` for 12. The earlier parity engine recorded parity on 13<!--@live-pairs-total-parity--> of 14<!--@live-pairs-total-attempted--> units across four language pairs. The host catalog has 37<!--@homepage-catalog-skills--> skills and 6<!--@homepage-catalog-subagents--> subagents.

## Evidence

On 31 fixed escape candidates (25 wrong, 6 correct), REWA caught 22 wrong ones and failed no correct one; the two earlier builds caught 11 and 5. A random script with the same call budget in fresh processes also caught 22, and Go Anything v0.4.2 caught 22 when fed REWA's schedule and 7 with the table alone. [Method, ledger and every result](bench/fixed-candidates/README.md). The schedule finds these bugs; REWA's measured additions are the reduced sequence, the native test that fails on the candidate and the replayable receipt. The earlier contract and graph workflow is in the [original film](https://github.com/ducvuathuduc/twinport/releases/download/rewa-relate-2026/REWA.mp4).

### date-fns isValid: catch a Go port that passed its own tests

<a href="https://github.com/ducvuathuduc/twinport/blob/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/evidence/pairs/ts-go/isValid/legacy-port-caught/README.md"><img src="https://raw.githubusercontent.com/ducvuathuduc/twinport/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/assets/readme/caught.png" alt="Left, go test output for a Go port of isValid: 5 of 5 of its own tests pass. Right, the gate on the same port: 118 cases replayed, 10 divergences, each a large float where the original returns false and the port returns true." width="540" /></a>

The legacy Go port passed 5<!--@gif-run-mxendsfx-d594f5-tests-passed-->/5<!--@gif-run-mxendsfx-d594f5-tests-total--> of its own tests and missed 10 of 118 recorded inputs. [Read the case study](examples/review-history.md#range)

### date-fns isValid: a port that matched one trace still misses year 1

<a href="https://github.com/ducvuathuduc/twinport/blob/5f15ae9222a44d8387e40a01f5101986a94c4d77/examples/date-fns-isvalid/README.md"><img src="https://raw.githubusercontent.com/ducvuathuduc/twinport/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/assets/readme/isvalid-parity.png" alt="Left, the agent reports that StepFun step-5 wrote the Go port in one LLM call and found 0 divergences in 126 cases; the port checks that a timestamp is within 8640000000000000. Right, the gate output: verdict parity, 126 case runs replayed with zero divergences." width="540" /></a>

The next fix passed the range trace and rejected a valid date in year 1. [Read the case study](examples/review-history.md#year)

### Relate store: from the caller format to the failing case

<a href="https://github.com/ducvuathuduc/twinport/blob/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/assets/readme/relate-path.svg"><img src="https://raw.githubusercontent.com/ducvuathuduc/twinport/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/assets/readme/relate-path.svg" alt="A terminal reading the Relate store read-only in a new process. For caller format, callee isValid at format/index.ts line 370, the corrected port is at parity with 0 of 118 divergences, and the legacy port failed with 10 of 118, including 1e21 where the source returns false and the target true." width="540" /></a>

The graph points to a missing caller check; review tests a narrow version of that call. [Read the case study](examples/review-history.md#caller)

### Benchmark: Codex with and without Twinport

<a href="https://github.com/ducvuathuduc/twinport/blob/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/evidence/bench/benchmark-table.md"><img src="https://raw.githubusercontent.com/ducvuathuduc/twinport/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/assets/readme/benchmark.png" alt="Bar chart for 12 held-out tasks. Codex with Twinport reached parity on 7 of 12 runs, Codex alone on 4 of 12. The final ports still had 610 divergent observations with Twinport and 1191 without." width="540" /></a>

In an earlier study, Codex ported 12<!--@benchmark.toolkit.total.n--> functions. With Twinport it matched 7<!--@benchmark.toolkit.total.parity-count--> and left 610<!--@benchmark.toolkit.total.escaped-divergences--> differences. Alone it matched 4<!--@benchmark.baseline.total.parity-count--> and left 1191<!--@benchmark.baseline.total.escaped-divergences-->. The sample is small and predates review. [Read the case study](examples/review-history.md#benchmark)

## Documentation

[Documentation map](docs/README.md) · [Review a Go port](review/README.md) · [Project verification](docs/project.md) · [Architecture and trust model](docs/architecture.md) · [Benchmark plan](docs/benchmark-plan.md) · [Roadmap](docs/roadmap.md) · [Legacy CLI](docs/legacy/migration-agent.md)

## Limitations

- A pass covers the listed inputs, sequences and caller only. It is not behavioral equivalence and not approval of the whole project.
- Two bundled suites. Other languages run through the earlier parity engine or not at all.
- A candidate that hardcodes the public table passes unless the reviewer supplies other inputs.
- State bugs that need a longer or different history than the schedule can pass; `coverage` and `limits` say what ran.
- Concurrency, timers, stdin reads and the `time.Local` variable make a review incomplete; they are not evaluated.
- Review isolates files, environment and processes, not the operating system or network. Run untrusted code on a disposable machine.
- Receipts are unsigned. Verification reruns the check; it does not prove who wrote the code.

## Contributing

[Add an adapter](review/README.md#add-an-adapter) with a passing port, a failing control and a state bug. [Report a reproducible difference](https://github.com/ducvuathuduc/twinport/issues). See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). Each bundled source keeps its upstream license.
