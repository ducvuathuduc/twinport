# Architecture and trust model

REWA has two verification paths that share receipts, exit codes and the CLI/MCP front ends. Review compares a Go, Rust or Python candidate with a pinned bundled oracle. Check, verify and project compare a candidate with a recorded trace under a reviewed contract. Neither path calls a model.

Rust and Python support escape and integer. The Cargo adapter builds a selected Rust library with local and checksum-checked vendored dependencies in a temporary directory. The adapters in `src/rewa/escape-targets.ts` and `src/rewa/cargo.ts` share the planner, oracle, reducer and verifier with Go. They execute trusted user code with the user’s OS permissions.

## Modules

| Responsibility | Files |
| --- | --- |
| Entry points | `src/rewa-cli.ts` (REWA commands), `src/toolkit-cli.ts` (twinport dispatcher), `src/mcp/main.ts`, `src/mcp/rewa-mcp.ts`, `src/mcp/tools.ts` |
| Review engine | `src/rewa/review.ts` (suites, runner protocol, comparison, receipts, regression test), `src/rewa/sequence.ts` (schedule planner, PRNG, ddmin) |
| Pinned review assets | `review/<suite>/contract.json`, `oracle.cjs`, `main.go`, with SHA-256 pins in `review.ts` |
| Contract engine | `src/rewa/contract.ts`, `check.ts`, `verify.ts`, `classify.ts`, `status.ts`, `digest.ts`, `canonical.ts` |
| Project verification | `src/rewa/project.ts`, `src/toolkit-cli/commands/project.ts`, MCP `project` in `src/mcp/tools.ts` |
| Handoff preview | `src/rewa/handoff.ts`, `examples/recovered/` |
| Parity engine (earlier release) | `src/engine/`, `src/adapters/` (pairs ts-go, py-go, js-ts, py-ts), `harness/` |
| Graph and retrieval | `src/rewa/graph/` (facts, next obligation, Relate store, TypeScript call graph) |
| Host integration | `templates/`, `src/catalog/`, generated `plugins/`, `skills/rewa-review/` |
| Benchmarks | `src/bench/` (paid harness, approval gates), `bench/fixed-candidates/` (offline), `examples/*-pilot/` |

## Review data flow

1. Load the suite and refuse it unless contract, oracle and runner match their pins.
2. Validate inputs and the challenge file. Snapshot the candidate, including nested Rust modules and the lockfile for Cargo. Refuse output inside the candidate.
3. Plan the schedule from the seed and settings: table, anchor sessions, short sessions, required sequences, warm stream. Bind the receipt to the schedule digest, settings, effects policy, toolchain and engine digest.
4. Build the snapshot with Go, standalone rustc or Cargo, or compile the Python source for syntax checks.
5. Run the oracle once per session with a fresh module instance. Run the candidate once per session in a fresh process; the table and warm stream twice.
6. Compare every call; record stdout, stderr, leftover files and crashes as effects.
7. Reduce the first difference with ddmin, confirm, run the native reproduction against the candidate copy before emitting it.
8. Re-snapshot the candidate, pins and challenge. Write the receipt, or compare with the given receipt.

## Trust model

| Party | Trusted for | Not trusted for |
| --- | --- | --- |
| REWA package (engine, pins, oracles, runners) | Producing observations and decisions | Proving its own correctness; keep an independent installation for CI |
| Reviewer | Choosing suite, challenge file, settings and the manifest digest | — |
| Candidate author or agent | Nothing | Receipts, test files, schedules or claims it supplies |
| Receipt | A record to recompute against | A signature or proof of authorship |

The candidate runs with the current user's operating-system permissions. Review limits the child environment and process time. Only Go review restricts imports and disables module downloads and cgo. Rust and Python code can access local resources with the user’s permissions. It does not provide an operating-system sandbox. Run untrusted candidates in a disposable machine without credentials.

The MCP server rejects unknown argument fields, strips approval-like fields, confines candidate and challenge reads to its working directory and receipt reads to its runs directory, refuses review unless started with `--approve`, and appends every call to a hash-chained session audit log.

## Language and capability matrix

| Pair | Source analysis | Build | Unit replay | Caller replay | Stateful replay | Project | Upgrade | Readiness |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| JavaScript (bundled oracle) → Go, review suites | Pinned | Yes | Yes | Public caller | Yes | Via contracts | No | Beta |
| TypeScript → Go, contract engine | Node adapter | Yes | Yes | Traces | Session obligations not yet | `project` | No | Beta |
| Python → Go, JavaScript → TypeScript, Python → TypeScript | Adapters | Yes | Yes | Traces | No | No | No | Earlier release |
| Lodash escape or exact integers → Rust or Python | Pinned | Single file | Yes | escape or calculate | Yes | No | No | Experimental |
| JS → Rust library | Pinned | Frozen Cargo, one selected member | Yes | escape or calculate | Yes | No | No | Experimental |
| C# reconstruction → Go | Narrow grammar | Fixture | Fixture | No | No | No | No | Preview |

## Exit codes

0 passed, 1 failed, 2 usage, 3 incomplete, 4 invalid evidence. The JSON result names the reason in `failure.kind`. MCP `status: "ok"` means the tool ran, not that the candidate passed.
