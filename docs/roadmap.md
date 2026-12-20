# Roadmap

Each item states the user problem, the hypothesis, how it could be refuted and what it needs. Nothing here is a supported feature until its acceptance check passes.

## Before a public release

| Item | Acceptance | Status |
| --- | --- | --- |
| Clean install of the packed tarball on Windows and Linux, CLI and MCP from the tarball | `npm pack`, install in an empty folder, `rewa review --example bad` exits 1, `rewa-mcp` lists 12 tools | Local archive checked. CI results pending |
| Package name and version decision (`rewa-mcp` beta vs a new name) | Owner decision | Open |
| One external maintainer runs the quickstart from the README alone | First result in under two minutes with runtimes present | Not run |

## 7 days

- First-run experience: measure time to the first failing sequence on a clean machine. Refuted if more than half of new users cannot reach it without help.
- Host check with an isolated profile for Codex, Claude Code, Kiro and Cursor, protocol only, no inference.
- Maintainer study design: same PR, with and without the reduced test. Needs owner approval to contact anyone.

## 30 days

- **Session obligations in the contract engine** (Requirement 16.1). Problem: stateful bugs between calls of a TypeScript module. Hypothesis: the review schedule carries over to traces. Refuted if seeded state bugs in the es-toolkit and date-fns examples are not caught at equal budget.
- **Agent repair benchmark** (Benchmark 3 in [the plan](benchmark-plan.md)): does the reduced test raise first-attempt correct fixes? Needs a model budget.
- **Pilot** on six Dev repositories with preregistered gates.

## Upgrade mode (Requirement 17), design

Three configurations per input: A the original artifact on the old runtime, B the same artifact on the new runtime, C the rebuilt candidate on the new runtime. A vs B gives runtime-induced differences, B vs C code-induced differences. An approved delta has approver, date, scope (obligations and an input predicate), the expected observation and the contract version that introduced it, and is recorded before the run. A difference outside every approved delta fails with `unapproved-delta`. A delta added after seeing a result is a new contract version and needs a new run.

Needs two runtimes of the same language on one machine (for example two Go or Node versions) and a fixture artifact. No end-to-end slice has run yet; this machine has one Go and one Node version.

## 90 days

- Expand to 24 Dev repositories when the Pilot gate passes.
- Multi-module verification with shared dependencies and cycles grouped into one step.
- Extend the explicit-member Cargo pilot to inherited workspace dependencies and richer feature combinations only with isolated build controls and independently verified provenance. The Archil results show build failures that take down whole five-function packs.
- CI enforcement for pull requests should use reviewer-controlled binaries and manifests. The repository workflow currently checks the build, tests, example ports and package.

## Long term

Whole-project migration, more adapters, runtime and framework upgrades, service-level checks with recorded stand-ins, reconstruction from real evidence, and a reusable store of verified migration knowledge. Each needs its own oracle and independent verification before it is claimed.
