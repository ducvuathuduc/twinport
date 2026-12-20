<div align="center">

<img src="https://raw.githubusercontent.com/ducvuathuduc/twinport/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/assets/readme/logo.png" alt="REWA pixel mark in pink and purple on a dark rounded tile" width="104">

# REWA: Rewrite Anything

**REWA checks your agent’s rewrite against the original and shows a failing example when the results differ.**

Run `npx -y ./rewa-mcp-0.2.0-beta.1.tgz setup` from the beta package folder. Choose your agent, confirm the changes and restart it.

[![GitHub stars](https://img.shields.io/github/stars/ducvuathuduc/twinport?style=flat-square&logo=github)](https://github.com/ducvuathuduc/twinport)
[![Node.js runtime](https://img.shields.io/badge/node-22%2B-417346?style=flat-square)](#quickstart)
[![MIT license](https://img.shields.io/badge/license-MIT-bb9cff?style=flat-square)](LICENSE)
[![Follow on X](https://img.shields.io/badge/X-%40vtech_studio-202020?style=flat-square)](https://x.com/vtech_studio)

<p>English · <a href="README.vi.md">Tiếng Việt</a></p>

<a href="#quickstart"><img alt="Get started" src="https://img.shields.io/badge/Get%20started-ff80d9?style=for-the-badge" height="40"></a> <a href="docs/README.md"><img alt="Docs" src="https://img.shields.io/badge/Docs-bb9cff?style=for-the-badge" height="40"></a> <a href="bench/fixed-candidates/README.md"><img alt="Benchmark" src="https://img.shields.io/badge/Benchmark-16151c?style=for-the-badge" height="40"></a>

<br />

<img src="review/brand.svg" alt="REWA · Rewrite Anything. A repeated call returned raw HTML instead of escaped text." width="900" />

<sub>Node 22+ · CLI, MCP and agent skill · Go, Rust and Python</sub>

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

A receipt binds the files, toolchain and call schedule. A pass covers the calls that ran. A later call or an unseen input may still fail.

## Quickstart

With Node 22+ installed, open a terminal in the folder containing the beta package and run

~~~sh
npx -y ./rewa-mcp-0.2.0-beta.1.tgz setup
~~~

Choose your agent, review the changes and confirm. Restart the agent and ask it in your own words.

> Use REWA to port Lodash escape to Go. Check what happens if I call it twice with the same HTML. Keep the working version.

[Agent guide](docs/agents.md)

<details>
<summary>Build locally or run the example without an agent</summary>


Use Node 22+ and the runtime for your target. From a source checkout, run:

~~~sh
npm ci
npm run build
npm pack
npx -y ./rewa-mcp-0.2.0-beta.1.tgz demo
node dist/rewa-cli.js review --suite escape --target rust --example bad
~~~

For a multi-module Rust example, use `node dist/rewa-cli.js review --suite integer --target cargo --example bad`. Both examples should exit 1. Change `bad` to `good`, run it again and use the printed command to verify the receipt. Replace `rust` with `python` or `go` to use another target. The demo runs a failing test, then checks the corrected code. For the standalone Go walkthrough from a checkout, run `node try.mjs`.

> [!IMPORTANT]
> The new commands are in the local beta. If you have the tarball, run `npm install ./rewa-mcp-0.2.0-beta.1.tgz` in a fresh project, then `npx --no-install rewa review --suite escape --target rust --example good`.

</details>

<details>
<summary>Advanced usage for reviewers and agent developers</summary>

### Keep a better repair

From the built checkout, give each line of development a separate store outside the candidate directory.

~~~sh
node dist/rewa-cli.js guard accept review/date/good --store ../date-guard
node dist/rewa-cli.js guard accept review/date/bad --store ../date-guard
~~~

The second command should exit 1. Read `best.path` to recover the retained source. Acceptance means the candidate met the store's policy and did not regress. Inspect the scores before shipping. The first buildable candidate can still have behavioral failures. Use `--held-out` for a private challenge and `--protect` to pin an owner-controlled file from the first run onward.

## Use with your agent

Preview changes with `rewa setup --agent all --dry-run`. Choose one host with `rewa setup --agent codex`, for example. See [agent checks and limitations](docs/agents.md) before changing your configuration.

Pick your host. Run one registration command from the trusted project where the tarball is installed. Use an absolute server path if the host starts elsewhere.

> [!WARNING]
> `--approve` enables local code execution. Only review trusted ports. REWA does not provide an operating-system sandbox.

~~~sh
codex mcp add rewa-beta -- node node_modules/rewa-mcp/dist/mcp/rewa-mcp.js --approve
claude mcp add rewa-beta -- node node_modules/rewa-mcp/dist/mcp/rewa-mcp.js --approve
~~~

Use the [review skill](skills/rewa-review/SKILL.md) or ask your agent:

> Port Lodash escape to Rust in port/port.rs. Call review with suite escape, target rust and candidate port. Show the failing calls, fix the port, then rerun and verify the new receipt.

Read `decision` and `exitCode` even when MCP reports `status: "ok"`. [Setup and walkthrough](review/README.md#coding-agent)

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

The challenge file holds inputs the agent never saw, and can list call sequences that must run in full. Exit codes: passed 0, failed 1, usage 2, incomplete 3, invalid evidence 4. Copy the emitted test into your package and run `go test -count=1 -run '^TestREWASequence$' .` to reproduce without REWA. To check several owner-pinned contracts at once, use [`rewa project`](docs/project.md).

</details>

## How REWA works

1. **Pin** the source: a bundled oracle, its digest, the public caller and the observations that must match.
2. **Build** the candidate in a temporary copy, with downloads and cgo off and only stdout and stderr left as side channels.
3. **Compare** return value, error class, message and output on the table, on fresh-process sessions, on reviewer sequences and on a long warm stream, then reduce the first difference.
4. **Verify** by replaying the receipt on the files you are about to merge.

## What is supported

| Capability | Level | Where |
| --- | --- | --- |
| Rust and Python ports of Lodash `escape` | Experimental, single file | [CLI and MCP](review/README.md#rust-and-python) |
| Go port of Lodash `escape` and of date-fns `format`/`isValid` (UTC) | Beta, tested | `review` in CLI, MCP, portable |
| Fresh-process and warm-stream sequences, reviewer sequences, ddmin reduction, native Go test | Beta, tested | `review` |
| Receipts bound to files, inputs, schedule and toolchain | Beta, tested | `review --verify`, MCP `verify` |
| Owner-pinned project manifest over several contracts, independent rerun of every pass | Beta, tested | `project` in CLI and MCP |
| TypeScript → Go contracts from recorded traces | Beta | `check`, `verify` |
| Reconstructed C# `Charge` rule → Go preview | Preview, unverified without original observations | `handoff` |
| TypeScript or Python → Go, JavaScript or Python → TypeScript parity engine | Earlier release | `twinport` CLI and MCP |
| Locked Rust libraries and workspaces | Explicit members, local paths and vendored crates | [Cargo guide](review/README.md#cargo-libraries) |
| Exact integer arithmetic | Rust, Cargo and Python | [Boundary checks](review/README.md#exact-integer-arithmetic) |
| Single-file Node upgrades | Two local Node versions, JSON input and result arrays | [Upgrade and handoff](docs/upgrade.md) |

The published release lists 9<!--@mcp-tools-count--> MCP tools; this build also provides `review`, `handoff`, `guard` and `project`. The earlier parity engine recorded parity on 13<!--@live-pairs-total-parity--> of 14<!--@live-pairs-total-attempted--> units across four language pairs. The host catalog has 37<!--@homepage-catalog-skills--> skills and 6<!--@homepage-catalog-subagents--> subagents.

## Evidence

On Windows the adaptive schedule caught 23/25 planted errors and accepted 6/6 controls, matching the full run with 111,200 scheduled calls instead of 122,512. [Run details](docs/benchmark-plan.md#adaptive-review)

| Integration | What ran | Scope |
| --- | --- | --- |
| Rust Anything | The unit gate passed 224/224 recorded cases. REWA found a repeated-call bug in the same Rust source. | [Recorded experiment](bench/upstream-compare/README.md) |
| Go Anything | Windows bridge ran. Recording failed to start Node. | [Engine coverage](docs/parity-with-upstream.md) |
| REA | Imported analysis evidence and compared a C# reconstruction with original and Go observations. | [Charge template](docs/upgrade.md) |

Repair Guard would have blocked 3 of 48 adjacent changes in a post-hoc analysis of stored Step 5 results. The available scores vary by attempt. [Replay limits](docs/benchmark-plan.md#repair-retention)

A paired Step 5 pilot on twelve JavaScript functions tied after one repair. Each workflow passed eight tasks. [Method and second-round results](docs/benchmark-plan.md#step-5-paired-pilot).

Use `npm run benchmark:agents` from the source checkout to replay ten frozen Rust translations against five original JS functions. [Benchmark protocol](docs/benchmark-plan.md#agent-written-ports).

Run `npm run benchmark` from a built checkout to compare [three targets](docs/benchmark-plan.md) on a shared set of seeded bugs. These examples measure detection, not how often agents make each mistake.

In the earlier Windows run on 31 fixed escape candidates (25 wrong, 6 correct), REWA caught 22 wrong ones and failed no correct one; the two earlier builds caught 11 and 5. A random script with the same call budget in fresh processes also caught 22, and Go Anything v0.4.2 caught 22 when fed REWA's schedule and 7 with the table alone. [Method, ledger and every result](bench/fixed-candidates/README.md). The schedule finds these bugs; REWA's measured additions are the reduced sequence, the native test that fails on the candidate and the replayable receipt. The earlier contract and graph workflow is in the [original film](https://github.com/ducvuathuduc/twinport/releases/download/rewa-relate-2026/REWA.mp4).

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
- The bundled review suites cover escape, date, integer operations and floating-point classifications. Whole-repository equivalence remains unverified.
- Guard checks for stubs, test edits, hard-coded answers and harness detection are heuristic. Use private challenges and inspect the code.
- State bugs that need a longer or different history than the schedule can pass; `coverage` and `limits` say what ran.
- Go review rejects concurrency, timers and stdin reads. The experimental Rust and Python runners rely on trusted, synchronous code.
- Review isolates files, environment and processes, not the operating system or network. Run untrusted code on a disposable machine.
- Receipts are unsigned. Verification reruns the check; it does not prove who wrote the code.

## Contributing

[Add an adapter](review/README.md#add-an-adapter) with a passing port, a failing control and a state bug. [Report a reproducible difference](https://github.com/ducvuathuduc/twinport/issues). See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). Each bundled source keeps its upstream license.
