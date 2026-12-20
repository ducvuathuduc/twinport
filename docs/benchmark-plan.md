# Benchmark plan

## Reproduce a port review

From a built checkout, use `npm run benchmark` for every target or `npm run benchmark -- rust` for just Rust. Use Node 22+, Go 1.23+, rustc with a linker and Python 3 for the full run. This offline check needs no model or network. Each JSON line identifies the port, its digest, expected and observed decisions, table and sequence failures, and whether a native regression was verified.

| Seeded case | Mistake | Expected observation |
| --- | --- | --- |
| correct | Unchanged implementation | Pass |
| entity | Apostrophe encoded as hex instead of decimal | Fail exact text comparison |
| unicode | Non-ASCII character discarded | Fail Unicode input |
| debug | Extra logging | Fail side-effect policy |
| cache | Repeated call returns raw input | Pass table, fail ordered calls |
| boundary | Special case for `a<&` | Pass table, fail required reviewer sequence |

On Windows x64, Go, Rust and Python each accepted their control, rejected the five faulty ports and emitted four native regressions. Output-only failures have no value mismatch to reduce. These are deliberately constructed examples. They measure detection on this caller and cannot estimate an AI model's error rate. A missing compiler or a broken fixture fails the benchmark.

## Agent-written ports

Run `npm run benchmark:agents` from a built source checkout. This command replays frozen submissions without making new model calls. The source folder `bench/agent-ports` contains the exact inputs, both submissions per task, license notices, SHA-256 pins and the scorer. The npm package omits the benchmark corpus.

Two coding agents independently translated public functions from toidentifier, encodeurl, range-parser, negotiator and ipaddr.js. The first four allowed local comparisons. The last was a separate first-draft task with just the source, compiler and three examples. On Windows with Rust 1.100.1 and Node 22.23.5, all ten submissions matched 22 example checks and 272 additional checks across both agents. No counterexample was found in this pilot. It does not measure the effect of REWA on an agent. Only the original tasks were new to the evaluation set. These inputs are now public regression data.

## Step 5 paired pilot

From the source checkout, `npm run benchmark:paired` replays saved Rust outputs locally. Add `-- --audit` to test new inputs or `-- --audit --control` to compare the same development inputs with and without scheduled replay. No inference runs in these commands. The fixtures and full method are in `bench/paired/` in the source tree.

One repair per side yielded eight of twelve tasks on both sides. The two arms disagreed on Axios and Marked. A follow-up using the same tasks and a second repair plus a development-test fallback yielded eight and ten. On a separate set of 240 inputs collected after freezing the submissions the corresponding scores were nine and eight after one repair, then nine and ten after the fallback. This is a small function-level experiment. It does not establish better migration accuracy across projects.

## Research questions

| Question | Experiment | Status |
| --- | --- | --- |
| A. Does REWA catch wrong candidates better? | Benchmark 1, fixed candidates | Run offline, [results](../bench/fixed-candidates/README.md) |
| B. Does REWA help an agent fix code correctly? | Benchmark 2, agent arms | Designed, needs a model budget |
| C. Does REWA save time, tokens or money? | Benchmark 2 and 3 secondary metrics | Designed |
| D. Does the rewritten software run better? | Benchmark 4, runtime performance on passed candidates only | Designed |

## Benchmark 1 · fixed candidates (offline)

Same candidates, oracle, toolchain, seed and timeout for every arm. Script baselines get the call and process budget the unified review spent on each candidate. Arms: REWA unified, REWA 6d2d1fe, REWA 378150a, table once, table twice, random calls in one process, random sessions in fresh processes. Metrics: true positives, false PASS, true negatives, false FAIL, incomplete, witness length, calls, time. Candidates seen during development are Dev data, not a holdout. Run with `node bench/fixed-candidates/run.mjs OUT`.

## Benchmark 2 · agent effectiveness (needs approval)

Arms: A agent with ordinary test tools, B agent with Twinport at af24bfb, C agent with REWA unified pinned by commit and binary hash. Optional D, a later REWA release. Identical model, reasoning effort, prompt, task, starting code, runtime, permissions, wall limit, token budget, cost cap, repair attempts and stop rule. User-level instructions isolated per arm and recorded. Arm order randomized per block with a stored seed. Requested and returned model names recorded. The scorer runs separately, network off, on an immutable copy, with hidden checks the agent never sees.

Reported separately: agent claimed done; candidate builds; passes public tests; passes hidden checks; passes every required obligation. The agent's exit code is never the score.

## Benchmark 3 · does a reduced test help repair (needs approval)

Matched pairs: arm A gets the ordinary failure message, arm B the same failure plus the reduced sequence and native Go test. Everything else equal. Metrics: correct on first attempt, correct at the end, repair rounds, tokens, time to a verified fix, new regressions, whether the test is kept, fixes that overfit the public data.

## Benchmark 4 · runtime performance

Only candidates that passed the correctness gate. Original vs candidate (vs optimized candidate). Same inputs, warm-up, sample count, alternating order and output checksum. Report p50/p95/p99 latency, throughput, CPU time, peak memory, allocations, startup, binary size and build time separately from process start, serialization and I/O. No language-level conclusion from one fixture.

## Pilot, Dev and Final (Requirements 18–21)

- The 27 Twinport tasks are regression and Dev data only.
- Pilot: the first 6 Dev repositories. Dev grows to 24. Final: 100 repositories disjoint by upstream, fork and dataset family.
- Before any Final run, commit a preregistration: sampling frame, strata, inclusion and exclusion rules, seeds, run order, primary metrics, scoring policy, budget, stop rules, contract and oracle digests.
- Every project passes a source-against-source control and catches its seeded regressions before it enters a split.
- Append-only ledger: one record per planned cell and per attempt, including failures, timeouts, refusals, retries, missing cells and infrastructure errors. Missing cells count as non-passes.
- Pilot → Dev gate: complete ledgers, at least 95% valid direct-check responses on supported probes, every seeded critical regression caught, every stale receipt rejected.
- Dev → Final gate: at least three more qualified Dev projects than arm B, no new critical failure, total cost and restricted mean time-to-pass no worse than arm A.
- Analysis: exact McNemar on paired pass/fail, paired bootstrap by stratum for cost and time, Holm correction across the three primary metrics, confidence intervals and effect sizes.
- Targets, not results: +10 percentage points project pass rate, −15% total cost, −15% time. "90/100" is stated only with at least 90 passes on exactly 100 eligible Final projects.

## Relate vs flat retrieval pilot (Requirement 18.7)

Twelve blind paired Dev tasks, equal facts, 2,000 retrieval tokens, at most three retrieval calls, identical agent budgets, expected caller and witness hidden, with clean, stale-edge and multiple-caller controls. Measure confirmed catches, false alerts, critical misses, index cost, context use and time to a qualifying fix. Continue graph investment only on two more confirmed catches, or equal detection with at least 20% improvement on the preregistered context or time metric and no new critical miss. Otherwise keep the flat backend and simplify the graph path.

## Budget

The public regression benchmark runs locally without a model. Agent experiments require separate authorization and spending limits. Report quota separately from cash cost.

## Adaptive review

On the same 31 Windows Go candidates, the full and adaptive schedules both caught 23 of 25 planted errors and accepted all six correct controls. Four candidates used the shorter schedule. Total scheduled calls dropped from 122,512 to 111,200. The two misses required either a later call or an input outside the sample. End-to-end wall time was 329.520 seconds before and 307.689 seconds after. These single runs shared the machine with other work. Use the call counts when comparing effort.

Reproduce from source with `npm run build` followed by `npm run benchmark:go`. The baseline was c5cb036. The measured change was the Go schedule. Rust and Cargo syntax checks were added later.

## Repair retention

A post-hoc check of 60 frozen Step 5 attempts found three regressions in 48 adjacent comparisons. The Axios draft to A lost held-out behavior. Axios B to B2 regressed on sequence and held-out checks. The jQuery draft to B stopped building. Only 11 transitions had comparable sequence data. Missing dimensions were omitted for each pair. This analysis uses saved observations and cannot predict the next output an agent would produce after a rejection.

From the built source checkout run `node tests/rewa/guard-step5.mjs` to see all pairs.
