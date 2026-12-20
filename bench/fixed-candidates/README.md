# Benchmark 1 · fixed candidates

Question A only: does a detector fail wrong Go ports of Lodash `escape` and pass correct ones? No model is involved. Every arm checks the same 31 files against the same pinned oracle with the same Go and Node.

Run `node bench/fixed-candidates/run.mjs OUT_DIR` from a built checkout with Go on PATH, and `node bench/fixed-candidates/go-anything.mjs OUT_DIR --exe PATH --sha256 HEX` for the Go Anything arms. To include historical engines, pass `--arms unified,old-6d2d1fe,beta-378150a --old-dist PATH --beta-dist PATH` with the respective pinned builds. Never point either flag at the current build. Results of the run below: [ledger](results/2026-12-20/ledger.jsonl), [summary](results/2026-12-20/summary.json), [provenance](results/2026-12-20/provenance.json), [Go Anything ledger](results/2026-12-20/ledger-ga.jsonl) and [its provenance](results/2026-12-20/provenance-ga.json).

## Arms

| Arm | What it runs |
| --- | --- |
| unified | `review` at the commit in provenance.json, default settings |
| old-6d2d1fe | `review` at 6d2d1fe: table twice, A,A,B,A schedule twice, suffix reduction |
| beta-378150a | `review` at 378150a: table twice |
| flat-table | The 9 table rows once in one process |
| table-twice | The table in two processes |
| random-warm | As many calls as unified spent on that candidate, drawn at random from the table, in one process |
| random-fresh | The same number of calls and processes as unified, random sessions, each in a fresh process |
| ga-table | [Go Anything](https://github.com/boracomet/go-anything) v0.4.2 `app record`/`app replay` (binary SHA-256 37c19d1f…0a00, checked before use) with the table as one case |
| ga-schedule | Go Anything replaying REWA's default schedule: the table, each anchor and short session as its own case, and the warm stream, recorded from the same oracle |

Script baselines also fail a candidate that writes anything to stdout or stderr. Their witness is the position of the first wrong call, unreduced.

## Reproduction on Windows x64

The script at 5d64d8c omitted the runner’s clock package, so its script controls could not build. It rounded the per-process call count down and stopped after the first failure while crediting unexecuted calls. The original ledgers below are retained for comparison.

After the repair in b99d9a7, all 31 ports ran with Go 1.27.4 and Node 22.23.5. Both REWA and the fresh random control caught 22 of 25 faulty ports, accepted all six correct ones and left zero incomplete. Each scheduled 105,958 calls excluding reduction and native test validation. The warm control caught 21. The flat table caught seven. Median witness length was three calls for REWA (20 value mismatches, excluding two output effects) and 11 for fresh random (22 first-failure positions). These two witness populations differ. Timing includes different work and does not establish a speed advantage.

Still missed by both were the fault on call 5,000, an unprovided private input and a hardcoded public table. Specify new inputs and a longer schedule before relying on a pass.

## Historical results · 2026-12-20, Windows 11, Go 1.27.4, Node 22.23.5

| Arm | Caught (of 25 wrong) | False PASS | Correct passed (of 6) | False FAIL | Incomplete | Median witness calls | Max witness | Calls | Seconds |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| unified | 22 | 3 | 6 | 0 | 0 | 3 | 37 | 105958 | 299 |
| old-6d2d1fe | 11 | 13 | 6 | 0 | 1 | 2 | 12 | 1620 | 82 |
| beta-378150a | 5 | 19 | 6 | 0 | 1 | 1 | 1 | 540 | 81 |
| flat-table | 7 | 18 | 6 | 0 | 0 | 6 | 9 | 279 | 18 |
| table-twice | 7 | 18 | 6 | 0 | 0 | 6 | 9 | 558 | 1 |
| random-warm | 21 | 4 | 6 | 0 | 0 | 26 | 3418 | 105958 | 2 |
| random-fresh | 22 | 3 | 6 | 0 | 0 | 14 | 40 | 105400 | 22 |
| ga-table | 7 | 18 | 6 | 0 | 0 | – | – | 279 | 20 |
| ga-schedule | 22 | 3 | 6 | 0 | 0 | – | – | 67487 | 12 |

Seconds for review arms include build, oracle runs, reduction and compiling the regression test. Seconds for script arms exclude the one Go build per candidate; the first run of a new binary includes Windows Defender's scan, which is why flat-table is slower than table-twice.

Rerun of the unified arm on 10a714f, after the fixes from the independent examination (goroutine check, 500 ms settle, UTC pin): 22 caught, 3 false PASS, 6 correct passed, 0 false FAIL, 0 incomplete, 243 s, while a second examiner ran on the same machine. [Results](results/2026-12-20-10a714f/summary.json).

Rerun on 2765511, after four rounds of independent examination (construct check, module go version, static zone pin, platform scope): 22 caught, 3 false PASS, 6 correct passed, 0 false FAIL, 0 incomplete, 305 s. [Results](results/2026-12-20-2765511/summary.json).

## What this shows

- **Against earlier REWA builds:** unified catches 22 of 25 wrong candidates, 6d2d1fe 11 and 378150a 5. None fails a correct candidate. MEASURED.
- **Against a random script with the same budget:** a tie. random-fresh also catches 22 of 25, with the same three misses. A plain warm random stream catches 21; it misses the bug that only fires on the first two calls of a process. MEASURED.
- **Against Go Anything:** with one table case it catches 7, like the table scripts. Fed REWA's default schedule as 83 cases it catches the same 22 as unified, faster, because it compares program output per case and does not reduce. The schedule is what finds these bugs; Go Anything reports the differing case and output path, not a reduced call sequence or a test. MEASURED.
- **What unified adds on these candidates:** a reduced sequence (median 3 calls, longest 37 where the bug needs 37 calls) instead of the position of a random failure (median 14, up to 40 in fresh sessions or 3418 in one stream); a Go test that was compiled and seen failing on the candidate; a receipt that reruns the same schedule; named side-effect and crash reasons. Whether the shorter witness helps an agent repair is Benchmark 3, not run.
- **Cost:** unified took about 10 seconds per candidate, random-fresh under one second after the build.
- **All arms miss** a bug that fires at call 5000 (longer than the default warm stream of 1232 calls), a bug on a private value no arm saw, and a candidate that hardcodes the public table. Raise `--random-calls` or add a required sequence for the first; only reviewer data finds the other two.

## Limits

These 31 candidates were written during development, including the counterexamples from the independent examination, so they are Dev and regression data, not a holdout. One suite, one function, one machine. The candidates are listed in [candidates.mjs](candidates.mjs) with the truth set by construction.
