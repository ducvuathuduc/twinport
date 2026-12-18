<div align="center">

<img src="https://raw.githubusercontent.com/ducvuathuduc/twinport/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/assets/readme/logo.png" alt="REWA pixel mark in pink and purple on a dark rounded tile" width="104">

# REWA: Rewrite Anything

**REWA shows which input breaks a Go port before you merge it.**

The port throws the right error with the wrong message. REWA runs both versions, shows the difference and checks the repair on the exact files you plan to merge.

[![GitHub stars](https://img.shields.io/github/stars/ducvuathuduc/twinport?style=flat-square&logo=github)](https://github.com/ducvuathuduc/twinport)
[![Node.js runtime](https://img.shields.io/badge/node-22%2B-417346?style=flat-square)](#setup-and-run)
[![MIT license](https://img.shields.io/badge/license-MIT-bb9cff?style=flat-square)](LICENSE)
[![Follow on X](https://img.shields.io/badge/X-%40vtech_studio-202020?style=flat-square)](https://x.com/vtech_studio)

<p>English · <a href="README.vi.md">Tiếng Việt</a> · <a href="https://x.com/vtech_studio">@vtech_studio</a></p>

<a href="#get-started"><img alt="Get started" src="https://img.shields.io/badge/Get%20started-ff80d9?style=for-the-badge" height="40"></a> <a href="review/README.md"><img alt="Docs" src="https://img.shields.io/badge/Docs-bb9cff?style=for-the-badge" height="40"></a> <a href="https://github.com/ducvuathuduc/twinport/blob/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/evidence/bench/benchmark-table.md"><img alt="Benchmark" src="https://img.shields.io/badge/Benchmark-16151c?style=for-the-badge" height="40"></a>

<br />

<img src="review/date/result.svg" alt="Go returned Invalid date. The original date-fns caller returned Invalid time value. Changing the message fixed the three differences." width="900" />

<sub>UTC date formatting in the local beta. Run the example below with Node 22+ and Go 1.23+.</sub>

</div>

## Use case

Your coding agent ported a date formatter. A consumer expects `RangeError("Invalid time value")` and receives `RangeError("Invalid date")`. The beta finds three mismatches in 153 observations. Fixing the message makes all 153 match. Inputs overlap.

## How it uses Relate

The original graph links callers to checks and recorded failures. The beta runs the caller separately from that historical snapshot.

<a id="get-started"></a>

## Setup and run

Use Node.js 22+ and Go 1.23+ on PATH. From a beta source checkout, run

```sh
npm ci
npm run build
node dist/rewa-cli.js review --example bad
node dist/rewa-cli.js review --example good --input 1e21
```

The first review exits 1 on purpose. The second adds your input and exits 0. Copy the printed command to verify the receipt by rebuilding the port.

With the local beta tarball, use an empty directory and run these commands. Windows PowerShell users can use npm.cmd and npx.cmd.

```sh
npm install ./rewa-mcp-0.2.0-beta.1.tgz
node -e "require('node:fs').cpSync('node_modules/rewa-mcp/review/date/bad','port',{recursive:true,errorOnExist:true,force:false})"
npx --no-install rewa review --candidate port
```

On Windows PowerShell, use the following steps after the expected failure. Edit only the error text in the new copy and run the check again.

```powershell
(Get-Content -Raw port/format.go).Replace('"Invalid date"', '"Invalid time value"') | Set-Content -Encoding ascii -NoNewline port/format.go
$result = npx.cmd --no-install rewa review --candidate port --input 1e21 --json | ConvertFrom-Json
$result.decision
npx.cmd --no-install rewa review --candidate port --input 1e21 --verify $result.receipt
```

On macOS or Linux, make the same single-line edit in `port/format.go` and repeat the command. Try `--suite escape --example bad` for a second caller.

[Review your own files and connect an agent](review/README.md) · [Tiếng Việt](README.vi.md)

The public package still supplies the earlier tools. These commands register that version without write approval. Choose one.

```sh
codex mcp add rewa -- npx -y rewa-mcp@0.1.0
claude mcp add rewa -- npx -y rewa-mcp@0.1.0
```

The new `review` tool requires the beta. Add `--approve` at server startup to permit gated writes and execution in a trusted checkout.

## Where the data lives

CLI receipts go under `runs/`. MCP keeps its existing `~/.twinport/runs` directory. Replay runs locally without a model or key. Use an isolated machine for untrusted code.

## Showcases

<details>
<summary>Four examples from earlier releases</summary>

### date-fns isValid: catch a Go port that passed its own tests

<a href="https://github.com/ducvuathuduc/twinport/blob/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/evidence/pairs/ts-go/isValid/legacy-port-caught/README.md"><img src="https://raw.githubusercontent.com/ducvuathuduc/twinport/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/assets/readme/caught.png" alt="Left, go test output for a Go port of isValid: 5 of 5 of its own tests pass. Right, the gate on the same port: 118 cases replayed, 10 divergences, each a large float where the original returns false and the port returns true." width="540" /></a>

The legacy Go port passed 5<!--@gif-run-mxendsfx-d594f5-tests-passed-->/5<!--@gif-run-mxendsfx-d594f5-tests-total--> of its own tests and missed 10 of 118 recorded inputs. [Read the case study](examples/review-history.md#range)

### date-fns isValid: a port that matched one trace still misses year 1

<a href="https://github.com/ducvuathuduc/twinport/blob/5f15ae9222a44d8387e40a01f5101986a94c4d77/examples/date-fns-isvalid/README.md"><img src="https://raw.githubusercontent.com/ducvuathuduc/twinport/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/assets/readme/isvalid-parity.png" alt="Left, the agent reports that StepFun step-5 wrote the Go port in one LLM call and found 0 divergences in 126 cases; the port checks that a timestamp is within 8640000000000000. Right, the gate output: verdict parity, 126 case runs replayed with zero divergences." width="540" /></a>

The next fix passed the range trace and rejected a valid date in year 1. [Read the case study](examples/review-history.md#year)

### Relate store: from the caller format to the failing case

<a href="https://github.com/ducvuathuduc/twinport/blob/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/assets/readme/relate-path.svg"><img src="https://raw.githubusercontent.com/ducvuathuduc/twinport/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/assets/readme/relate-path.svg" alt="A terminal reading the Relate store read-only in a new process. For caller format, callee isValid at format/index.ts line 370, the corrected port is at parity with 0 of 118 divergences, and the legacy port failed with 10 of 118, including 1e21 where the source returns false and the target true." width="540" /></a>

The original graph points to a missing caller check. The beta tests a narrow version of that call. [Read the case study](examples/review-history.md#caller)

### Benchmark: Codex with and without Twinport

<a href="https://github.com/ducvuathuduc/twinport/blob/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/evidence/bench/benchmark-table.md"><img src="https://raw.githubusercontent.com/ducvuathuduc/twinport/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/assets/readme/benchmark.png" alt="Bar chart for 12 held-out tasks. Codex with Twinport reached parity on 7 of 12 runs, Codex alone on 4 of 12. The final ports still had 610 divergent observations with Twinport and 1191 without." width="540" /></a>

In a historical study, Codex ported 12<!--@benchmark.toolkit.total.n--> functions. With Twinport it matched 7<!--@benchmark.toolkit.total.parity-count--> and left 610<!--@benchmark.toolkit.total.escaped-divergences--> differences. Alone it matched 4<!--@benchmark.baseline.total.parity-count--> and left 1191<!--@benchmark.baseline.total.escaped-divergences-->. This small sample predates the beta. [Read the case study](examples/review-history.md#benchmark)

</details>

## How REWA works

1. **Select** a public call and a pinned source bundle.
2. **Build** the candidate in a temporary directory.
3. **Compare** the return value, error class and message across two runs.
4. **Verify** the files and repeat the comparison before merge.

## Explore the graph

Run `npm run rewa:demo` from source to reproduce the [earlier contract](https://github.com/ducvuathuduc/twinport/blob/5f15ae9222a44d8387e40a01f5101986a94c4d77/examples/date-fns-isvalid/README.md). It needs Git and a network connection. Its missing oracle remains visible in the [original film](https://github.com/ducvuathuduc/twinport/releases/download/rewa-relate-2026/REWA.mp4).

## What you can rewrite

The beta checks two bounded Go ports. See [inputs and limits](review/README.md). The earlier engine recorded parity on 13<!--@live-pairs-total-parity--> of 14<!--@live-pairs-total-attempted--> units across four language pairs.

## Also in the box

The public release listed 9<!--@mcp-tools-count--> MCP tools. The beta adds `review`. The older catalog includes 37<!--@homepage-catalog-skills--> skills and 6<!--@homepage-catalog-subagents--> subagents.

## Roadmap

Expand to more callers after each adapter passes independent checks. Rust and runtime upgrades remain research.

## Questions

**Is it safe to merge?** A pass covers the chosen observations. Review remaining callers, dependencies and side effects separately.

## Documentation

[Commands and evidence](review/README.md) · [Historical benchmark](https://github.com/ducvuathuduc/twinport/blob/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/evidence/bench/benchmark-table.md)

## Community

[Report a reproducible difference](https://github.com/ducvuathuduc/twinport/issues).

## Contributing

[Add an adapter](review/README.md#add-an-adapter) with a passing port and a failing control.

## License

[MIT](LICENSE). Each bundled source keeps its upstream license.
