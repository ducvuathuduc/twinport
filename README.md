<div align="center">

<img src="docs/assets/readme/logo.png" alt="REWA pixel mark in pink and purple on a dark rounded tile" width="200">

# REWA: Rewrite Anything

**REWA finds wrong answers your agent’s tests miss, and Relate shows which callers to check next.**

REWA replays recorded inputs from the original on the port and hands your agent the failing case, the expected and actual answer, and a one-line replay command. In the date-fns example, the local Relate graph connects callers, call sites, ports, checks and failing inputs. No server, no API key, no model call.

[![GitHub stars](https://img.shields.io/github/stars/ducvuathuduc/twinport?style=flat-square&logo=github)](https://github.com/ducvuathuduc/twinport)
[![Node.js runtime](https://img.shields.io/badge/node-22%2B-417346?style=flat-square)](#setup-and-run)
[![MIT license](https://img.shields.io/badge/license-MIT-bb9cff?style=flat-square)](LICENSE)
[![Follow on X](https://img.shields.io/badge/X-%40vtech_studio-202020?style=flat-square)](https://x.com/vtech_studio)

<p>English · <a href="README.vi.md">Tiếng Việt</a> · <a href="https://x.com/vtech_studio">@vtech_studio</a></p>

<a href="#setup-and-run"><img alt="Get started" src="https://img.shields.io/badge/Get%20started-ff80d9?style=for-the-badge" height="40"></a> <a href="https://preview.twinport.pages.dev/"><img alt="Docs" src="https://img.shields.io/badge/Docs-bb9cff?style=for-the-badge" height="40"></a> <a href="docs/evidence/bench/benchmark-table.md"><img alt="Benchmark" src="https://img.shields.io/badge/Benchmark-16151c?style=for-the-badge" height="40"></a>

<br />

<img src="docs/assets/readme/hero.png" alt="Two windows on a pink and blue background. Left, a coding agent asked to port date-fns isValid to Go answers that the port was blocked: it passes 5 of 5 of its own Go tests, but 10 of 118 replayed cases differ, and for 1e21 the TypeScript original returns false while the Go port returns true. Right, the gate output: verdict failed, 10 divergences, exit code 1." width="1000" />

<sub>The Twinport gate, the engine REWA builds on, checking a Go port of date-fns <code>isValid</code>. Output from Twinport run <code>cli-20261209-013720-5ba510</code>.</sub>

</div>

## Use case

Coding agents now write whole migrations. The port builds, its tests pass, and it still returns a different answer for an input nobody wrote a test for. The question a reviewer actually has is relational: **which callers depend on the code that changed, which of their behaviors were checked against the original, and what is still unproven?** That answer lives in the connections between callers, functions, ports, checks and failing inputs, which is exactly what REWA keeps in Relate.

REWA answers three questions about a TypeScript to Go port: which caller still needs a test, what failed on this candidate, and whether CI should accept this exact revision.

- **`rewa check`** runs every required behavior of a contract on the candidate and prints the status, one failing case per group and the command that replays it.
- **`rewa verify`** recomputes the digests of the contract, source, candidate, traces and toolchain, then reruns the required checks itself before it accepts a pass.
- **`rewa graph next`** opens the committed Relate store read-only and ranks the open behaviors reachable from a caller, with the case to replay first.

The bug REWA exists for: a port that passes the tests written with it and still answers differently. A Go port of date-fns `isValid` passed 5<!--@gif-run-mxendsfx-d594f5-tests-passed-->/5<!--@gif-run-mxendsfx-d594f5-tests-total--> of its own tests and failed 10 of 118 cases of `range.trace`. The corrected port matched 118 of 118 on `range.trace` and 26 of 27 on `year-0001.trace`: it rejects the valid date 0001-01-01. The two traces overlap. A hand edit of that port matches 118 of 118 and 27 of 27, and the contract is still incomplete, because the public caller `format` throws an exception no trace records yet.

The published release demonstrates a [TypeScript-to-Go function contract](examples/date-fns-isvalid/README.md). The local beta checks the contracts and entry points named in a project manifest.

### Try the beta locally

**Installed the beta tarball?** Run `rewa project --help`. In a trusted workspace with your own manifest, run `rewa project --manifest project.json --sha256 <reviewer-approved-digest> --json`. Get the digest from the owner. A project returns 0 only after all required checks pass independent replay. Exit 1 means a mismatch, 2 an input error, 3 incomplete coverage and 4 invalid evidence.

**Trying the examples?** Use the matching beta source archive or checkout. The npm package includes the CLI and MCP server. The example files and scripts below live in the source tree. Use Node.js 22+, Git and Go 1.23+. If Go is installed outside PATH, set `GO_BIN` to its executable and make it available to your MCP host.

~~~bash
npm ci
npm run rewa:demo
npm run rewa:project
~~~

The project example checks the required behavior in a pinned date-fns manifest. The repaired port passes the two recorded `isValid` checks. Expect exit 3 (`INCOMPLETE`) because `FORMAT-THROW-001` lacks a trace from the source. To compare a broken caller with its repair, run `node examples/second/smoke.mjs` after building. [Project verification](docs/project.md)

## How it uses Relate

- **Mode:** single file (`examples/date-fns-isvalid/rewa.rl`, 84 KB), embedded in-process through the npm package `@relate/relate` 1.6.0. No server, no account, no API key.
- **Why this mode:** the review evidence has to travel with the code. One committed file means anyone can clone the repo, reopen exactly the reviewed snapshot read-only and rerun the same Cypher; `git diff` shows when the evidence changed. In-memory would vanish when the CLI exits, and a directory store adds nothing for one snapshot per example.
- **What the graph models:** 35 nodes and 46 edges linking the code, the port and the proof:

```
(:SourceUnit)-[:CALLS {kind, file, line, commit, current, seeded}]->(:SourceUnit)
(:SourceUnit)-[:PORTED_AS]->(:Port)-[:CHECKED_BY]->(:ParityGate)
(:ParityGate)-[:REPLAYED]->(:Trace)
(:ParityGate)-[:FOUND]->(:Witness {input, expected, actual, traceLine})
(:ParityGate)-[:ISSUED]->(:Receipt {candidateSha256})
(:Contract)-[:REQUIRES]->(:Obligation)-[:COVERS]->(:SourceUnit)
```

What the graph answers:

| Question a reviewer asks | How Relate answers it |
|---|---|
| What does caller `format` still need before I merge? | `graph next` walks `CALLS*0..3` from the caller to every `Obligation`, joins the current `Port`'s `ParityGate` and `Witness`, and ranks: replay the failing case first, then the caller behavior with no oracle |
| One failing input was found. Who else is hit? | One reverse traversal from the `Witness` returns **8 callers** of `isValid` on verified static edges, and leaves out the seeded `intlFormat` edge and the stale `formatISO` edge ([query](#explore-the-graph)) |
| Is this edge real, guessed or out of date? | Every `CALLS` edge carries `kind`, `file`, `line`, `commit`, `current` and `seeded`, so a guessed or stale edge is answered as unverified or only with `--history`, never silently trusted |
| Which receipt proves this exact revision? | `Port` → `CHECKED_BY` → `ParityGate` → `ISSUED` → `Receipt` ties each pass to the candidate's SHA-256; `verify` rejects a one-byte edit |

Every answer prints the Cypher it ran, and reopening the store and answering takes about 0.4 s.

![From caller to replay and missing caller check](docs/assets/readme/caller-evidence.svg)

<a id="get-started"></a>

## Setup and run

### Connect your coding agent

Use Node.js 22+ and your agent CLI. Run **one** command in your project to load `rewa-mcp` from npm. To pin the release documented here, use `rewa-mcp@0.1.0` in the same command.

**Claude Code** on macOS / Linux

```bash
claude mcp add rewa -- npx -y rewa-mcp --approve
```

**Codex** on macOS / Linux

```bash
codex mcp add rewa -- npx -y rewa-mcp --approve
```

<details>
<summary>Windows PowerShell</summary>

**Claude Code**

```bash
claude.cmd mcp add rewa -- cmd /c npx -y rewa-mcp --approve
```

**Codex**

```bash
codex.cmd mcp add rewa -- cmd /c npx -y rewa-mcp --approve
```

</details>

`claude mcp list` should show `rewa … ✓ Connected`. `--approve` lets the server write traces and reports under `~/.twinport/runs`; it never writes into your source checkout. Without it, record, replay, fuzz and gate cannot write their outputs.

Open a new chat and ask “Use REWA to list the supported language pairs.” For a TypeScript project with `src/slug.ts#slugify` and Go installed, try this prompt:

> Use REWA to port `src/slug.ts#slugify` to Go. Call `plan` with pair `typescript->go`. Write the port in `./rewa-port`. Use `module twinport-port` in `go.mod`, `package port` and export `Slugify`. Call `fuzz` with that `portDir` and fix the port until the verdict is `parity`.

The agent gets the verdict, the divergence count and a Parity_Report with every input where the Go port answers differently. Tested on Linux from an empty folder: a correct `slugify` port reached `parity` on 56 fuzzed cases, and a port that only trimmed trailing hyphens failed with 44 divergences in that run. Counts depend on the implementation and seed. The video uses seed 42 and shows 31 divergences before the fix. Supported pairs: `typescript->go`, `python->go`, `javascript->typescript`, `python->typescript`, one function at a time.

[Watch the 80-second demo](https://github.com/ducvuathuduc/twinport/releases/download/rewa-relate-2026/REWA.mp4) · [Illustrated quickstart](https://preview.twinport.pages.dev/) · [Step-by-step evidence](examples/date-fns-isvalid/README.md)

### Optional local Relate walkthrough

Use this separate example to query the date-fns graph and replay its recorded cases. Skip it if you only want the agent tools.

**Prerequisites:** [Node.js](https://nodejs.org/) 22+, Git, and [Go](https://go.dev/dl/) 1.23+ on your `PATH` (`brew install go` on macOS). No API key, no model call, no database server.

**1. Install** (macOS / Linux):

```bash
git clone --branch feat/rewa-release https://github.com/ducvuathuduc/twinport.git rewa
cd rewa
npm ci
```

**2. First result: ask the Relate store what caller `format` still needs** (builds the CLI on first run):

```bash
npm run build
node dist/rewa-cli.js graph next --caller format
```

```
1. ISVALID-YEAR1-001 failed (divergence) required · via pkgs/core/src/format/index.ts:370 (static)
   witness ...: input datetime ms=-62135596800000 (0001-01-01T00:00:00.000Z)  expected true  actual false  year-0001.trace:6
   replay: node dist/rewa-cli.js check ... --only ISVALID-YEAR1-001
2. FORMAT-THROW-001 incomplete (missing-oracle) required public · covers the caller itself
```

**3. Full walkthrough: 8 steps with exit codes checked** (clones the pinned date-fns source into `vendor/`):

```bash
npm run rewa:demo
```

| Step | What runs | Exit |
|---|---|---|
| 1 | `graph next --caller format`: the year-0001 failure first, the caller's untested exception second | 0 |
| 2 | `check` the legacy Go port (passed its own five tests): **10 of 118** replayed cases differ | 1 |
| 3 | `check` the corrected port: 118/118 on the range trace, still fails at 0001-01-01 | 1 |
| 4 | the printed replay command, unchanged: the same failing case | 1 |
| 5 | `check` the repaired port on the two `isValid` behaviors: 145/145 pass | 0 |
| 6 | the same repair against the whole contract: `format`'s exception has no oracle yet | 3 |
| 7 | `verify` the step 5 receipt against the whole contract | 3 |
| 8 | `verify` the same receipt after a one-byte edit: rejected | 4 |

Exit codes are `0` for success, `1` for failure, `2` for a usage error, `3` for an incomplete check and `4` for an invalid receipt. Everything is written to `runs/demo-<time>/manifest.json`. Without Go, the Relate query and the receipt checks still run (5 steps) and the Go replays are skipped.

<details>
<summary>Windows (PowerShell 7)</summary>

```powershell
git clone --branch feat/rewa-release https://github.com/ducvuathuduc/twinport.git rewa
npm.cmd --prefix ./rewa ci
npm.cmd --prefix ./rewa run rewa:demo
```

</details>

## Where the data lives

**Persistent Relate store: [`examples/date-fns-isvalid/rewa.rl`](examples/date-fns-isvalid/rewa.rl)** (single file, committed). Open it read-only with any Cypher:

```bash
node dist/rewa-cli.js graph query --cypher "MATCH (a)-[r]->(b) RETURN labels(a)[0] AS from, type(r) AS rel, labels(b)[0] AS to, count(*) AS n ORDER BY n DESC"
```

Beside it: the [contract](examples/date-fns-isvalid/rewa.contract.json), the recorded traces ([range](examples/date-fns-isvalid/range.trace), [year 0001](examples/date-fns-isvalid/year-0001.trace)), the three Go [ports](examples/date-fns-isvalid/ports), the committed check [evidence](examples/date-fns-isvalid/evidence) and a [flat JSON export](examples/date-fns-isvalid/rewa.flat.json) of the same facts. `npm run rewa:example` rebuilds the store from these inputs. A second, smaller store from the research lookup is [`examples/relate-lookup/impact.rl`](examples/relate-lookup/impact.rl).

| Checklist item | Where |
|---|---|
| Use case, and what connects to what | [Use case](#use-case), [How it uses Relate](#how-it-uses-relate) |
| Setup and use | [Setup and run](#setup-and-run) |
| GitHub topic `relate` | `relate` is set on this repository, with the recommended companion topic |
| Persistent Relate store | `examples/date-fns-isvalid/rewa.rl` |
| Relate actually running | `graph next`, `graph query` and step 1 of `npm run rewa:demo` open the store in a new process |
| Demo video | [REWA.mp4](https://github.com/ducvuathuduc/twinport/releases/download/rewa-relate-2026/REWA.mp4) |
| Reused code and AI use | [DISCLOSURE.md](DISCLOSURE.md) |

## Showcases

![Function and package-consumer results for escape-html](docs/assets/readme/package-consumer.svg)

In a separate JavaScript-to-TypeScript pilot, the function passed all recorded cases. Installing the package exposed a broken CommonJS export. A one-line wrapper restored direct calls while preserving the compiled implementation bytes. The installation checks used an independent consumer. [Reproduce the pilot](examples/package-boundary/README.md) · [Recorded measurements](examples/package-boundary/evidence.json)

Each card links the trace, report or store behind it.

### date-fns isValid: catch a Go port that passed its own tests

<a href="docs/evidence/pairs/ts-go/isValid/legacy-port-caught/README.md"><img src="docs/assets/readme/caught.png" alt="Left, go test output for a Go port of isValid: 5 of 5 of its own tests pass. Right, the gate on the same port: 118 cases replayed, 10 divergences, each a large float where the original returns false and the port returns true." width="800" /></a>

The Go port passed all 5 Go tests written with it. Replaying the 118 cases of `range.trace` found 10 wrong answers, all timestamps outside the JavaScript date range. `rewa check` reports them as one group under ISVALID-RANGE-001. [Read the case study](docs/evidence/pairs/ts-go/isValid/legacy-port-caught/README.md)

### date-fns isValid: a port that matched one trace still misses year 1

<a href="examples/date-fns-isvalid/README.md"><img src="docs/assets/readme/isvalid-parity.png" alt="Left, the agent reports that StepFun step-5 wrote the Go port in one LLM call and found 0 divergences in 126 cases; the port checks that a timestamp is within 8640000000000000. Right, the gate output: verdict parity, 126 case runs replayed with zero divergences." width="800" /></a>

The corrected port matched 118 of 118 cases on `range.trace`. On `year-0001.trace` it matched 26 of 27: Go decodes 0001-01-01 to the zero `time.Time`, and the port's `IsZero` guard rejects it. The contract keeps the two traces as separate behaviors, so a pass on one never stands for the other. The image shows an earlier Twinport port of the same function. [Read the case study](examples/date-fns-isvalid/README.md)

### Relate store: from the caller format to the failing case

<a href="docs/assets/readme/relate-path.svg"><img src="docs/assets/readme/relate-path.svg" alt="A terminal reading the Relate store read-only in a new process. For caller format, callee isValid at format/index.ts line 370, the corrected port is at parity with 0 of 118 divergences, and the legacy port failed with 10 of 118, including 1e21 where the source returns false and the target true." width="800" /></a>

`graph next --caller format` follows the static call at `format/index.ts:370` to `isValid`, returns the year 0001 Witness to replay on the corrected port, and names the caller's own `RangeError` as a behavior with no Oracle yet. The image shows the earlier research store; the example store adds the contract, its behaviors and the receipts. [Read the case study](examples/date-fns-isvalid/README.md)

### Benchmark: Codex with and without Twinport

<a href="docs/evidence/bench/benchmark-table.md"><img src="docs/assets/readme/benchmark.png" alt="Bar chart for 12 held-out tasks. Codex with Twinport reached parity on 7 of 12 runs, Codex alone on 4 of 12. The final ports still had 610 divergent observations with Twinport and 1191 without." width="800" /></a>

Codex ran 12<!--@benchmark.toolkit.total.n--> held-out functions once alone and once with Twinport. With Twinport it reached parity on 7<!--@benchmark.toolkit.total.parity-count--> against 4<!--@benchmark.baseline.total.parity-count-->, at 79.5% more estimated cost. Only 3 tasks differ between the arms, so this is no proof of an advantage (exact McNemar p = 0.25). The 610<!--@benchmark.toolkit.total.escaped-divergences--> divergent observations (against 1191<!--@benchmark.baseline.total.escaped-divergences-->) cover 295 distinct task and argument pairs, most of them invocation failures or numeric tags. Whether either breaks a caller depends on the contract. This benchmark measured Twinport, not REWA. [Read the case study](docs/evidence/bench/benchmark-table.md)

## How REWA works

1. **A contract names what must not change.** Each required behavior gets an ID, the inputs it covers and the trace its expected answers come from. A behavior without a trace stays `incomplete`, never `passed`.
2. **Your agent writes the rewrite.** REWA never generates the code in this mode.
3. **REWA checks the candidate.** It replays each trace on the candidate, sorts every difference into a wrong answer, a call it could not make, a type tag or an error mapping, and returns one case per group with its replay command. A type difference is excused only when the numbers are equal and the policy hides the tag, and a contract whose exclusions cover every input is `incomplete`. Both were false passes before `0155971`; [two CLI regression tests](tests/rewa/false-pass.regression.test.ts) keep them out.
4. **Your CI accepts only a verified receipt.** `rewa verify` recomputes every digest from its own inputs and reruns the required checks before it returns 0, so a receipt from an edited or older candidate exits 4.

## Explore the graph

- **Mode**: embedded, single file, [`examples/date-fns-isvalid/rewa.rl`](examples/date-fns-isvalid/rewa.rl) through the `@relate/relate` 1.6.0 Node binding. Every query opens it read-only from a new process.
- **Why this mode**: a judge or a CI job can copy one file, reopen it and rerun the printed Cypher. Nothing runs as a server.
- **What the graph models**: `SourceUnit` nodes linked by `CALLS` edges with kind (static, inferred), commit, extractor, file, line and `current`. A `Contract` `REQUIRES` each `Obligation`, which `COVERS` a unit. Each `Port` is `CHECKED_BY` one `ParityGate` per behavior, which `REPLAYED` a `Trace`, `FOUND` its `Witness` cases and `ISSUED` a `Receipt`.
- **Where the data lives**: the 8 static CALLS edges come from the TypeScript compiler API over the pinned date-fns source. Two seeded control edges are labelled `seeded`. The gates come from the committed check results in `examples/date-fns-isvalid/evidence/`. `npm run rewa:example` rebuilds it all: 35 nodes and 46 edges.

**Blast radius in one query.** A divergence found once is a lesson for every function that shares the dependency. From each failing `Witness` on the current port, walk back up to three verified `CALLS` hops to every affected caller:

```bash
node dist/rewa-cli.js graph query --cypher "MATCH (p:Port {current:true})-[:CHECKED_BY]->(g:ParityGate)-[:FOUND]->(w:Witness) MATCH (o:Obligation {id: g.obligation})-[:COVERS]->(u:SourceUnit) MATCH (caller:SourceUnit)-[c:CALLS*1..3]->(u) WHERE all(r IN c WHERE r.current = true AND coalesce(r.seeded,false) = false) RETURN g.obligation AS failing, w.traceLine AS line, collect(DISTINCT split(caller.id,'#')[1]) AS affected_callers"
```

```json
[{ "failing": "ISVALID-YEAR1-001", "line": 6,
   "affected_callers": ["differenceInBusinessDays", "format", "formatISO9075", "formatRFC3339",
                        "formatRFC7231", "formatRelative", "isMatch", "lightFormat"] }]
```

The year-0001 bug in a Go port of `isValid` reaches 8 exported date-fns functions. The seeded `intlFormat` edge and the stale `formatISO` edge stay out because their edge properties say so, not because someone deleted them.

**Same answer without the graph, as a safety net.** The same facts are exported to [`rewa.flat.json`](examples/date-fns-isvalid/rewa.flat.json), and `--backend flat` must return the same `graph next` answers. The test suite checks that both backends agree, so the graph never invents an answer the evidence does not hold:

```bash
node dist/rewa-cli.js graph next --caller format --backend flat
node examples/relate-lookup/relate-smoke.cjs compare examples/relate-lookup/impact.rl
```

## What you can rewrite

| Scope | State |
|---|---|
| TypeScript to Go function, checked against a contract with `check`, `verify` and `graph next` | Runs today, on the date-fns `isValid` example |
| Python to Go, JavaScript to TypeScript, Python to TypeScript functions | The Twinport replay and gate run; `check` loads the pair but has no committed contract example |
| A caller's own exception, such as `format` throwing `RangeError` for an Invalid Date | Shown as `incomplete`: the wire format cannot encode an Invalid Date yet |
| Module with state, CLI with file effects, service with transactions and events | Roadmap |
| Upgrades with owner-approved changes, such as Java 9 to 23 | Roadmap. `check` rejects a contract with Deltas |

In the historical Twinport runs with StepFun step-5, the engine recorded parity for 13<!--@live-pairs-total-parity--> of 14<!--@live-pairs-total-attempted--> units across the four pairs. A new language pair joins the contract checks when its adapters pass a probe suite: source against source matches, and every planted wrong port is caught.

## Also in the box

- **Engine commands.** `rewa record`, `replay`, `fuzz`, `gate`, `port` and `audit verify` run each engine step on its own.
- **An MCP server.** `rewa-mcp` gives any MCP client the engine steps as 9<!--@mcp-tools-count--> tools ([tool list](docs/evidence/mcp/tools-list-2026-12-09.json)). The REWA commands are not MCP tools yet.
- **Plugins for Claude Code, Codex and Cursor.** They ship 37<!--@homepage-catalog-skills--> Skills and 6<!--@homepage-catalog-subagents--> Subagents for the engine steps.
- **A benchmark harness.** It runs an agent on a [task set](bench/task-set.json) with and without the toolkit and scores the final ports on held-out cases.

## Roadmap

Next: module and CLI checks, followed by platform upgrades. The current release checks functions.

## Questions

`check`, `verify` and `graph` make no network call and no model call. `rewa port` is the one command that calls a model: it sends the unit's source to StepFun `step-5` when `STEPFUN_API_KEY` is set, and to Superlinked SIE when `SIE_API_KEY` is set. Set keys in your shell or in the ignored `.env` file. Ask anything else in [GitHub issues](https://github.com/ducvuathuduc/twinport/issues).

## Documentation

- [The date-fns example](examples/date-fns-isvalid/README.md): the contract, every file's provenance and the expected results.
- [Contract schema](schemas/rewa.contract-1.json) and [receipt schema](schemas/rewa.receipt-1.json).
- [Supported language pairs](site/docs-src/language-pairs.md), [replay engine](site/docs-src/parity-engine.md) and [historical benchmark](docs/evidence/bench/benchmark-table.md).

Report vulnerabilities through [SECURITY.md](SECURITY.md).

## Community

- **[GitHub issues](https://github.com/ducvuathuduc/twinport/issues)**: report a bug, or ask for a language pair.
- **[Pull requests](https://github.com/ducvuathuduc/twinport/pulls)**: share a rewrite you checked, with its receipt.

## Contributing

[Open an issue](https://github.com/ducvuathuduc/twinport/issues) or [send a pull request](https://github.com/ducvuathuduc/twinport/pulls). See [CONTRIBUTING.md](CONTRIBUTING.md) for the rules on published numbers and the [Code of Conduct](CODE_OF_CONDUCT.md). You need Node.js 22 or later.

```bash
npm ci
npm run build && npm run build:scripts
npm run checks           # typecheck, tests, secret scan, README, evidence and catalog checks
```

## License

[MIT](LICENSE)

Relate, Neo4j, date-fns, escape-html, inflection, Superlinked, StepFun, Go, Claude Code, Codex and Cursor are names of their owners. They appear here only to describe what REWA uses or supports. This project is not affiliated with or endorsed by any of them.
