# Design Document: REWA (Rewrite Anything)

## Overview

**If there is time for one thing only:** ship `rewa check` + `rewa verify` + `rewa graph next` on the date-fns `isValid` port to Go. The check turns the Twinport gate into a Contract with named Obligations. It writes a Receipt that a changed byte invalidates. A committed Relate store then tells the agent which Obligation is still open at the public caller `format`. A judge checks it from a clean clone with no API key, in five commands (section 11.4). The direction changes if the blind ablation of section 7.7 shows that a flat JSON index finds the same regressions at the same context cost. In that case Relate stays the inspectable store of record and the demo artifact, and it does not become the default retrieval path. If the policy and adapter fixes of section 1.3 remove most measured "regressions", the next engineering day goes to oracles, before any agent tuning.

This document holds every design decision once. `requirements.md` holds the testable statements, and `tasks.md` holds the build order. Research notes stay in the conversation and in `docs/rewe-research/README.md` (the REWE brainstorm, untracked when this spec was written).

### Key decisions

| # | Decision | Why | Requirement |
|---|---|---|---|
| D1 | The deadline slice is one Port use case: TypeScript `isValid` to Go, checked by Contract, Receipt and graph query | It is the only path with verified artifacts end to end (section 1.2) | 24.4 |
| D2 | A Contract with Obligation IDs replaces "trace X passed" as the definition of done | 118/118 on one trace still missed 0001-01-01 (section 1.2, row C9) | 2, 5 |
| D3 | Status has three values, and `incomplete` never rolls up to `passed` | Twinport scored an empty or uncallable check as a number, not as missing evidence | 5 |
| D4 | The Receipt is bound to digests, and the Verifier is run by CI or the host, not by the agent | 24/24 runs exited 0 and only 7/12 toolkit ports were correct (C4) | 6 |
| D5 | `rewa check` runs on a known symbol without `plan` | 9/12 toolkit runs lost the MCP path at `plan` (C5) | 3 |
| D6 | Divergences are classified before an agent sees them | Of 610 toolkit divergences, 592 were invocation, type-tag or error-map cases (section 1.3) | 7 |
| D7 | Relate holds the evidence graph as one committed `.rl` file. A flat JSON index holds the same facts as a control | Judges can open the file. The only measured lookup was a tie (C12) | 10, 12 |
| D8 | CLI first. MCP and Skill wrap the same JSON schemas, and every MCP error carries the CLI argv | The CLI path worked when MCP did not (C5) | 4, 13 |
| D9 | At most three Skills | Toolkit runs read 2.4x the input tokens of baseline runs, even when the gate succeeded (C7) | 13.5 |
| D10 | The project-level benchmark is preregistered, and no paid run starts in this turn | Iteration 1 has 3 discordant pairs, which is too few for a claim (C3) | 18 to 21 |

## 1. Fact recovery

### 1.1 Checkout state

- Checkout: `C:\Users\dieut\Desktop\Money\inferathon-migration-agent`. Remote `origin` is `github.com/ducvuathuduc/inferathon-migration-agent.git`, which GitHub redirects to the public `ducvuathuduc/twinport` (MIT, created 2026-12-08T01:06Z, default branch `master`, topics `[]` on 2026-12-10).
- Commit: `af24bfb8f6f6d272e15c729c83abec14ecbd295c` ("merge tw/readme3", 2026-12-10T00:34+07:00), equal to `master`, `feat/twinport` and `tw/readme3`. Tag `v0.1.0`.
- Date of this recovery: 2026-12-10, 18:52 to 20:30 ICT (UTC+7).
- Working tree before this work: two edits to `.kiro/specs/polyglot-parity-toolkit/tasks.md` and `tasks.meta.json` that reset task markers. There is also the untracked folder `docs/rewe-research/` (the REWE brainstorm, `impact.rl`, `relate-smoke.cjs`, `year-0001.parity.json`). This work keeps all three as they were and commits none of them.
- Branch for this spec: `feat/rewa-specs`, created from `af24bfb`.
- Contest milestones that stay untouched: `feat/submission-upgrade` at `9860492` (the Infer-a-thon entry) and the worktree `gg-wt/legacy-9860492`.
- Open Kiro tasks in `polyglot-parity-toolkit`: checkpoints 2, 11, 14, 16, 19, 21, 24, 26, 29, 31 and 33, tasks 23.3, 23.5, 25.x, 27.7, 28.7, 30.6, 32.2, 32.5, 34.x and the whole P1 group 35. Group 35 (mutation, module batch, public benchmark) is planned, not delivered.
- Toolchains seen: Node `v22.23.5`, Go `go1.27.4 windows/amd64` at `~/.local/go/bin` (not on the shell `PATH`), Python 3.15.2. Hosts on `PATH`: `codex`, `claude`, `cursor-agent`, `codebuddy`, `opencode`. The Relate CLI is not installed. The Node binding `@relate/relate@1.6.0` is present in two scratch prefixes under `%TEMP%`.

### 1.2 Claims that change the design

Labels: **rerun** means the claim was checked again on 2026-12-10 with the command shown. **reported** means an earlier report states it and no artifact here reproduces it. **inferred** means an explanation drawn from evidence. **proposed** means work that has not been scored.

| ID | Claim | Scope | Evidence | Label | Decision affected |
|---|---|---|---|---|---|
| C1 | Test split: Codex alone 4/12 at parity, Codex + Twinport 7/12. Both arms built 12/12 | 12 functions, 1 run per arm, scorer `twinport-scorer/2`, toolkit `40cca41` | `docs/evidence/bench/run-records.jsonl` recomputed with Node: 4 both pass, 3 toolkit only, 0 baseline only, 5 both fail | rerun | README numbers (23.5) |
| C2 | Cost 4.4865 to 8.0512 USD (+79.5%). Agent seconds 5,844 to 7,862. USD per pass 1.1216 to 1.1502 | Same 24 runs, list prices of `bench/prices.json`, Team plan, so cost is estimated | Recomputed: the +3.5648 USD splits into 2.480 cached input, 0.684 uncached input and 0.401 output | rerun | D9, cost model (5.12) |
| C3 | Exact McNemar, two-sided, p = 0.25 | 3 discordant pairs, all favouring the toolkit | Binomial(3, 0.5): 2 × 0.125 | rerun | No claim of advantage (20.5) |
| C4 | Every run exited 0, so exit 0 is no proxy for correctness | 24/24 Test runs | `exitCode` field | rerun | D4 |
| C5 | MCP gate completed in 3/12 toolkit runs. In the other 9, `plan` failed: 4 by closed transport, 5 by timeout | Test split | Tool-call events parsed from the 12 toolkit transcripts | rerun | D5, D8 |
| C6 | Every toolkit failure is a Python-source task whose `plan` timed out. The 4 runs with a closed transport all passed without a gate | Test split | Same parse joined with `score.atParity` | rerun | Inference I1 below |
| C7 | Toolkit runs used about 2.4x the input tokens of baseline, about 3.6M against 1.5M per run. The ratio holds when the gate completed (0.767 USD per run) and when it did not (0.637 to 0.641 USD per run) | Test split | Grouped sums | rerun | D9 |
| C8 | `isValid` legacy port: 5/5 own Go tests, 10/118 divergences. `1e21` gives `false` in TypeScript and `true` in Go. The corrected port gives 0/118 on the same trace | date-fns `a9739fb`, trace digest `cbaa5c…` | `twinport gate` reran: exit 1 (10 divergences, 24.9 s), exit 0 (8.3 s) | rerun | Demo (11.4) |
| C9 | Adding `{"t":"datetime","v":{"ms":"-62135596800000"}}` (0001-01-01T00:00:00Z) breaks both corrected ports | 5 real + 22 generated cases | `twinport record --budget 0` gave digest `796b3541…`, then `gate` exit 1 with 1 divergence on the demo-video port and on the live-pairs port | rerun | D2, demo |
| C10 | `impact.rl` (40,960 bytes, SHA-256 `46d31110…`) reopens read-only and returns the legacy row `failed,118,10,1e21,false,true` and the corrected row `parity,118,0,null,null` | 17 nodes, 17 edges | `node docs/rewe-research/relate-smoke.cjs read …`, exit 0, 923 ms including Node start | rerun | D7 |
| C11 | Rebuilding the store from source takes 241 ms and gives the same rows, with different file bytes | Same facts | `relate-smoke.cjs build`, new SHA-256 `051560f2…` | rerun | Compare rows, not file hashes (10.6) |
| C12 | The flat lookup (caller read from the pinned source, outcomes from the frozen report JSON) returns the same bytes as the Relate query | One caller, caller and witness given in advance | The earlier 407-byte projection has no script. `relate-smoke.cjs compare` (added to `docs/rewe-research` during this session by a parallel review) reran: 612 UTF-8 bytes per backend, SHA-256 `77895048…`, exit 0 | rerun (612-byte projection) | D7. Task 4.3 turns it into a test |
| C13 | A larger graph with hundreds of functions exists | Not stated | No `.rl` file other than the five 36 to 40 KB stores under `docs/rewe-research` and `%TEMP%` | reported, no artifact | The README uses only the small store |
| C14 | Fixing contract and adapter would move the toolkit from 6/12 to 9/12 | One earlier report | Section 1.3 gives 9 to 11/12 for the toolkit and about 8/12 for the baseline under one shared policy, before a valid rescore | inferred | No README number until task 5.3 rescores |
| C15 | The 13/14 live ports came from `twinport port` with StepFun step-5, and SIE had no price in the ledgers | `docs/evidence/pairs` | Evidence index | reported | Keep the StepFun and SIE claims out of REWA copy |
| C16 | One toolkit run read the home-directory `C:\Users\dieut\tools\AGENTS.md`, a worker contract unrelated to the task | Run `35fd43fb` | Transcript line 20 | rerun | Arm isolation (18.3) |
| C17 | Go Anything ships `fuzz` for modules and held-out inputs in `gate`. Whole-app `lift` and `shadow` are "not built yet". Its About line names 12 source languages, and its own list says 4 of them have no plugin | `boracomet/go-anything` main, fetched 2026-12-10 | README sections "Commands" and "Not built yet" | rerun (docs) | Prior-art table (2) |
| C18 | Relate Rules §3: the project starts on or after 2026-11-11, earlier code may be reused with disclosure, and only work in the Contest Period is judged. The Overview says "new or extend" | relate.devpost.com/rules (updated 2026-11-27), fetched 2026-12-10 | Page text | rerun (docs) | Section 11.2 |

**Inference I1.** The toolkit's measured gain sits in two places. `rgb_to_hls` is the only toolkit-only pass with a completed gate. In two TypeScript to Go tasks the baseline port could not be called by the harness at all: `differenceInCalendarDays` took only `time.Time` where callers pass numbers, and in `roundToNearestMinutes` the v1 diagnostic says "variadic Go functions are not supported". The toolkit ports were callable. Those two toolkit runs had a closed MCP transport, so the plugin text and type maps, not the gate, are the likely cause. This is a hypothesis.

### 1.3 Triage of the five toolkit failures (and the same tasks in the baseline arm)

Source: `held-out-divergences.json` under `%LOCALAPPDATA%/twinport-bench/private/test-split/<runId>/`, written at the first scoring. Each input was replayed in two environments (`UTC/en-US`, `America/New_York/en-US`), so every root cause is counted twice.

| Task, run | Divergences / distinct inputs | Class (design 5.7) | Observable to a real caller? | Owner of the fix |
|---|---|---|---|---|
| Py→Go `calendar.leapdays`, `562f3e21` | 224 / 107 | 224 `invocation`: the Go `int64` parameter cannot take bool, str, float or null. 94 have a Python return (bool is an int subclass, `(1, False) → -1`). 130 are a Python `TypeError` (str) | Bool: yes, if callers pass bools. Str: the caller sees a `TypeError` that a Go caller cannot produce | Contract: decide whether bool is in the domain. Str/null is `out-of-contract` for a typed Go API |
| Py→Go `calendar.monthrange`, `f3d0097f` | 244 / 117 | 224 `invocation` as above. 20 `error-map`: `IllegalMonthError` against Go `ErrValue`, same message | The error class is observable if a caller catches `IllegalMonthError` | Policy: map the error, or name a Go error type in the Contract |
| Py→TS `_check_date_fields`, `c8c8bb74` | 18 / 9 | 6 `port-behavior`: TypeScript accepts `10.0` where Python raises `TypeError`. 12 `port-behavior`: `RangeError` where Python raises `TypeError`, because the port checks ranges before types | Yes: the exception class and the precedence | Agent (real port bug, 2 root causes) |
| Py→TS `hsv_to_rgb`, `35fd43fb` | 114 / 57 | 108 `wire-type`: same value, Python float against the Node encoder's int tag. 6 `error-map`: `OverflowError` on both sides, but no map row | A JavaScript caller cannot see int against float | Policy: tag not observable for JS targets. Add an error-map row |
| Py→TS `_days_before_year`, `741815e1` | 10 / 5 | 10 `wire-type` (`2019.0 → 737059` float against int) | No, for a JavaScript caller | Policy |

Totals: 610 divergences, 295 distinct inputs, 7 root causes. 448 divergences are `invocation`, 118 `wire-type`, 26 `error-map` and 18 `port-behavior`. The baseline arm shows the same pattern on the four shared Python tasks, plus `invocation` on `differenceInCalendarDays` (206) and `roundToNearestMinutes`. The baseline diagnostic for `roundToNearestMinutes` still holds the v1 count of 138. The baseline file for `rgb_to_hls` is missing.

Projection under one versioned policy, applied to both arms (Policy `py-ts-2`: tag not observable for TypeScript, error rows added. Contract: bool excluded or included):

- Toolkit: 9/12 with bool in the domain, 11/12 with bool excluded. `_check_date_fields` fails either way.
- Baseline: about 8/12 (the four Python tasks gain, `_check_date_fields` and the two TS→Go invocation failures stay, `rgb_to_hls` unknown).

The gap between arms stays at about 3 tasks. A policy change raises both arms, so it cannot be reported as a toolkit gain (Requirement 8.3). These figures stay estimates until task 5.3 rescores every kept port under the new policy, with both scores printed.

### 1.4 MCP timeouts, Skills, cached input, StepFun, SIE and candidates

- **Three paths, kept apart.** (a) `twinport port` calls StepFun step-5 once and gates the result; the 13/14 live ports come from this path. (b) In the plugin path the coding agent writes code and calls MCP tools; the benchmark ran this path with Codex 0.172.0. (c) The legacy `migration-agent` CLI repairs against its own tests up to three times. Only (b) has a benchmark. Cost and causal claims about StepFun or SIE apply only to (a) and have no benchmark behind them.
- **MCP timeout.** Five `plan` calls timed out on CPython checkouts (the plan scans the whole `Lib/` tree). The 300 s figure is the host's tool timeout as reported in the brainstorm, and the transcripts show the timeouts, not the configured limit. `record`, `replay` and `gate` already take a unit and a trace and do not need `plan` (`src/mcp/tools.ts`). The Skills told the agent to start with `list_pairs` and `plan`.
- **Skills loaded.** Each plugin ships 37 Skills (`plugins/codex` has 37 `SKILL.md`). Each run's inventory lists 50 or more user-level skills from the machine, the same in both arms. The 2.4x input ratio (C7) holds even when the gate succeeded. The share caused by Skill metadata, MCP schemas or extra turns is not measured. Task 5.2 adds the spans to measure it.
- **Cached input.** 97.6% of toolkit input tokens were cached reads. They make up 70% of the extra estimated USD (C2). On a Team plan this is not cash spent.
- **Candidates kept.** For Test runs, the final port is kept under `private/test-split/<runId>/port/`. Rescoring is possible without new model calls, except for the baseline `rgb_to_hls` diagnostic, which is missing.

### 1.5 Relate prototypes

| Description | Artifact | Reproduce | Queries that run | Status |
|---|---|---|---|---|
| Small store: `format -CALLS→ isValid`, two ports, two gates, one trace, 10 counterexamples | `docs/rewe-research/impact.rl` (untracked) | `relate-smoke.cjs build <new>.rl`, then `read` | The two-hop path query, and variable-length `CALLS*1..3` with `all(r IN relationships(p) …)`, checked 2026-12-10 | Exists, reruns |
| Graph with hundreds of functions | None found | Not possible | None | Hypothesis. Not used in the README |
| Flat lookup with the same bytes | `relate-smoke.cjs compare` | `node docs/rewe-research/relate-smoke.cjs compare docs/rewe-research/impact.rl` | Both backends, explicit projection with call site and trace digest | 612 bytes equal, reruns. The 407-byte figure stays unreproduced |

### 1.6 Three answers

1. **Where Twinport helps.** It catches value bugs that a port's own tests miss (C8, and 275 → 0 divergences on TS→Go), and its plugin text kept TS→Go ports callable at the right signature (I1). On the 12 Test functions this raised parity from 4 to 7 at 79.5% more estimated cost. With 3 discordant pairs that is not a significant result (C3).
2. **Why a user can still receive a wrong port.** A pass means "matched trace X under policy Y". It says nothing about inputs the trace never held (C9) or about the public caller (`format` throws where the trace only covers `isValid` on numbers). A `plan` timeout makes the agent fall back to its own checks (C5, C6). Nothing outside the agent refuses a stale or incomplete result: 24/24 runs exited 0 (C4).
3. **The next engineering day.** Spend it with 0 USD of model spend, on Contract plus `rewa check` plus Receipt for `isValid`. Commit the year-0001 case as a required Obligation, and rebuild the flat control for C12. All of it runs from stored ports and traces (tasks 1 to 4).

## 2. Research: what REWA takes from prior work

Comparability rule: a score from another work sits next to a REWA score only when the unit of grading, attempts, budget class and grader match. Otherwise it appears in prose with its own protocol.

| Source (version, date read) | What REWA learns | Prior art for | Decision it changes |
|---|---|---|---|
| REA, `morluto/rea` main (README, `installation.md`, `cli.md`), read 2026-12-10 | `npx rea-agents setup` shows a plan, backs up client configs, retries with recovery copies, and supports `--dry-run --json`. Over 30 clients, CodeBuddy included. Evidence comes as summary views with `offset`/`limit`, and the full bundle stays on disk | Setup, backups, paged evidence | Requirement 14, `evidence show --page` (4.8), README layout |
| Agent Skills spec, `agentskills.io/integrate-skills`, read 2026-12-10 | Three tiers: about 50 to 100 tokens of catalog per skill, a body under 5,000 tokens when activated, resources on demand | Progressive disclosure | D9: three Skills, the body under 1,500 tokens, the schema in references |
| `vercel-labs/skills` CLI, read 2026-12-10 | `npx skills add <repo> --skill <name> -a <agent>`, a lock file and `install` restores from the lock (the repo has `skills-lock.json`) | Skill distribution | Ship the REWA Skills installable with `npx skills add`. No custom installer for Skills only |
| Superpowers `obra/superpowers` v7.0.2, `porting-to-a-new-harness.md` | Bootstrap shapes per host: session hooks (Claude Code, Cursor, Copilot CLI), in-process plugins (OpenCode, pi), context files. Codex has an empty hooks manifest | Host matrix | Hooks remind the agent. Only CI or the Verifier enforces (5.6) |
| Go Anything `boracomet/go-anything` main, 284 stars, read 2026-12-10 | Commands `record`/`diff`/`fuzz`/`gate`/`selftest`/`obligations` (with `attest`/`waive` and ADRs)/`app record --effects`/`drift`. Default 3 agent rounds. Its gate refuses ports that shell out to the original or embed the recording. "Not built yet": `app lift`, `app shadow` | Obligations, selftest with planted wrong ports, effects stand-ins, calls-to-original checks | REWA claims none of these as new. REWA adds any-pair targets, Upgrade Deltas with an owner, a digest-bound Receipt checked outside the agent, and graph-ranked next evidence. Use Go Anything as the external control on Go targets (8.2) |
| GitHub Scientist; Deep Code Comparator (`henriksson-lab/deep-code-comparator`) | Control/candidate experiments with published mismatches; instrumenting real calls, then replaying on the port | Record at the public boundary | Session Obligations (16.1). Side effects are compared in isolation, never by running twice in production |
| OpenRewrite "Migrate to Java 21" guide | Deterministic recipes for platform upgrades | Upgrade baseline | A recipe-plus-tests cell in the upgrade benchmark. REWA checks behavior after the recipe. A 17→21 recipe does not cover 9→23 |
| Bosun Parity on RepoMod-Bench, HF `bosun-ai/repomod` (run 2026-11-07 to 09) | 21 cases × 3 runs, GPT-6.1 Sol, 4 h per trial, mean per-case hidden-test pass 85.4% (paper's best agent 48.2%), about 687 USD. 205 of 411 behavior fixes are never exercised by the hidden suites | Behavior proofs before implementation, slice workflow | The closest SOTA reference. Its metric is mean test pass, not Project_Pass. A SOTA claim needs the same grader on RepoMod-Bench (20.6) |
| RepoMod-Bench, arXiv 2602.22518 (2026-02-26) | 21 repositories, 8 languages, implementation-agnostic hidden tests. Pass rates fall from 91.3% under 10K LOC to 15.3% over 50K LOC | Black-box project grading | The Final split must include repositories above 50K LOC. Report results by size stratum |
| SWE Refactor Bench, arXiv 2608.23564 | 20 whole-repository migrations, 3 stages (migration audit, behavioral tests, agentic verification by 6 agents). 28/520 runs pass, best 47.0/100, language rewrites score 5.6 | Audit that the migration actually happened | The `calls-source` check (7.7, 16.5). Project_Pass requires the source to be absent from the runtime path |
| ReCodeAgent, arXiv 2604.07341 (ICSE '27 artifact) | Multi-agent, language-agnostic repository translation and validation | Repository translation agents | A possible arm-A variant for a later comparison. No shared numbers |
| ACToR, arXiv 2510.03879 | A translator and a discriminator that builds a differential fuzzer. 63 C utilities, over 90% test pass | Adversarial counterexample search | `rewa fuzz` stays in the engine. Agent-written fuzzers are P2 |
| "Scalable, validated code translation of entire projects" (Go→Rust, arXiv 2412.08035), the likely "Oxidizer" reference | Projects up to 6,600 LOC, 73% of functions validated for I/O equivalence | Type-driven feature mapping plus per-function I/O checks | Function-level validation is necessary but not sufficient. Project_Pass needs public-boundary Obligations. The name "Oxidizer" also refers to an unrelated angr Rust decompiler, so cite by arXiv ID |
| RepoTransBench (1,897 samples, 13 pairs), RustRepoTrans (375 tasks), MigrationBench (Java 8→17/21, 5,102 / 300), FreshBrew (228 repos, JDK 8→17, best 52.3%) | Public sets with executable suites | Public baselines | Run subsets as separate tables with each benchmark's own metric. Never add them to the 100-project score |
| Relate 1.6.0 (`relatedb/relate`, docs `install`, `storage/formats`) | A single `.rl` file holds the snapshot and the WAL. `--read-only` readers share a store, and a writer lock refuses readers of a `.rl`. Node binding needs Node 18+. `relate skill install --agent <name>` exists. The openCypher TCK is the floor | Embedded graph | Write the store in a separate build step, commit it, and open it read-only in demos (10.6, 10.7) |
| Relate Ideas (`jexp/relate-ideas`) | Lists "Code Graph" and "Migration Planner" ideas | Code graphs for migration | Creativity has to come from evidence and obligation edges, not from a call graph alone (11.3) |

## 3. The technical contribution

### 3.1 Three directions

| | A. Direct contract check with witness and replay | B. Relate context to pick the next evidence | C. Record and replay sequences at the public boundary |
|---|---|---|---|
| Failure it targets | `plan` timeouts (C5), stale "done" (C4), one trace taken as the whole contract (C9) | The agent fixes the callee and never checks what the public caller observes (`format`, section 7.1) | Bugs that need several calls, state or I/O. No measured case yet in this repository |
| Mechanism | Contract with Obligation IDs. `rewa check` on a symbol, classified divergences, one Witness per group, a digest-bound Receipt checked by CI | Query CALLS, COVERS and FOUND edges from a changed unit to the open Obligations and Witnesses, ranked, within a 2,000-token cap | Session Obligations with ordered calls, effect stand-ins and ordered effect comparison |
| New cost | Schema, canonical digests, verifier, reporter. About 2 days | Index build (241 ms on the small store), staleness handling, a second backend for control. About 1.5 days for the demo slice | Drivers per surface, flakiness handling. More than 5 days per surface |
| Simplest alternative with the same effect | The current `twinport gate` plus a checklist script | `rg` plus a JSON join over the same facts | Two black-box tests written by hand with the existing runner |
| Cheapest refutation | Seed a missing Oracle and a one-byte Candidate change. If the checklist script catches both at the same context cost, keep the script | The blind 12-case ablation (7.7). On the small lookup this already tied (C12) | Write the two hand tests for `format`. If they catch every seeded caller bug, defer the recorder |

### 3.2 Choice and order

1. **A first, and A must ship before the deadline.** It fixes failures that were measured, needs no model, and gives the Receipt that every other part reports into.
2. **B second, inside the deadline slice, as a scoped claim.** The store, the provenance and the three queries ship with the flat control and an honest tie. The retrieval gain claim waits for the ablation. The demo shows a decision change only from a real transcript (11.4).
3. **C after the contest, gated.** First the two hand-written black-box tests for `format` (task 10.1). Build the session recorder only when a second project needs it (P2).

Drop if no value shows: agent-written fuzzers, new language pairs before the probe suite passes, a graph-only path without the flat control, and the 37-Skill catalog.

## 4. User journey

The example is real up to the Receipt. Lines marked *(proposed output)* show the schema of sections 5.4 and 5.6, filled with values from runs C8 to C10.

1. **Install** (deadline slice: from a clone; after the contest: `npm install -g rewa` and `rewa setup`):

   ```powershell
   git clone https://github.com/ducvuathuduc/twinport.git rewa; cd rewa
   npm ci; npm run build
   git clone https://github.com/date-fns/date-fns.git vendor/date-fns
   git -C vendor/date-fns checkout --detach a9739fb3e5384a810e90d7376446f6d84ecc5029
   ```

2. **Choose source and target.** The user tells the agent: "Port date-fns `isValid` to Go with REWA. Do not report done until `rewa verify` passes." The agent reads `examples/date-fns-isvalid/rewa.contract.json`, which has three required Obligations: `ISVALID-RANGE-001` (the original trace), `ISVALID-YEAR1-001` (the year-0001 fixture) and `FORMAT-THROW-001` (the caller `format` throws `RangeError` when `isValid` is false).
3. **The agent writes a Candidate** in `port/`.
4. **The agent checks it:**

   ```powershell
   node dist/toolkit-cli.js check --contract examples/date-fns-isvalid/rewa.contract.json --candidate port
   ```

   *(proposed output)*

   ```text
   FAILED  date-fns isValid  TypeScript → Go  contract date-fns.isValid.ts-go@1 (sha256 3f…)
   required: 1 passed, 1 failed, 1 incomplete
   ISVALID-YEAR1-001 failed  1/27 cases  port-behavior
     input datetime ms=-62135596800000 (0001-01-01T00:00:00Z) · UTC/en-US
     expected true (trace year-0001.trace:6, recorded from source)  actual false
   FORMAT-THROW-001 incomplete  missing-oracle: the wire cannot encode Invalid Date
   replay: rewa check --contract examples/date-fns-isvalid/rewa.contract.json --candidate port --only ISVALID-YEAR1-001
   evidence: ev:isvalid:year1:g1 · receipt: runs/…/receipt.json (status failed)
   ```

5. **The agent asks what to look at next:** `rewa graph next --caller format`. The answer ranks `ISVALID-YEAR1-001` first (required, failed, reached from a public caller), then `FORMAT-THROW-001` (required, incomplete). It prints the Cypher it ran and the replay argv (7.5).
6. **The agent fixes the Go branch** that treats `time.Time{}` (the zero value, 0001-01-01) as invalid, then reruns the replay argv until `ISVALID-YEAR1-001` passes.
7. **The agent stops and reports `incomplete`,** because `FORMAT-THROW-001` has no Oracle. The Skill tells it to hand this to the Contract_Owner: add an Invalid Date encoding to the TypeScript adapter (task 7.2) or a consumer test.
8. **Host or CI decides:** `rewa verify --receipt <r> --contract <c> --candidate port` recomputes the digests. A one-byte change to `port/isvalid.go` gives `invalid candidateDigest`, exit 4.

Who decides what: the Contract_Owner decides the Obligations, the Policy and the Deltas. The Check_Engine decides each Obligation's Status. The Verifier, run by CI, decides whether a Receipt holds. The agent decides only what to change next. Evidence lives in `runs/<run>/` (traces, reports, `check.json`, `receipt.json`, `audit.jsonl`), and the committed example lives in `examples/date-fns-isvalid/`.

## Architecture

Section 5 in cross-references.

### 5.1 Components

```mermaid
flowchart LR
  subgraph Host["Coding agent host"]
    Agent[Agent]
    Skill[Skill rewa-rewrite]
    Hook[Optional stop hook]
  end
  Agent -->|argv| CLI[REWA_CLI]
  Agent -->|tools| MCP[MCP_Server]
  MCP -->|same API| Core
  CLI --> Core[Check_Engine API]
  Core --> LA[Language_Adapters]
  Core --> Rep[Reporter: Check_Result]
  Core --> Rec[Receipt writer]
  Core --> GW[Graph writer]
  GW --> RL[(Evidence_Graph .rl)]
  GW --> FI[(Flat_Index .json)]
  CLI --> GQ[Graph queries]
  GQ --> RL
  GQ --> FI
  CI[Host or CI] --> Ver[Verifier rewa verify]
  Ver --> Rec
  Ver -->|optional rerun| Core
  LA --> Runners[harness/node, harness/go, python runner]
```

| Component | Today (af24bfb) | Change for REWA | Files |
|---|---|---|---|
| Check_Engine | `src/engine/*`: recorder, replayer, differ, fuzzer, shrinker, parity gate | Add a Contract-driven runner that loops over Obligations, classifies divergences, rolls up Status | `src/rewa/check.ts` (new), `src/engine/differ.ts` (classification hook) |
| Contract | none | Schema, loader, canonical digest | `src/rewa/contract.ts`, `schemas/rewa.contract-1.json` |
| Reporter | `parity.json` and `parity.md` per gate | `check.json` (`rewa.check/1`), text summary, evidence pages | `src/rewa/report.ts` |
| Receipt and Verifier | the audit log hash chain (`src/audit.ts`) | `receipt.json`, `rewa verify` | `src/rewa/receipt.ts`, `src/rewa/verify.ts` |
| Graph writer and queries | `docs/rewe-research/relate-smoke.cjs` (prototype) | Build from contracts and receipts, three queries, two backends | `src/rewa/graph/*.ts`, `examples/date-fns-isvalid/rewa.rl` |
| REWA_CLI | `src/toolkit-cli.ts` with `pairs/plan/record/port/gate/audit/bench` | Commands `check`, `verify`, `evidence`, `graph`; `rewa` bin name | `src/toolkit-cli/commands/{check,verify,evidence,graph}.ts`, `package.json` |
| MCP_Server | 9 tools | P1: `check`, `verify`, `evidence_show`, `graph_next`, with CLI fallback in errors | `src/mcp/tools.ts` |
| Skills | 37 per plugin | P1: 3 Skills (`rewa-rewrite`, `rewa-evidence`, `rewa-contract`) | `templates/skills/rewa-*` |
| Language_Adapters | 4 pairs in `src/adapters/pairs` | Failure classes, Invalid Date encoding (P1), probe suite (P1) | `src/adapters/**`, `harness/**` |
| Host_Adapters | plugin manifests per host | P1: `rewa.hosts.json` source of truth, `setup`, `doctor` | `src/rewa/hosts/*` |

## Components and Interfaces

### 5.2 Language and host adapter interfaces

```ts
interface LanguageAdapter {
  id: string;                                  // "typescript", "go", "python"
  toolchain(): Promise<ToolchainInfo>;         // name, version, path digest
  describe(unit: UnitRef): Promise<Signature>; // params, return, declared errors
  build(candidate: Dir, env: PinnedEnv): Promise<BuildResult>;
  invoke(unit: UnitRef, input: WireValue[], env: PinnedEnv): Promise<Observation | Unbuildable>;
  encode(value: unknown): WireValue;           // tagged wire value
  canRepresent(v: WireValue, t: TypeRef): Representability; // yes | no(reason)
}
interface PairAdapter {                        // source + target + maps
  pair: `${string}->${string}`;
  typeMap: TypeMapRow[]; errorMap: ErrorMapRow[];
  defaultPolicy: Policy;                       // versioned
  probes: ProbeCase[];                         // Requirement 7.5
}
interface HostAdapter {
  id: "codex" | "claude-code" | "cursor" | "codebuddy" | string;
  detect(): Promise<HostInstall | null>;
  plan(config: HostsConfig): Promise<FileChange[]>;   // setup --dry-run
  apply(changes: FileChange[]): Promise<AppliedChange[]>; // with backups
  verify(): Promise<HostCheck[]>;                     // doctor
  completionHook?: HookSpec;                          // reminder only
}
```

The engine never imports a host adapter. Host adapters never compare observations.

### 5.3 Contract schema (`rewa.contract/1`)

```json
{
  "schema": "rewa.contract/1",
  "id": "date-fns.isValid.ts-go",
  "version": 1,
  "job": "port",
  "owner": { "name": "<owner>", "may": ["approve-delta", "waive"] },
  "source": { "repo": "vendor/date-fns", "commit": "a9739fb3e5384a810e90d7376446f6d84ecc5029", "language": "typescript" },
  "target": { "language": "go", "toolchain": { "name": "go", "min": "1.23" } },
  "replaceSource": true,
  "policy": {
    "id": "ts-go", "version": 2, "setOn": "2026-12-10",
    "numeric": { "mode": "exact", "nanEqualsNan": true, "signedZero": true, "typeTagObservable": false },
    "errorMap": "pair-default", "messages": "ignore",
    "rationale": "A TypeScript caller sees one number type, so the int/float tag is not observable."
  },
  "env": { "zones": ["UTC", "America/New_York"], "locales": ["en-US"], "clock": "fixed:2026-01-01T00:00:00Z", "seed": 7 },
  "obligations": [
    { "id": "ISVALID-RANGE-001", "criticality": "required", "surface": "function",
      "entry": "pkgs/core/src/isValid/index.ts#isValid",
      "domain": { "args": [{ "types": ["datetime", "float", "int", "str", "null", "bool"] }] },
      "observe": ["outcome", "return.value", "throw.class"],
      "oracle": { "kind": "trace", "path": "examples/date-fns-isvalid/range.trace", "sha256": "<trace sha256>" },
      "check": "replay" },
    { "id": "ISVALID-YEAR1-001", "criticality": "required", "surface": "function",
      "entry": "pkgs/core/src/isValid/index.ts#isValid",
      "observe": ["outcome", "return.value"],
      "oracle": { "kind": "trace", "path": "examples/date-fns-isvalid/year-0001.trace", "sha256": "<trace sha256>" },
      "check": "replay" },
    { "id": "FORMAT-THROW-001", "criticality": "required", "surface": "function",
      "entry": "pkgs/core/src/format/index.ts#format",
      "observe": ["throw.class", "throw.message"],
      "oracle": null,
      "note": "format calls isValid(toDate(date)) and throws RangeError(\"Invalid time value\") when it is false (format/index.ts:368-371)",
      "check": "replay" }
  ],
  "exclude": [],
  "deltas": []
}
```

Field rules: `exclude[]` holds `{ "rule": "<id>", "predicate": <wire pattern>, "reason": "..." }`. A Delta holds `{ id, obligations[], predicate, oracle, rationale, approvedBy, approvedOn, introducedIn }` (Requirement 17.5). The canonical form for the digest uses sorted keys at every level, UTF-8, `JSON.stringify` without spaces, and integers as JSON numbers. Strings are not normalized.

### 5.4 Check_Result (`rewa.check/1`)

```json
{
  "schema": "rewa.check/1",
  "status": "failed",
  "contract": { "id": "date-fns.isValid.ts-go", "version": 1, "sha256": "…" },
  "source": { "commit": "a9739fb…", "unitSha256": { "pkgs/core/src/isValid/index.ts": "…" } },
  "candidate": { "dir": "port", "sha256": "…" },
  "policy": { "id": "ts-go", "version": 2 },
  "counts": { "run": 145, "passed": 144, "failed": 1, "excluded": 0, "unrecordable": 0,
              "byClass": { "port-behavior": 1, "invocation": 0, "wire-type": 0, "error-map": 0, "out-of-contract": 0, "oracle": 0 } },
  "obligations": [
    { "id": "ISVALID-RANGE-001", "status": "passed", "cases": 118 },
    { "id": "ISVALID-YEAR1-001", "status": "failed", "cases": 27, "groups": 1 },
    { "id": "FORMAT-THROW-001", "status": "incomplete", "reason": "missing-oracle" }
  ],
  "witnesses": [
    { "evidence": "ev:isvalid:year1:g1", "obligation": "ISVALID-YEAR1-001",
      "group": "ISVALID-YEAR1-001|return.value|return|return|-", "class": "port-behavior", "count": 1,
      "input": [{ "t": "datetime", "v": { "ms": "-62135596800000" } }], "env": { "zone": "UTC", "locale": "en-US" },
      "expected": { "kind": "return", "value": { "t": "bool", "v": true },
                    "provenance": { "oracle": "trace", "file": "examples/date-fns-isvalid/year-0001.trace", "line": 6 } },
      "actual": { "kind": "return", "value": { "t": "bool", "v": false } } }
  ],
  "replay": ["node", "dist/toolkit-cli.js", "check", "--contract", "examples/date-fns-isvalid/rewa.contract.json", "--candidate", "port", "--only", "ISVALID-YEAR1-001"],
  "receipt": "runs/<run>/receipt.json",
  "engine": { "rewa": "0.2.0", "twinportEngine": "af24bfb" }
}
```

Existing commands (`twinport pairs|plan|record|port|gate|audit verify|bench`) keep their output. `check`, `verify`, `evidence show` and `graph *` are new. The text form follows Requirement 4.4. The first page shows at most 5 groups.

### 5.5 Status rules

```text
obligationStatus(o):
  if o.oracle is null                    -> incomplete(missing-oracle)
  if not ran(o) or cases(o) == 0         -> incomplete(not-run | zero-cases)
  if build failed or stub detected       -> failed(build | stub)
  if any case class == port-behavior     -> failed(divergence)
  if target nondeterministic             -> failed(nondeterminism)
  if any required input unrecordable or any case class in {invocation, oracle}
                                         -> incomplete(<class>)
  else                                   -> passed
contractStatus(c) = worst over required obligations, with failed > incomplete > passed
projectStatus(p)  = worst over required obligations of all contracts of p
```

`wire-type` and `error-map` cases count as matches when the Policy says the tag is not observable or maps the error. Otherwise they count as `port-behavior`. `out-of-contract` cases are excluded. Exit codes: passed 0, failed 1, usage error 2, incomplete 3, invalid Receipt 4.

### 5.6 Receipt, Verifier and trust boundaries

```json
{
  "schema": "rewa.receipt/1",
  "status": "failed",
  "createdAt": "2026-12-11T03:00:00Z",
  "contractSha256": "…", "policy": { "id": "ts-go", "version": 2, "sha256": "…" },
  "source": { "commit": "a9739fb…", "files": { "pkgs/core/src/isValid/index.ts": "…", "pkgs/core/src/format/index.ts": "…" } },
  "candidateSha256": "…",
  "candidateExcludes": ["bin/", "*.exe"],
  "toolchain": { "node": "v22.23.5", "go": "go1.27.4 windows/amd64" },
  "engine": { "rewa": "0.2.0", "adapters": { "typescript->go": "…sha256 of adapter files" } },
  "evidence": { "examples/date-fns-isvalid/range.trace": "…", "runs/<run>/reports/….parity.json": "…" },
  "obligations": { "ISVALID-RANGE-001": "passed", "ISVALID-YEAR1-001": "failed", "FORMAT-THROW-001": "incomplete" },
  "sandbox": "process-only"
}
```

Candidate_Digest: list the files under the Candidate directory, drop paths matching `candidateExcludes`, sort the relative paths with `/` separators by byte order, then hash `path\0sha256(file)\n` for each. Line endings are not normalized, so a CRLF change invalidates the Receipt. That is intended.

`rewa verify` rules, in order: schema check, then recompute `contractSha256`, the policy digest, the source file digests at `source.commit`, `candidateSha256`, the toolchain versions and every evidence digest. Any difference gives `invalid` and exit 4, listing every field. Then the Verifier checks that every required Obligation of the Contract on disk appears in `obligations`. A missing one gives `incomplete`. Last, it maps `status` to the exit code. With `--rerun`, it runs the Check_Engine and compares Status.

Trust boundaries:

- The agent can write the Candidate, run `rewa check` and read Receipts. It cannot make `rewa verify` pass without matching digests, because CI recomputes them from the checkout.
- A Receipt is not signed in the deadline slice. Integrity comes from CI recomputing it. A forged Receipt with the right digests and `passed` can only be caught by `--rerun`, so CI runs `--rerun` on the merge path. Signing with a CI key is P1.
- Host hooks: Claude Code and Cursor Stop or PreToolUse hooks can remind the agent or block a tool call. Codex has no stop hook in its plugin manifest. Hooks run inside the agent's environment, so they remind and never certify. The GitHub Action `rewa verify --rerun` is the enforcement point.

### 5.7 Adapter conformance and failure classes

| Class | Rule | Example from section 1.3 |
|---|---|---|
| `invocation` | The target observation is `missing` with reason "input cannot be built" or "function not callable" | Go `int64` gets `false` |
| `wire-type` | Values equal under the numeric Policy, type tags differ | `float 737059` against `int 737059` |
| `error-map` | Both throw, the classes differ, and no map row joins them | `IllegalMonthError` against `ErrValue` |
| `port-behavior` | Any other difference in outcome, value, error class, mutation or effect | TypeScript accepts `10.0` |
| `out-of-contract` | The input matches an `exclude` rule | `str` passed to a typed Go int |
| `oracle` | The source is unrecordable or differs between its own two runs | 54 `roundToNearestMinutes` entries without an observation |

Rules for the hard cases:

- **bool, int, float.** The wire keeps tags `bool`, `int`, `float`. The Contract decides observability per target language: JavaScript and TypeScript targets have one number type, so the tag is not observable by default. Go and Python targets observe it. Bool where int is declared is in the domain only if the Contract lists `bool`.
- **Error hierarchy.** The error map holds rows `sourceClass → targetClass` and an optional `ancestors` list, so that `IllegalMonthError` (a `ValueError` subclass) can match a Go `ErrValue` only when the Contract says callers catch `ValueError`.
- **Date, Invalid Date and zero values.** The TypeScript encoder gives `{"t":"datetime","v":{"ms":"<int>"}}`. P1 adds `{"t":"datetime","v":{"invalid":true}}` for `new Date(NaN)`. The Go decoder must not map 0001-01-01 to an invalid sentinel. The probe suite holds both cases (Requirement 7.5).
- **Unrepresentable input.** `canRepresent` returns `no(reason)` before invocation. The case becomes `invocation` if the input is in the domain and `out-of-contract` if it is excluded.
- **Dependency cycles.** Units in one strongly connected component share one check step and one Status (Requirement 16.4, query 1).
- **Calls back into the source.** With `replaceSource: true`, the Go and Python runners deny execution of `node` and `python` from the Candidate process (P1, environment hook), and a static scan flags imports of the source path. Matches give `failed(calls-source)`.

### 5.8 Environment control for Candidate runs

Deadline slice: `process-only`, the current runner behavior (pinned TZ, locale and seed per Trace, a temporary working directory). P1: an OS sandbox per platform (Windows Job Object with no network via firewall rule or AppContainer, Linux `bwrap`/`unshare -n`, macOS `sandbox-exec`) or a container. The mode is recorded in the Receipt (Requirement 9.5). Network stand-ins are recorded HTTP and SMTP endpoints (P2).

### 5.9 Capability matrix and scale ladder

| Capability | State on 2026-12-10 | Deadline slice | After contest |
|---|---|---|---|
| Pairs TS→Go, Py→Go, JS→TS, Py→TS: function units, deterministic, single process | runs today (Twinport) | kept | probe suite gate |
| Record, replay, fuzz, shrink, gate | runs today | kept | |
| Contract, Obligation IDs, three-value Status | specified | `rewa check` | |
| Receipt and `rewa verify` | specified | yes | signed Receipts (P1) |
| Graph store, queries 1 and 3, flat control | prototype (C10) | yes | query 2 (P1) |
| MCP `check` with CLI fallback, 3 Skills | specified | roadmap | P1 |
| `setup`, `doctor`, host matrix | specified | roadmap | P1 |
| Module with state, sessions | specified | roadmap | P2 |
| CLI with file effects | specified | roadmap | P2 |
| Service with transactions and events | specified | roadmap | P2 |
| Upgrade mode, Java 9→23 | specified | roadmap | P2, needs a Java adapter |

**Conditions to add a pair.** A pair is accepted when: (1) both Language_Adapters implement the interface of 5.2; (2) the type map and error map cover every type in the probe suite; (3) the probe suite passes (every source-against-source run matches, every seeded wrong port is caught); (4) one real unit reaches `passed` with a committed Receipt; (5) the toolchain versions are pinned in `rewa.hosts.json` and checked by `doctor`. Until then the pair is listed as `experimental`.

**Scale ladder.** Function (Obligation per exported symbol) → module (Obligations per export, cycles grouped, a session Obligation for shared state) → CLI (exit code, streams, file tree diff under a fixture directory) → service (HTTP status, headers, body, DB rows after commit, ordered events against stand-ins) → project (every public surface in the Contract, the package installs in the target, the source is absent from the runtime path). Each rung adds one Obligation surface and one driver. Nothing changes the Status rules.

### 5.10 CLI, MCP and Skill parity

- One JSON Schema per command (`schemas/rewa.check-1.json`, `rewa.receipt-1.json`, `rewa.graph-next-1.json`) is the input and output contract for the CLI `--json` output and for the MCP tool. A test runs the same fixture both ways (Requirement 13.4).
- MCP error object: `{ "error": { "step": "record", "cause": "timeout after 120 s", "retryable": true, "cli": ["node","dist/toolkit-cli.js","check","--contract","…","--candidate","…"] } }`.
- Skills (P1). `rewa-rewrite` covers when to call `check`, how to read a Witness, the stop rule of Requirement 15.1, "done means `rewa verify` passed", and handing a Delta or a missing Oracle to the Contract_Owner. `rewa-evidence` covers `evidence show` and `graph next`. `rewa-contract` covers writing Obligations from an API listing. Each body stays under 1,500 tokens, and the schemas sit in `references/`.

### 5.11 Host matrix, setup and onboarding test

| Host | Skill | MCP | Hook | Verified today | Role in the onboarding test |
|---|---|---|---|---|---|
| Codex CLI 0.172.0 | plugin skills | yes | none in the plugin manifest | install transcript `docs/evidence/install/codex-*` and the benchmark | Host 1 (no hook, CI enforces) |
| Claude Code | plugin skills | yes | Stop, PreToolUse | install transcript `docs/evidence/install/claude-*` | Host 2 (hook reminder) |
| Cursor CLI | rules and skills | `.cursor/mcp.json` | session hooks | transcript `docs/evidence/install/cursor-*` | Host 3 |
| CodeBuddy, OpenCode | skills dir | yes | varies | not verified | later |

One source file `rewa.hosts.json` lists, per host, the skills directory, the MCP config path and format, the hook support and the verification date. `setup` and the plugin manifests are generated from it.

Onboarding test (P1, after the contest): for each of the three hosts, a person new to REWA runs from a clean clone, "install → first Witness → replay passes", on `isValid`. Then they repeat on a second repository (`inflection.dasherize` Py→Go). Measures: wall time to first Witness, to first passing replay, completion without help (yes or no), and success on the second repository. Target before calling onboarding "verified": 3 of 3 hosts complete in 15 minutes or less without help, and the second repository works on at least 2 of 3 hosts.

### 5.12 Cost and repair loop

Estimates use the Iteration 1 Test runs (C2, C7). They are planning numbers, not results.

| Option | Mechanism | Expected effect | Cost to build | Measured by |
|---|---|---|---|---|
| Direct check (D5) | No `plan` when the unit is known | Removes the 5 `plan` timeouts and their fallback turns. The upper bound is the wait time of those 5 runs | Part of task 2 | Tool spans: wait seconds per run |
| Three Skills instead of 37 (D9) | Smaller catalog and fewer instructions per turn | If catalog and instructions explain most of the 2.4x input, toolkit input falls toward baseline. If not, no change | Task 8.4 (P1) | Input tokens per run, arm B against arm C |
| Witness-first output (4.4, 4.7) | 12 lines instead of full reports | Fewer bytes read per repair round | Task 2.3 | Bytes returned per tool call, tokens of the next turn |
| Cached recordings and index | Reuse Traces and `.rl` by digest | Fewer source runs. Index build takes 241 ms here | Task 4 | Wall seconds per check |
| Deterministic boilerplate | `rewa contract init` writes the Contract skeleton from a signature | Fewer agent turns spent on scaffolding | P1 | Turns before the first Candidate |
| Loop limit (15.1) | 5 rounds, or stop after 2 identical rounds | A non-converging port costs at most 5 rounds | Skill text | Rounds per Obligation |
| Model escalation | Switch to a stronger model after 2 failed rounds | Unknown. Needs its own cell | P2 | USD per Project_Pass |
| Minimal alternative | `twinport gate` plus a checklist script, no Receipt | Same detection on known traces, no staleness protection | 0.5 day | The task 3.4 control |

Stop and hand back to the Contract_Owner when: an Obligation has no Oracle; the only failing class is `invocation` or `oracle`; 2 rounds give identical groups; or the fix needs a Delta.

### 5.13 Upgrade mode: Java 9 to 23 (P2)

Three runs per Obligation (Requirement 17.1). R1: the original jar on JDK 9 gives the golden observations. R2: the same jar on JDK 23 isolates runtime changes. R3: the Candidate, rebuilt on JDK 23, isolates code and dependency changes. Report R1↔R2 and R2↔R3 apart. Record compile and link errors, illegal reflective access, SPI loading, serialization, time zone data and locale data as their own failure reasons.

- **Approved change.** JDK 18 made UTF-8 the default charset (JEP 400). A Contract for a file reader that read `Cp1252` bytes under JDK 9 adds `DELTA-CHARSET-001`: scope `READ-FILE-*`, predicate "file bytes not valid UTF-8", expected = UTF-8 decoding with U+FFFD, rationale "move to UTF-8", approved by the Contract_Owner with date and Contract version 2. R3 passes on those inputs against the Delta Oracle and on every other input against R1.
- **Regression to block.** The same Candidate formats `1234.5` with `String.format` in locale `de-DE` and gives `1234.5` where R1 gave `1.234,5` (a locale lookup changed in the rebuild). No Delta covers it, so `unapproved-delta` fails the Obligation.

## Data Models

Section 6 in cross-references.

| Model | Schema ID | Written by | Read by |
|---|---|---|---|
| Contract | `rewa.contract/1` | Contract_Owner, `rewa contract init` (P1) | Check_Engine, Verifier, graph writer |
| Check_Result | `rewa.check/1` | Check_Engine | Agent, MCP, graph writer |
| Receipt | `rewa.receipt/1` | Check_Engine | Verifier, CI |
| Evidence page | `rewa.evidence-page/1` | `rewa evidence show` | Agent |
| Graph answer | `rewa.graph-answer/1` | `rewa graph *` | Agent, judge |
| Flat_Index | `rewa.flat-index/1` | graph writer | flat backend |
| Run_Ledger row | `rewa.ledger/1` | Benchmark_Harness | Hidden_Scorer, tables |
| Hosts config | `rewa.hosts/1` | maintainers | `setup`, `doctor` |

Schemas live in `schemas/`. Every document carries its `schema` field. A reader refuses an unknown major version with exit 2.

## 7. Relate: the connected-context role

### 7.1 The `isValid` story, step by step

1. **A port passes its own tests and fails on `1e21`.** Legacy Go port: 5/5 own tests. On the trace, TypeScript returns `false` for `1e21` (outside ±8.64e15 ms) and Go returns `true`. Verdict: `ISVALID-RANGE-001 failed`, 10 cases in one group (C8).
2. **A fix reaches 118/118 and still fails on 0001-01-01.** The corrected port passes `ISVALID-RANGE-001` (118 cases). The 118/118 verdict covers: the 4 fixture inputs and 114 generated inputs of trace `cbaa5c…`, in UTC and America/New_York with en-US, under Policy `ts-go` v1. It does not cover dates the trace never held. Adding 0001-01-01T00:00:00Z gives `ISVALID-YEAR1-001 failed` (1 of 27 cases), because Go decodes it to the zero `time.Time` and the port's `IsZero()` branch rejects it (C9).
3. **The caller normalizes first.** `format` runs `toDate(date, options?.in)` and then `if (!isValid(originalDate)) throw new RangeError("Invalid time value")` (date-fns `a9739fb`, `pkgs/core/src/format/index.ts:368-371`). The `isValid` traces hold numbers and datetimes. They never hold the caller's observable outcome, an exception from `format`. The CALLS edge `format → isValid` (static, line 370) leads `graph next` to `FORMAT-THROW-001`. The agent sees that edge, sees that the Obligation has no Oracle, and sees the reason: the wire cannot encode Invalid Date. Requirement 11.6 makes this an explicit rule: a caller that normalizes input before calling a checked unit gets its own open Obligation.
4. **The action changes.** Without the edge, the agent stops after step 2's fix and reports "118/118 parity". With `graph next --caller format`, the agent replays `ev:isvalid:year1:g1` first. It edits the zero-value branch of `isvalid.go`, opens `FORMAT-THROW-001`, and reports `incomplete` instead of done, naming the missing Invalid Date Oracle. The claim that the graph changes the action rests on the ranking rule (11.4) and the edge. A transcript of an agent doing this exists only after task 6.3.

Positive repair control (hand edit, Dev only): removing the `if d.IsZero() { return false }` guard from a copy of the demo-video port gives 118/118 and 27/27 on the two traces (file SHA-256 `cc3ea6f9…`, from `docs/rewe-research/requirements-review.md`). The example directory ships it as `ports/fixed-year1/`, labelled as a hand edit, so the demo can show a Status move from `failed` to `incomplete` without claiming an agent made the fix.

Provenance in the store: CALLS edges carry `kind` (`static` from the parser, `observed` from a recorded call, `inferred` from name matching), `commit`, `extractor`, `file`, `line`. Gates carry `candidateSha256`, `contractSha256`, `policy`, `engine`. Files carry `path` and `sha256`. A stale edge is any edge whose `commit` is not the Contract's source commit, or any gate whose `candidateSha256` is not the latest one for that Port. These keep `current=false` and stay in the store for `--history`.

### 7.2 Minimum schema

| Node | Key properties |
|---|---|
| `SourceUnit` | `id` (path#symbol), `file`, `sha256`, `commit`, `language` |
| `Entrypoint` | `id`, `surface` (function, cli, http), `public: true` |
| `Contract` | `id`, `version`, `sha256` |
| `Obligation` | `id`, `criticality`, `surface`, `status`, `reason`, `public` |
| `Port` | `id`, `pair`, `dir`, `candidateSha256`, `variant` |
| `Trace` | `file`, `sha256`, `entryDigest`, `cases` |
| `ParityGate` | `run`, `verdict`, `replayed`, `divergences`, `report`, `reportSha256`, `current` |
| `Witness` | `evidence`, `group`, `class`, `input`, `expected`, `actual`, `replayArgv` |
| `Receipt` | `file`, `sha256`, `status`, `createdAt` |
| `Revision` | `commit` or `candidateSha256`, `at` |

| Edge | From → to | Properties |
|---|---|---|
| `CALLS` | SourceUnit → SourceUnit | `kind`, `commit`, `extractor`, `file`, `line`, `current` |
| `EXPOSES` | Entrypoint → SourceUnit | |
| `REQUIRES` | Contract → Obligation | |
| `COVERS` | Obligation → SourceUnit | |
| `PORTED_AS` | SourceUnit → Port | |
| `CHECKED_BY` | Port → ParityGate | `obligation` |
| `REPLAYED` | ParityGate → Trace | |
| `FOUND` | ParityGate → Witness | |
| `ISSUED` | ParityGate → Receipt | |
| `AT_REVISION` | Port, SourceUnit → Revision | |

When the store is written: `rewa graph build` runs after `rewa check` (gates, Witnesses, Receipts), after a source index (CALLS, from the TypeScript compiler API in the deadline slice, scoped to the Contract's entries and their callers within the repository), and after an observed-call recording (P2). The deadline slice builds the example store in one step from committed files. The builder writes to a new path and then replaces the committed file, so no reader sees a half-written store.

Reopening from a new process:

```powershell
node dist/toolkit-cli.js graph next --caller pkgs/core/src/format/index.ts#format --store examples/date-fns-isvalid/rewa.rl --json
```

The command opens the store with `{ readOnly: true }`. The Relate docs say a writer lock refuses readers of a `.rl` file, so demos never run a writer and a reader together.

### 7.3 Index cost

Small store: 241 ms to build, 88 ms to reopen and query, 40,960 bytes (C11). The cost of the source index for date-fns is not measured. Task 4.2 measures it: build time, store bytes and nodes and edges per 1,000 source lines. The rebuilt file differs in bytes from the committed one, so tests compare query rows, not file hashes.

### 7.4 Judge trace-back

Every graph answer row carries `file`+`line` for CALLS (link to the pinned GitHub permalink), `report` and `reportSha256` for gates, the `trace` path with a line number for Witnesses, and the `replay` argv. A judge can (1) open the call site, (2) open the report JSON and find the case, (3) run the argv and see the same Status, and (4) run the printed Cypher with the Node binding.

### 7.5 The three queries

Query 1, port order (callees first; the client computes strongly connected components and topological order from the adjacency rows):

```cypher
MATCH (c:Contract {id: $contract})-[:REQUIRES]->(:Obligation)-[:COVERS]->(u:SourceUnit)
OPTIONAL MATCH (u)-[e:CALLS]->(d:SourceUnit)
WHERE e.current = true
RETURN u.id AS unit, collect(DISTINCT d.id) AS callees
```

Query 2, impact of a change (P1):

```cypher
MATCH p = (caller)-[:CALLS*1..6]->(u:SourceUnit {id: $unit})
WHERE all(r IN relationships(p) WHERE r.current = true)
OPTIONAL MATCH (o:Obligation)-[:COVERS]->(caller)
RETURN DISTINCT caller.id AS caller, length(p) AS hops, o.id AS obligation, o.status AS status
ORDER BY hops, caller
```

Query 3, best next counterexample:

```cypher
MATCH p = (start:SourceUnit {id: $node})-[:CALLS*0..3]->(u:SourceUnit)<-[:COVERS]-(o:Obligation)
WHERE all(r IN relationships(p) WHERE r.current = true)
  AND o.status IN ['failed', 'incomplete']
OPTIONAL MATCH (u)-[:PORTED_AS]->(:Port)-[cb:CHECKED_BY]->(g:ParityGate {current: true})-[:FOUND]->(w:Witness)
WHERE cb.obligation = o.id
RETURN o.id AS obligation, o.criticality AS criticality, o.status AS status, o.reason AS reason,
       o.public AS public, length(p) AS hops, w.evidence AS evidence, w.input AS input,
       w.expected AS expected, w.actual AS actual, w.replayArgv AS replay
```

The client then ranks by Requirement 11.4 and truncates at 2,000 tokens. Variable-length paths and `all(... relationships(p) ...)` ran on Relate 1.6.0 on 2026-12-10.

### 7.6 Context budget

Tokens are counted with `o200k_base` (the tokenizer of the benchmark model family), through the `gpt-tokenizer` npm package pinned in task 4. If the package is not approved, the fallback is a byte cap of 8,000 UTF-8 bytes, recorded in the answer as `"budget": "bytes"`.

### 7.7 Flat control and blind ablation

The control has the same facts in `rewa.flat-index/1` JSON (arrays of nodes and edges with the same properties). The same three queries are implemented in TypeScript over the arrays, and an optional SQLite file is built from the same JSON. The `rg` variant lets the agent use `rg` and `jq`/`node -e` over the flat JSON and the source, and no REWA query.

The starting point is C12: on the given lookup, both returned the same answer. Task 4.3 reproduces it as a test. The blind ablation (P1, 48 USD cap, separate approval):

- 12 Dev cases, fixed before the run, with no task from the Test split. 3 with an alias import (`import { isValid as v }`), 3 with several callers, 2 with an old revision where the stored edge is stale, 2 negative controls (the change does not reach any public Obligation), 1 indirect re-export, 1 single-function control. Each has a seeded Candidate bug with a known Oracle.
- Arms: C-relate (graph queries) against C-flat (flat queries) against C-rg (shell search over the flat JSON). Same model, prompt and Candidate. A 2,000-token retrieval cap, at most 3 retrieval calls, the same wall limit. The prompt hides the caller name, the Witness value and the answer.
- Metrics: real regressions found (confirmed by independent replay), false alerts, bytes and tokens loaded, model turns, index build and update time (amortized and per change), time to a passing fix, and severe misses caused by a stale edge.
- Decision rule, fixed now: the graph enters the default retrieval path only if C-relate (a) finds at least 2 more real regressions than C-flat at the same budget, or (b) finds the same number with at least 20% less context or time, and (c) in both cases misses no severe regression because of a stale edge.

### 7.8 What happens on a tie

If the ablation ties, the README states what Relate showed: one inspectable file that a second process reopens, provenance on every edge, variable-length reachability in one query, and history kept across revisions. The default retrieval backend for the product then stays flat, and Relate stays the store of record that the flat index is exported from. That keeps one writer and one schema. The decision is recorded in the README Roadmap with the ablation table.

## 8. Benchmark protocol

### 8.1 Unit of success and arms

The unit is one independent repository: one source SHA, one destination and version, one frozen Contract, one budget and one preregistered primary attempt. Project_Pass is all-or-nothing (glossary). A library with 100 functions is one project, not 100.

Arms (Requirement 18): A, the coding agent alone; B, the same agent plus Twinport pinned at `af24bfb` with its 37-Skill plugin; C, the same agent plus REWA pinned by commit and bundle hash. The Relate ablation is C with the Flat_Index. All arms get the same model and effort, prompt, fixtures, permissions, toolchain image, quota, wall limit (120 minutes in Final) and stop rule. Second model generators and SIE are off unless a cell says so, with their full cost counted. User-level instruction files are isolated (C16).

### 8.2 Splits and sampling

| Split | Content | Use |
|---|---|---|
| Regression and Dev (history) | The 27 Twinport tasks (15 Dev, 12 Test, all opened) | Adapter regression, the C14 rescore, never Final |
| Function-level Dev | About 400 functions from licensed repositories outside every project split | Adapter probes and Policy work. Not a headline metric |
| Public tables | RepoMod-Bench (21 cases, its grader, mean hidden-test pass), RepoTransBench subset (its metric), MigrationBench and FreshBrew subsets for Java upgrades | External comparison, each in its own table |
| Pilot | 6 repositories: 3 port, 3 upgrade, one per size class | Infrastructure gate |
| Dev | 24 repositories (the 6 Pilot ones may reappear) | Iteration, variance (3 seeds on 6 projects) |
| Final | 100 independent repositories, each used once | One preregistered run |

Final strata (preregistered, changed only before the split is locked): 50 port (15 Py→Go, 15 TS→Go, 10 JS→TS, 10 Py→TS) and 50 upgrade (20 Java/JDK including at least 5 jumps of 9 or more versions, 15 Python, 15 Node). Within each 50: 15 pure libraries, 20 CLIs or modules with state or files, 15 services or workflows with a DB, events or I/O. Then size classes (under 10K, 10K to 50K, over 50K LOC), dependency depth and runtime age. Each upstream, fork and dataset derivative appears in at most one split. Exclusions are decided before the lock: no license, dependencies do not install, the source is flaky after the Oracle rules, or no public surface. Exclusions are published with a reserve list in order. If an adapter for a stratum does not exist at Final time, its projects stay in the sample and count as failed for every arm that cannot handle them.

### 8.3 Contracts, Oracles and sealing

- The Contract_Owner and an Oracle author lock each Contract before any agent sees the task. Fixtures come from upstream suites, docs, regression issues, permitted logs, state snapshots and workload profiles, plus generated boundaries and property or metamorphic checks. Each fixture records provenance, seed, sampling weight, redaction and digest.
- Each project has visible fixtures for repair. Hidden Final fixtures come from another source, session or seed. The overlap rate with visible fixtures (canonical input plus environment) is published.
- Controls before the lock: source-against-source passes. Seeded regressions (one boundary, one error, one effect) are caught. Source repeated 5 times on hard strata is stable (Requirement 19.8).
- Isolation: the agent and the Hidden_Scorer use different identities, containers and mounts. The scorer reads an immutable Candidate snapshot and the sealed Oracles, with network off. Everything is hashed: source, Candidate, lockfiles, MCP binary, adapters, toolchain, Contract, scorer, ledger and traces. Parallel agents never share a vault process (a lesson from the Twinport vault design).
- After a scorer-side infrastructure failure, at most one replay of the same artifact is allowed, and only when the reference control failed too. A flaky Candidate is never dropped.

### 8.4 Ledger, completeness and claims

The Run_Ledger appends planned cells, attempts, timeouts, refusals, retries, missing cells and scorer revisions (Requirement 19.6). A completeness check runs over project × arm × replicate (19.7). This fixes the Twinport gap where `scripts/loop.ts` could treat a step as done from a `stopped` field while `bench` still reported unpaired arms. Each run records the agent's structured completion claim (`{"done": true, "evidence": "<receipt path>"}` in the final message) apart from the exit code. False completion counts runs that claimed done and failed.

### 8.5 Metrics and statistics

Per arm: Project_Pass over all projects; false completion (over all projects and over all claims); regressions by severity (S1 data loss or access, S2 business result, S3 interface); root causes; divergent cases; total USD; USD per Project_Pass, including failed runs; tokens by type; time to qualified port; human time to write Contracts. Time to qualified port is measured from task start to the first Candidate snapshot that the Hidden_Scorer passes. Snapshots are graded after the run, so the agent never sees hidden results. The report shows pass rate over time, the restricted mean time-to-pass with failed runs censored at the limit, and the median and p90 when enough runs pass.

Runtime performance is measured only on passed projects, with the same data and machine: 5 warmup and 20 measured runs in random order, cold start, p50/p95/p99 latency, throughput, CPU time per request, peak RSS and I/O bytes.

Statistics: exact McNemar on paired Project_Pass (C against A primary, C against B secondary). Paired bootstrap by repository, stratified by split stratum, with 10,000 resamples for cost and time ratios. Holm correction across the three primary metrics. Even 90/100 has a Wilson 95% interval of 82.6% to 94.5%. A lower bound above 90% needs about 96/100 (Wilson lower bound 90.2%).

### 8.6 Publication rules (fixed before Final)

| Claim | Allowed only if |
|---|---|
| "Reaches 90/100 on the REWA Final set" | C has at least 90 Project_Pass, and no passed project has a known required failure |
| "More correct than A" | The paired Project_Pass difference is positive, with McNemar p < 0.05 after Holm |
| "Cheaper than A" | The upper 95% bound of the total-USD ratio C/A is below 1. The practical target is at least 15% lower |
| "Faster than A" | The upper bound of the time-to-qualified-port ratio is below 1. The practical target is at least 15% lower |
| "More correct, cheaper and faster" | All three of the above hold. The practical targets are at least +10 points, -15% USD and -15% time |
| Best published result on a named benchmark | Same benchmark, grader, metric, attempts and budget class as the cited result, run by us, with both results and links in one sentence |

If quality rises and cost rises too, the allowed statement is "C passed N more projects at X% more total USD". If a confidence interval includes no difference, report the observed values with "no significant difference". The Iteration 1 Twinport result falls under that rule today.

## 9. Budget and stage gates

These are proposed caps that need the owner's approval per stage (Requirement 21). No paid run starts in this turn.

| Stage | Cells and assumptions | Cap | Opens when | Stops when |
|---|---|---|---|---|
| 0 Offline | Stored ports, traces, year-0001, flat control | 0 USD model | Now | n/a |
| 1 Smoke | 2 Dev units × 3 arms × 1 = 6 runs, at most 2 USD and 1,200 s each. Expected about 3.4 USD from Iteration 1 means | 12 USD | Tasks 2 to 5 pass, approval file exists | Missing cost log, or neither CLI nor MCP yields evidence |
| 1b Agent ablation | 12 cases × 2 arms, at most 2 USD each | 48 USD | Stage 1 passes | Rule 7.7 decided |
| 2 Pilot | 6 repos × 3 arms = 18 runs, at most 10 USD and 60 min each | 180 USD | Project drivers (task 10) pass seeded controls | Infrastructure gate fails: ledger complete, at least 95% of checks valid, every severe seeded control blocked, every stale Receipt refused |
| 3 Dev | 24 × 3 = 72 runs, at most 15 USD and 90 min each; optional 36 seed repeats | 1,080 USD (+540) | Pilot gate passes | C gains fewer than 3 projects over B, a new severe regression appears, or C's total USD or time exceeds A |
| 4 Final | 100 × 3 = 300 runs, at most 25 USD and 120 min each; compute up to 600 agent-hours plus grading, budgeted apart | 7,500 USD | Dev gate passes, preregistration committed, separate approval with recalibrated estimates | One run, no top-up for any arm |

The hard cap is enforced by gateway or quota accounting. Reserve the expected output of runs in flight. A cell starts only if spent plus reserved plus its cap fit the stage cap.

## Error Handling

Section 10 in cross-references.

| Situation | Behavior | Exit |
|---|---|---|
| Contract fails schema | List JSON pointers | 2 |
| Oracle missing on a required Obligation | That Obligation `incomplete(missing-oracle)` | 3 if no failure |
| Trace digest mismatch | `incomplete(oracle)` with expected and actual digest | 3 |
| Candidate build fails | `failed(build)` with the compiler's first 20 lines | 1 |
| Candidate not callable at the contracted surface | `incomplete(invocation)` with the adapter reason | 3 |
| Toolchain missing | Usage error with the `doctor` fix line | 2 |
| Relate binding missing | Graph commands fall back to `--backend flat` and print that they did | 0 |
| `.rl` locked by a writer | Report the lock and retry hint, never open read-write | 2 |
| Receipt digest mismatch | `invalid` with fields | 4 |
| MCP tool timeout | Error object with CLI argv (5.10) | n/a |

## 11. Contest plan and Submission_Package

### 11.1 Time

Rules check (2026-12-10): the Contest Period ends 2026-12-11 18:00 PST, which is 2026-12-12 02:00 UTC and 09:00 ICT. At 2026-12-10 19:00 ICT, 38 hours remain. Judging runs 2026-12-12 to 16, and winners are announced 2026-12-17. The repository must stay public with topic `relate` until then.

### 11.2 Eligibility and separation from Infer-a-thon

- Twinport's first commit `c47bb98` (2026-12-08T00:39Z) is after the 2026-11-11 start, so the code base started within the Contest Period. It was built for the Infer-a-thon (Superlinked SIE). The Rules allow reusing your own earlier code with disclosure, and they judge only work done in the period. The Overview says entries may extend existing projects.
- Proposal: submit REWA as the Relate entry from this repository, on a release branch cut from `feat/rewa-specs` after the deadline slice. The disclosure names Twinport (2026-12-08 to 2026-12-10, commits `c47bb98..af24bfb`) as reused code, and the REWA work (contracts, receipts, graph, demo) as new, by commit range after `af24bfb`. The Infer-a-thon entry stays at `feat/submission-upgrade`/`9860492`, which is the milestone; it is not rewritten.
- Risk: the same repository serves two contests. The Rules do not forbid that. If the owner wants certainty, ask the organizers in writing through the Devpost contact before submitting. Renaming the repository does not make the project new.
- Repository name: keep `ducvuathuduc/twinport` until after judging (renaming during judging breaks the submitted link, even with GitHub's redirect). Add topics `relate` and `relate-neo4j-hackathon` (owner).

### 11.3 Rubric map

| Criterion (points) | Judge action | Evidence | Missing now |
|---|---|---|---|
| Relate and connected context (30) | Open `examples/date-fns-isvalid/rewa.rl` read-only, run `rewa graph next --caller …format`, see the CALLS edge lead to the open caller Obligation, rerun the printed Cypher | Committed store, Cypher in output, provenance fields | Tasks 4.1 to 4.4 |
| Functionality and completeness (25) | Run the demo script: fail on `1e21`, pass 118/118, fail on 0001-01-01, `incomplete` for `format`, `invalid` Receipt after a one-byte edit | `scripts/rewa-demo.ps1` output | Tasks 2, 3, 6.1 |
| Usefulness (20) | Read the README top: who it is for (owner of a port or upgrade), the bug (a port that passes its own tests), how to see it | README | Task 6.2 |
| Documentation and reproducibility (15) | Follow Setup and run from a clean clone, with no key | README, clean-clone checklist (11.6) | Task 6.4 run on a second machine or clean folder |
| Creativity (10) | See the graph hold obligations and receipts, not only calls. A caller's normalization opens its own Obligation | Section 7.1 rule, query 3 | Task 4.2 |

### 11.4 Demo script (about 90 s, real terminal output only)

| Time | Shows | Command |
|---|---|---|
| 0 to 12 s | The legacy Go port passes 5/5 of its own tests | the existing cast `docs/demo-recording/isvalid.cast` (replayed, not re-recorded) |
| 12 to 30 s | Open the store from a fresh process: `format → isValid`, the open Obligations, the Cypher | `rewa graph next --caller …#format --store examples/date-fns-isvalid/rewa.rl` |
| 30 to 45 s | Check the legacy port: `ISVALID-RANGE-001 failed`, `1e21` false/true, exit 1 | `rewa check --contract … --candidate examples/date-fns-isvalid/ports/legacy` |
| 45 to 60 s | Check the corrected port: RANGE passes 118/118, YEAR1 fails on 0001-01-01, FORMAT incomplete, Status failed | `rewa check … --candidate …/ports/corrected` |
| 60 to 75 s | The agent's decision, only if task 6.3 recorded a real transcript. Otherwise the ranked `graph next` rows with the replay argv | transcript excerpt or command |
| 75 to 90 s | Edit one byte, `rewa verify` says `invalid candidateDigest`, exit 4 | `rewa verify …` |

### 11.5 README plan

The current layout and rules (mapped from `README.md` and `scripts/lib/readme-structure.ts`): a centered div with `docs/assets/readme/logo.png`, an H1 `<Name>: <tagline>`, a bold pitch, a paragraph of at most 3 sentences, 4 `flat-square` badges (stars, npm, license, tests), 3 `for-the-badge` buttons (Get started, Docs, Benchmark), a hero image with a `<sub>` caption, then 11 H2 sections. Showcases hold at least 4 cards titled `<Subject>: <what happened>`, each with a linked image and "Read the case study" into `docs/evidence/`. "How … works" holds 4 numbered steps with bold leads. No contest names appear in the README.

New H2 order: What REWA does · Get started · Showcases · How REWA works · How REWA uses Relate · What you can rewrite · Also in the box · Roadmap · Questions · Documentation · Community · Contributing · License. "How REWA uses Relate" answers the Devpost template (mode, why, what the graph models, where the data lives). Task 1.2 updates `EXPECTED_H2`, the H1 rule and the product name in `readme-structure.ts`. Until then `npm run readme-check` reports those rules (recorded in 12.4). The existing images stay, with captions that name them Twinport runs. A new hero image is task 6.5 (P1 if time is short).

### 11.6 Clean-clone checklist (judge path, no key)

1. Windows, macOS or Linux with Node.js 22 or later, Git, and Go 1.23 or later.
2. `git clone https://github.com/ducvuathuduc/twinport.git` and `cd twinport`.
3. `npm ci` (installs `@relate/relate` 1.6.0 with native bindings) and `npm run build`.
4. `git clone https://github.com/date-fns/date-fns.git vendor/date-fns`, then `git -C vendor/date-fns checkout --detach a9739fb3e5384a810e90d7376446f6d84ecc5029`.
5. `pwsh scripts/rewa-demo.ps1` (or `node scripts/rewa-demo.mjs`) prints the six results of 11.4, each with its exit code.
6. Without Go, the graph steps and `rewa verify` still run, and the checks print `incomplete(toolchain)`.
7. No step needs an API key. Paid features (`twinport port`) name StepFun `step-5` and the variable `STEPFUN_API_KEY`.

### 11.7 Disclosure text (draft for Devpost)

"REWA reuses Twinport, which the same team built from 2026-12-08 to 2026-12-10 (commits `c47bb98..af24bfb`, MIT): the record, replay, fuzz and gate engine, four language pairs, the MCP server and the plugins. New for this entry: behavior Contracts with Obligation IDs, `rewa check`, digest-bound Receipts and `rewa verify`, and the Relate evidence graph with its three queries and flat control (commits after `af24bfb`). Relate 1.6.0 (Apache-2.0) runs embedded through the Node binding with a single-file store. Third-party code: date-fns (MIT) as the example source, the MCP TypeScript SDK, zod, fast-check and vitest. AI tools: Kiro (Claude Opus 5.5) wrote specs and reviewed code, CodeBuddy CLI wrote code from Kiro's briefs, and Codex CLI with gpt-6.2-sol ran the December 9 benchmark. The demo makes no model call."

### 11.8 Owner-only steps

Push the release branch and merge it to the default branch. Set the topics `relate` and `relate-neo4j-hackathon`. Record and upload the video (public, no login). Fill the Devpost form: title, description, repo link, setup, demo link, capabilities used, tools, disclosure. Submit before 2026-12-12 08:00 ICT, one hour before the hard deadline. Optionally ask the organizers about two-contest reuse.

### 11.9 Schedule and critical path (ICT)

| Window | Work | Owner |
|---|---|---|
| Dec 10, 21:00 to Dec 11, 03:00 | Tasks 1, 2 (Contract, check, Status) | CodeBuddy, Kiro review |
| Dec 11, 03:00 to 08:00 | Task 3 (Receipt, verify), task 4.1 (example files) | Kiro (hard logic), CodeBuddy tests |
| Dec 11, 08:00 to 14:00 | Task 4 (graph build, queries, flat control, bundled store) | CodeBuddy, Kiro review |
| Dec 11, 14:00 to 18:00 | Task 6.1 demo script, 6.2 README update, 6.4 clean-clone run | Kiro |
| Dec 11, 18:00 to 23:00 | Video recording and edit, Devpost draft | Owner, Kiro script |
| Dec 12, 00:00 to 08:00 | Buffer, push, topics, submit | Owner |

Critical path: Contract → check → Receipt → graph store → demo script → video → submit. Cut order if late: (1) query 1 `order`, which goes to the Roadmap; (2) the TypeScript-compiler call extractor, replaced by hand-written CALLS facts with `kind: "static"` and the file and line checked by a test; (3) the `rewa` bin alias, so the demo runs `node dist/toolkit-cli.js`; (4) the new hero image; (5) the agent transcript in the video. Never cut: Status rules, the Receipt invalidation, the committed store, the flat control test, and README honesty about the tie.

## Testing Strategy

Section 12 in cross-references.

### 12.1 Layers

- **Unit and property tests** (vitest and fast-check, at least 100 runs each) for the pure parts: Contract canonical digest, schema validation errors, Status roll-up, classification, grouping and paging, Candidate_Digest and Verifier, the graph query reference models and flat equivalence, loop stop rule, ledger completeness, budget gate, claim gate.
- **Integration tests** on the committed example: `rewa check` on the two stored ports and the year-0001 trace (needs Go; skipped with a printed reason when Go is absent), `rewa verify` after a one-byte change, graph read from a second process, CLI against MCP parity (P1).
- **Smoke**: the demo script from a clean clone (task 6.4), timed against Requirement 3.3.
- **Not property-tested**: README content, host setup files, sandbox OS integration and benchmark logistics. Those use example tests, transcripts and review.

### 12.2 Seeded controls

The probe suite (P1) and the deadline-slice integration test both include: a missing Oracle, a stale Receipt, a CRLF-only change, a trace with a changed byte, and a Candidate calling `node` (P1).

### 12.3 Tooling

`npm run typecheck`, `npm test`, `npm run build`, `npm run build:scripts`, `npm run readme-check`, `npm run evidence-check` and `npm run secret-scan`. The Relate binding is an optional dependency. Tests that need it skip with a printed reason when it is absent, and CI installs it.

### 12.4 Runs made while writing this spec (reference machine)

Windows 11, Node v22.23.5, Go 1.27.4 at `~/.local/go/bin`, PowerShell 7, 2026-12-10:

- `node dist/toolkit-cli.js gate … --trace <legacy trace> --port-dir <legacy port>`: exit 1, 10 divergences, 24.9 s. The same with the corrected port: exit 0, 8.3 s.
- `node dist/toolkit-cli.js record … --budget 0 --fixture <5 inputs>`: digest `796b3541…`, 5 real and 22 generated cases. `gate` on both corrected ports: exit 1, 1 divergence each.
- `node docs/rewe-research/relate-smoke.cjs read docs/rewe-research/impact.rl`: exit 0, the expected rows. `build` to a new path: 241 ms, then `read`: 88 ms.
- Variable-length Cypher on `impact.rl` via `@relate/relate` 1.6.0: rows returned.
- README checks after the rewrite: see the handoff report.

## Correctness Properties

Each property is a fast-check test with at least 100 runs, tagged `Feature: rewa, Property N`.

### Property 1: Contract round trip and canonical digest

*For any* valid Contract value, serializing and parsing it returns an equal value. Its Contract_Digest is the same for every key order and whitespace layout. Changing any single leaf value changes the digest.

**Validates: Requirements 2.1, 2.2, 2.3, 2.5**

### Property 2: Schema errors point at the mutation

*For any* valid Contract and any single schema-breaking mutation at path P (a removed required field, a wrong type or an unknown enum value), validation fails and one reported error carries JSON pointer P.

**Validates: Requirements 2.4**

### Property 3: Status roll-up equals the reference function

*For any* list of Obligations with criticality and per-Obligation outcomes, the computed Contract Status equals the reference function of section 5.5. Optional Obligations never change it. A required Obligation with no Oracle forces at least `incomplete`.

**Validates: Requirements 2.6, 5.1, 5.2, 5.3, 5.4, 5.5, 5.7, 24.1**

### Property 4: Status is monotone

*For any* Contract result, changing one required Obligation from `passed` to `incomplete` or `failed`, or from `incomplete` to `failed`, never improves the Contract Status. The project Status equals the Status of the concatenated Obligation list.

**Validates: Requirements 5.4, 5.6**

### Property 5: Excluded inputs do not change the verdict

*For any* check result, adding cases whose inputs match an `exclude` rule leaves every Obligation Status unchanged and raises `counts.excluded` by the number added.

**Validates: Requirements 2.8**

### Property 6: Status to exit code mapping

*For any* Status, the exit code is 0 for `passed`, 1 for `failed` and 3 for `incomplete`. The map is injective, and no Status maps to 2 or 4.

**Validates: Requirements 3.4, 5.7**

### Property 7: Grouping partitions divergences

*For any* multiset of classified divergences, the root-cause groups partition it: every divergence is in exactly one group, the group counts sum to the total, and each Witness belongs to its group and is minimal under the shrink order.

**Validates: Requirements 4.7, 4.2**

### Property 8: Evidence pages reassemble

*For any* group of N cases, `evidence show` pages have at most 20 cases each, and their concatenation in page order equals the group in its stored order.

**Validates: Requirements 4.8**

### Property 9: Check_Result and Receipt round trip

*For any* generated Check_Result or Receipt, it validates against its JSON Schema, and serializing then parsing it returns an equal value.

**Validates: Requirements 4.1, 6.1**

### Property 10: Any Candidate change invalidates the Receipt

*For any* Candidate tree, Receipt and single mutation of the tree (one byte changed, a file added, removed or renamed, or a line ending changed) outside `candidateExcludes`, the Verifier returns `invalid` and names `candidateDigest`. A change only inside `candidateExcludes` leaves the Receipt valid.

**Validates: Requirements 6.2, 6.3, 24.2**

### Property 11: Verifier decision table

*For any* Receipt and Contract pair, the Verifier returns `invalid` when any digest differs, otherwise `incomplete` when a required Obligation of the Contract is absent from the Receipt, otherwise the Receipt Status. Text fields outside the schema have no effect.

**Validates: Requirements 6.4, 6.5, 6.7**

### Property 12: No secrets or home paths in Receipts

*For any* environment with a generated home path and generated secret-shaped variables, the written Receipt contains neither the home path nor any variable value.

**Validates: Requirements 6.8**

### Property 13: Classification is total and exclusive

*For any* pair of source and target observations, with a Policy and a Contract, the classifier returns exactly one class of section 5.7.

**Validates: Requirements 7.1, 7.2**

### Property 14: Type-tag observability is a metamorphic switch

*For any* numeric case where both values are equal under the numeric Policy, flipping the target's `int`/`float` tag adds no divergence when `typeTagObservable` is false, and adds exactly one `port-behavior` divergence when it is true.

**Validates: Requirements 7.3, 7.4**

### Property 15: Stale facts never answer a current query

*For any* sequence of graph writes over revisions, a query without `--history` returns only edges and gates whose digests match the latest source commit, Candidate_Digest and Contract_Digest. With `--history` it returns all of them.

**Validates: Requirements 10.4, 10.5**

### Property 16: Port order is a topological order of the condensation

*For any* generated call graph with cycles, query 1 returns groups that are exactly its strongly connected components, in an order where every callee group comes before each of its caller groups.

**Validates: Requirements 11.1**

### Property 17: Impact equals reverse reachability

*For any* generated call graph, query 2 returns exactly the set of nodes that reach the unit through current CALLS edges (reference: breadth-first search on the reversed graph).

**Validates: Requirements 11.2**

### Property 18: Ranking and budget of `graph next`

*For any* set of open Obligations, `graph next` lists them in the order of the four keys of Requirement 11.4. Every page fits the token budget, and concatenating the pages by cursor gives the full ranked list.

**Validates: Requirements 11.3, 11.4, 11.5**

### Property 19: Relate and flat backends agree

*For any* generated fact set written to both backends, queries 1, 2 and 3 return byte-identical normalized answers.

**Validates: Requirements 12.1, 12.2, 12.3**

### Property 20: Repair loop stop rule

*For any* sequence of verify-round outcomes, the loop stops at the first `passed`, or at round 5, or at the second round in a row with identical groups and counts, whichever comes first.

**Validates: Requirements 15.1**

### Property 21: USD per Project_Pass counts every run

*For any* list of runs with costs and outcomes, USD per Project_Pass equals the sum of all run costs divided by the number of passes, and is reported as undefined when there are no passes.

**Validates: Requirements 15.4**

### Property 22: Delta scoping

*For any* inputs, golden observations, Candidate observations and approved Deltas, an input inside a Delta predicate is compared with the Delta Oracle, and every other input is compared with the golden observation. A difference outside every Delta yields `unapproved-delta`, and a Delta without approval is ignored.

**Validates: Requirements 2.7, 17.3, 17.4**

### Property 23: Ledger completeness

*For any* planned grid of project × arm × replicate and any ledger, the reported missing cells are exactly the grid cells with no ledger record, and each is counted as a failed project.

**Validates: Requirements 19.7**

### Property 24: Budget gate

*For any* sequence of cell starts, costs and reservations, no cell starts when spent plus reserved plus the cell's cap exceeds the stage cap.

**Validates: Requirements 21.2**

### Property 25: Claim gate

*For any* metric estimates with confidence intervals, the claim function allows "cheaper" or "faster" only when the upper bound of the ratio is below 1, and allows "more correct" only when the paired difference is positive with adjusted p below 0.05. It allows no claim on a metric whose interval includes no difference.

**Validates: Requirements 20.3, 20.4, 20.5**

## 13. Rejected decisions

| Rejected | Reason |
|---|---|
| A framework for whole-project rewrites before the contest | No driver for state or effects exists, and no measured case needs one yet (3.1 C) |
| Graph as a required part of `check` | Same lookup result as flat (C12). `check` must run without the binding |
| Loosening float tolerance or casting all numbers to float to raise scores | It hides real type differences on targets where the tag is observable (1.3) |
| Counting divergent cases as the headline | One root cause appeared up to 224 times. Report root causes and Project_Pass |
| Using exit code 0 or an agent's "done" as success | 24/24 exited 0 (C4) |
| A 100-project claim built from 100 functions | The unit is the repository (8.1) |
| Renaming the repository before judging | It breaks the submitted link and does not make the project new |
| Keeping 37 Skills per plugin | No evidence they help, and they likely cost input tokens (C7) |
| Claiming the graph "changes agent decisions" from a hand-made query | Only a blind transcript can show it (7.1 step 4) |

## 14. Self-review of four situations

| Situation | Requirement | Product decision | Acceptance test |
|---|---|---|---|
| An agent reports done while a required Oracle is missing | 2.6, 5.3, 6.5, 24.1 | D3, D4: Status `incomplete` never rolls up to `passed`, and the Verifier decides, not the agent | Property 3, Property 11. Integration: the demo Contract with `FORMAT-THROW-001` (`oracle: null`) gives exit 3 from `rewa verify` even when the agent wrote "done" (task 3.3) |
| A Candidate changes after the gate passed | 6.2, 6.3, 24.2 | D4: digest-bound Receipt, recomputed by CI | Property 10. Integration: a one-byte edit to `ports/corrected/isvalid.go` gives exit 4 `candidateDigest` (task 3.3, demo step 75 to 90 s) |
| Graph and JSON find the same evidence | 12.3, 12.4, 24.3 | D7 and section 7.8: report the tie and claim no retrieval gain. The default retrieval backend follows the ablation rule | Property 19. Integration: the task 4.3 test asserts identical normalized answers on the bundled facts. A README check asserts that the tie sentence is present (task 6.2) |
| The deadline leaves time for one use case | 24.4 | D1 and the cut order of 11.9 | Task plan review: tasks 1 to 4 and 6 cover only `isValid`. Every other surface is in the README Roadmap (task 6.2 check) |

## 15. Assumptions the owner must confirm

1. Submit REWA from the existing repository `ducvuathuduc/twinport` with a Twinport reuse disclosure, rather than from a new repository. Decide whether to ask the organizers first.
2. `@relate/relate@1.6.0` becomes an optional dependency (native binary, Apache-2.0).
3. The `rewa` bin is added next to `twinport` now. The npm package name stays `twinport` until a name and trademark check for "REWA" is done (the earlier project ran a USPTO search for Twinport, task 1.3 of that spec).
4. `docs/rewe-research/` is committed as the research record (it holds the prototype store and the year-0001 result), or kept local while `examples/date-fns-isvalid/` gets copies.
5. A real agent transcript for demo step 60 to 75 s needs one paid or subscription agent run on Dev (task 6.3). Approve it, or the video shows the query rows only.
6. Approval of stage caps (section 9) is deferred until after the contest.
