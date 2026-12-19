# Implementation Plan: REWA (Rewrite Anything)

## Overview

This plan builds the REWA deadline slice first: Contract, `rewa check`, Receipt and `rewa verify`, the Relate evidence graph with its flat control, the demo and the README. All of it runs offline with 0 USD of model spend. The plan then covers the post-contest work, which is gated by the stage approvals of design section 9. Implementation language: TypeScript on Node 22 for the engine, CLI and graph. The runners stay JavaScript (`.mjs`), Python and Go.

Deadline: Relate submission closes 2026-12-11 18:00 PST (2026-12-12 09:00 ICT). Tasks 1 to 6 are the deadline slice. Cut order if late (design 11.9): 4.4 `order` subcommand, then the compiler-based CALLS extractor in 4.2 (use hand facts), then the `rewa` alias in 1.1, then 6.5, then 6.3. Never cut 2.2, 3.1, 3.2, 4.2's committed store, 4.3, or the tie statement in 6.2.

**Start here, 0 USD:** task 4.1 (example directory) needs only existing commands and can start now in parallel with 1.1.

Conventions:

- **Base** means `npm run typecheck && npm test && npm run build && npm run build:scripts`. Go must be on `PATH` (`$env:Path = "$HOME\.local\go\bin;$env:Path"`) or `GO_BIN` set.
- **Writer tags** follow the owner's rules: `[Kiro]` writes hard logic (canonical digests, Status roll-up, Receipt and Verifier, ranking) and docs. `[Coder]` (CodeBuddy CLI, `codebuddy -p "<brief>" --permission-mode acceptEdits --output-format text`) writes wiring, CLI plumbing, tests and boilerplate from a Kiro brief. `[Owner]` marks steps only the owner can do.
- **Worktrees**: each parallel task runs in `..\gg-wt\rewa-<id>` on branch `rw/<id>` from the head of `feat/rewa-specs`. Only Kiro commits, after reading the diff and running the Accept commands. Every brief says "do not commit, do not push, do not deploy". At most 2 fix rounds, then Kiro takes the task.
- **Estimates** are focused hours for the writer, plus about 30% for Kiro's review.
- **Fallback** names the narrower version that still keeps the requirement honest.

## Tasks

- [ ] 1. Naming and CLI entry
  - [ ] 1.1 [Coder] Add the `rewa` bin name and the product constant
    - Output: `rewa` and `rewa-mcp` bin entries next to `twinport` and `twinport-mcp`. `rewa --help` lists `check`, `verify`, `evidence`, `graph` (stubs that exit 2 with "not built" until their tasks land)
    - Files: `package.json`, `src/product.ts`, `src/toolkit-cli.ts`, `tests/product.test.ts`. Must not touch `src/engine/**`, `src/mcp/**`
    - Depends on: none. Estimate: 1 h
    - Check: Base; `node dist/toolkit-cli.js --help` exits 0; the legacy regression test `npx vitest run tests/legacy-cli-regression.test.ts` passes
    - Pass: both names run the same binary, and `twinport` output is byte-identical to `af24bfb` for `--help`. Fail: any change in `twinport` behavior
    - Fallback: no alias. Docs and demo call `node dist/toolkit-cli.js`
    - _Requirements: 1.3, 1.4_
  - [ ] 1.2 [Coder] Generalize the README structure rules to the REWA names
    - Output: `readme-structure.ts` reads the product name from `src/product.ts`, accepts the H2 list of design 11.5, and allows showcase links into `docs/evidence/` or `examples/`
    - Files: `scripts/lib/readme-structure.ts`, `tests/readme-structure.test.ts` (or the existing test file for it)
    - Depends on: 1.1. Estimate: 1.5 h
    - Check: `npm run build:scripts && npm run readme-check` exits 0 on the README of task 6.2
    - Pass: the rules still reject a missing H2, a wrong badge order and a hackathon mention. Fail: any rule is weakened beyond the name change
    - Fallback: keep the Twinport rules and record the README-check failures in the handoff
    - _Requirements: 23.1, 23.6_

- [ ] 2. Contract and direct check
  - [ ] 2.1 [Kiro] Contract schema, loader and canonical digest
    - Output: `schemas/rewa.contract-1.json`, `loadContract(path)` with JSON-pointer errors (exit 2), `contractDigest(value)` over the canonical form of design 5.3
    - Files: `src/rewa/contract.ts`, `src/rewa/canonical.ts`, `schemas/rewa.contract-1.json`, `tests/rewa/contract.test.ts`
    - Depends on: none. Estimate: 3 h
    - Check: Base; `npx vitest run tests/rewa/contract.test.ts`
    - Pass: the example Contract of design 5.3 loads, and its digest is stable across key order. Fail: any unvalidated field reaches the engine
    - Fallback: validation with zod instead of JSON Schema, with the same error pointers
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_
  - [ ] 2.2 [Kiro] Divergence classification and Status roll-up
    - Output: `classify(source, target, policy, contract)` returning one class of design 5.7; `obligationStatus`, `contractStatus`, `projectStatus` per design 5.5; the exit code map
    - Files: `src/rewa/classify.ts`, `src/rewa/status.ts`, `tests/rewa/status.test.ts`. May read `src/engine/differ.ts`, must not change its existing verdicts
    - Depends on: 2.1. Estimate: 3 h
    - Check: Base; `npx vitest run tests/rewa/status.test.ts`
    - Pass: the five triage rows of design 1.3 classify as listed, using fixtures copied from the published held-out traces. Fail: a missing Oracle or zero cases can yield `passed`
    - Fallback: none, because this task is never cut
    - _Requirements: 2.6, 2.7, 2.8, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 7.1, 7.2, 7.3, 7.4_
  - [ ] 2.3 [Coder] `rewa check` command, reporter and evidence pages
    - Output: `check` runs each Obligation through the existing replay and gate code (no `plan`), writes `check.json` (`rewa.check/1`), and prints the text summary (at most 12 lines), `--json` (stdout only), `--quiet`, `--verbose`. It supports `--only <obligation>` and the one-Obligation mode of Requirement 3.2. `rewa evidence show <id> --page <n>` pages 20 cases
    - Files: `src/toolkit-cli/commands/check.ts`, `src/toolkit-cli/commands/evidence.ts`, `src/rewa/check.ts`, `src/rewa/report.ts`, `src/rewa/group.ts`, `schemas/rewa.check-1.json`, `tests/rewa/check.test.ts`
    - Depends on: 2.1, 2.2, 4.1. Estimate: 5 h
    - Check: Base; `node dist/toolkit-cli.js check --contract examples/date-fns-isvalid/rewa.contract.json --candidate examples/date-fns-isvalid/ports/legacy --json` exits 1; the same with `ports/corrected` exits 1, with RANGE passed, YEAR1 failed and FORMAT incomplete; each run takes under 120 s
    - Pass: the replay argv in the output reproduces the same Status and Witness. Stdout parses as one JSON document. Fail: progress text on stdout in `--json` mode
    - Fallback: no `evidence show`, and the first page lists all groups
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9_
  - [ ] 2.4 [Coder] Property tests for Status, grouping and exit codes
    - **Property 3: Status roll-up equals the reference function**
    - **Validates: Requirements 2.6, 5.1, 5.2, 5.3, 5.4, 5.5, 5.7, 24.1**
    - File: `tests/rewa/status.prop.test.ts`, at least 100 runs. This property is required, not optional
  - [ ]* 2.5 [Coder] Property tests: Contract, schema errors, monotone Status, exclusions, exit codes, grouping, paging, schemas, classification, tags
    - **Property 1: Contract round trip and canonical digest** (Validates: Requirements 2.1, 2.2, 2.3, 2.5)
    - **Property 2: Schema errors point at the mutation** (Validates: Requirements 2.4)
    - **Property 4: Status is monotone** (Validates: Requirements 5.4, 5.6)
    - **Property 5: Excluded inputs do not change the verdict** (Validates: Requirements 2.8)
    - **Property 6: Status to exit code mapping** (Validates: Requirements 3.4, 5.7)
    - **Property 7: Grouping partitions divergences** (Validates: Requirements 4.7, 4.2)
    - **Property 8: Evidence pages reassemble** (Validates: Requirements 4.8)
    - **Property 9: Check_Result and Receipt round trip** (Validates: Requirements 4.1, 6.1)
    - **Property 13: Classification is total and exclusive** (Validates: Requirements 7.1, 7.2)
    - **Property 14: Type-tag observability is a metamorphic switch** (Validates: Requirements 7.3, 7.4)
    - Files: one `tests/rewa/*.prop.test.ts` per property

- [ ] 3. Receipt and independent verification
  - [ ] 3.1 [Kiro] Candidate_Digest and Receipt writer
    - Output: `candidateDigest(dir, excludes)` per design 5.6, plus a Receipt written by every `rewa check` with all fields of Requirement 6.1. No absolute home paths and no environment values
    - Files: `src/rewa/digest.ts`, `src/rewa/receipt.ts`, `schemas/rewa.receipt-1.json`, `tests/rewa/receipt.test.ts`
    - Depends on: 2.3. Estimate: 3 h
    - Check: Base; `npx vitest run tests/rewa/receipt.test.ts`
    - Pass: the digest changes on a CRLF-only edit and stays the same on an edit inside `candidateExcludes`. Fail: the digest depends on file system order or on the OS path separator
    - Fallback: none (never cut)
    - _Requirements: 6.1, 6.8_
  - [ ] 3.2 [Kiro] `rewa verify`
    - Output: the decision order of design 5.6, exit codes 0/1/3/4, `--rerun`, and a field list for `invalid`
    - Files: `src/rewa/verify.ts`, `src/toolkit-cli/commands/verify.ts`, `tests/rewa/verify.test.ts`
    - Depends on: 3.1. Estimate: 2.5 h
    - Check: Base; `npx vitest run tests/rewa/verify.test.ts`
    - Pass: Verifier output ignores any `note`, `message` or agent text field. Fail: `invalid` exits 0 or 1
    - Fallback: no `--rerun` in the deadline slice. CI runs `rewa check` again by hand
    - _Requirements: 6.2, 6.3, 6.4, 6.5, 6.6, 6.7_
  - [ ] 3.3 [Coder] Integration test for the four risky situations
    - Output: on the committed example, (a) a Contract with `FORMAT-THROW-001` and `oracle: null` gives `rewa verify` exit 3 while a fake final agent message says "done"; (b) a one-byte edit of `ports/corrected/isvalid.go` (in a temp copy) gives exit 4 `candidateDigest`; (c) a CRLF-only edit gives exit 4; (d) a changed Trace byte gives exit 4 on the evidence digest
    - Files: `tests/rewa/verify.integration.test.ts`
    - Depends on: 3.2, 4.1. Estimate: 2 h
    - Check: `npx vitest run tests/rewa/verify.integration.test.ts`
    - Pass: all four cases. Fail: any case passes
    - Fallback: none (never cut)
    - _Requirements: 6.3, 6.5, 24.1, 24.2_
  - [ ] 3.4 [Kiro] Minimal-alternative control
    - Output: a 40-line script that runs `twinport gate` per Obligation and checks a hand checklist, run on the four cases of 3.3. The result table goes into design section 5.12
    - Files: `scripts/rewa-minimal-control.mjs`, a design edit
    - Depends on: 3.3. Estimate: 0.5 h
    - Check: `node scripts/rewa-minimal-control.mjs` prints one row per case
    - Pass: the table shows which cases the script misses (expected: b, c and d, because it has no digest binding). Fail: the script is not run
    - _Requirements: 24.2_
  - [ ] 3.5 [Coder] Property test: any Candidate change invalidates the Receipt
    - **Property 10: Any Candidate change invalidates the Receipt**
    - **Validates: Requirements 6.2, 6.3, 24.2**
    - File: `tests/rewa/receipt-invalidation.prop.test.ts`, at least 100 runs. Required
  - [ ]* 3.6 [Coder] Property tests: Verifier decision table, no secrets in Receipts
    - **Property 11: Verifier decision table** (Validates: Requirements 6.4, 6.5, 6.7)
    - **Property 12: No secrets or home paths in Receipts** (Validates: Requirements 6.8)

- [ ] 4. Relate evidence graph and flat control
  - [ ] 4.1 [Kiro] Example directory from existing artifacts (0 USD, start now)
    - Output: `examples/date-fns-isvalid/` with `rewa.contract.json` (design 5.3), `range.trace` (copy of the legacy-port-caught trace, digest `cbaa5c…`), `year-0001.fixture.jsonl` and `year-0001.trace` (recorded with `node dist/toolkit-cli.js record --budget 0 --fixture …`, digest `796b3541…`), `ports/legacy/` and `ports/corrected/` (copies of the two stored ports), `ports/fixed-year1/` (the corrected port with the `IsZero` guard removed, labelled as a hand edit, expected SHA-256 `cc3ea6f9…` for `isvalid.go`), and a README with the provenance of each file
    - Files: `examples/date-fns-isvalid/**`. Must not modify `docs/evidence/**`
    - Depends on: none. Estimate: 1 h
    - Check: `node dist/toolkit-cli.js gate` on each port with each trace reproduces design 12.4 (exit 1/0 on range, 1/1 on year-0001)
    - Pass: every copied file's SHA-256 matches its source in `docs/evidence`. Fail: a recorded trace digest differs from `796b3541…`
    - _Requirements: 2.1, 22.2_
  - [ ] 4.2 [Coder] Graph builder, Relate writer and the committed store
    - Output: `rewa graph build --contract … --receipts … --out <new>.rl --flat <new>.json`. It writes the schema of design 7.2, CALLS from the TypeScript compiler API scoped to the Contract entries and their callers in `vendor/date-fns`, with `kind`, `commit`, `extractor`, `file`, `line`. Old facts get `current=false`. It writes to a new path and then renames. The committed `examples/date-fns-isvalid/rewa.rl` and `rewa.flat.json` come out of this step. The task records build time, bytes, nodes and edges
    - Files: `src/rewa/graph/build.ts`, `src/rewa/graph/relate.ts`, `src/rewa/graph/calls-ts.ts`, `src/toolkit-cli/commands/graph.ts`, `package.json` (`optionalDependencies: {"@relate/relate": "1.6.0"}`), `examples/date-fns-isvalid/rewa.rl`, `examples/date-fns-isvalid/rewa.flat.json`, `tests/rewa/graph-build.test.ts`
    - Depends on: 3.1, 4.1. Estimate: 5 h
    - Check: Base; `node dist/toolkit-cli.js graph build …` exits 0; a second process opens the store read-only and gets the expected rows; the CALLS edge `format → isValid` has `line: 370`
    - Pass: rows are equal between writer and reader processes. Fail: a reader opens the store read-write
    - Fallback: hand-written CALLS facts in `examples/date-fns-isvalid/calls.json` with `kind: "static"`, `extractor: "manual"`, checked by a test that reads line 370 of the pinned source
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.6, 10.7, 11.6_
  - [ ] 4.3 [Coder] Flat backend and the equivalence test (rebuild claim C12)
    - Output: `--backend flat` for every graph query, using the same answer schema. A test runs queries 1 and 3 on both backends over the bundled facts and asserts byte-identical normalized output. The existing `relate-smoke.cjs compare` projection (612 bytes per backend) becomes a test fixture, and a script prints both byte counts
    - Files: `src/rewa/graph/flat.ts`, `tests/rewa/graph-equivalence.test.ts`, `scripts/rewa-flat-vs-relate.mjs`
    - Depends on: 4.2. Estimate: 3 h
    - Check: `npx vitest run tests/rewa/graph-equivalence.test.ts`; `node scripts/rewa-flat-vs-relate.mjs`
    - Pass: identical answers, with the byte counts printed. Fail: the test compares only row counts
    - Fallback: none (never cut)
    - _Requirements: 12.1, 12.2, 12.3, 24.3_
  - [ ] 4.4 [Kiro] `rewa graph next` and `rewa graph order` with ranking and budget
    - Output: query 3 with the ranking of Requirement 11.4, the 2,000-token cap (`gpt-tokenizer` `o200k_base` pinned, or the 8,000-byte fallback of design 7.6), a cursor, `unverified` labels for inferred-only paths, and the Cypher plus parameters printed. Query 1 `order` comes with strongly connected component grouping
    - Files: `src/rewa/graph/queries.ts`, `src/rewa/graph/rank.ts`, `src/toolkit-cli/commands/graph.ts`, `tests/rewa/graph-next.test.ts`
    - Depends on: 4.2. Estimate: 3 h
    - Check: `node dist/toolkit-cli.js graph next --caller pkgs/core/src/format/index.ts#format --store examples/date-fns-isvalid/rewa.rl --json` lists `ISVALID-YEAR1-001` first and `FORMAT-THROW-001` second
    - Pass: the printed Cypher reruns with the Node binding and gives the same rows. Fail: an answer exceeds the cap without a cursor
    - Fallback: drop `order` (Roadmap), keep `next`
    - _Requirements: 10.5, 10.8, 11.1, 11.3, 11.4, 11.5, 11.7_
  - [ ] 4.5 [Coder] Property test: Relate and flat backends agree
    - **Property 19: Relate and flat backends agree**
    - **Validates: Requirements 12.1, 12.2, 12.3**
    - File: `tests/rewa/backends.prop.test.ts`, at least 100 runs (skipped with a printed reason when the binding is absent). Required
  - [ ]* 4.6 [Coder] Property tests: staleness, order, impact, ranking
    - **Property 15: Stale facts never answer a current query** (Validates: Requirements 10.4, 10.5)
    - **Property 16: Port order is a topological order of the condensation** (Validates: Requirements 11.1)
    - **Property 17: Impact equals reverse reachability** (Validates: Requirements 11.2)
    - **Property 18: Ranking and budget of `graph next`** (Validates: Requirements 11.3, 11.4, 11.5)

- [ ] 5. Checkpoint: deadline-slice core
  - Ensure all tests pass, and ask the user if questions arise.
  - Kiro runs Base, `npx vitest run tests/rewa`, and the commands of 2.3, 3.3, 4.2, 4.3 and 4.4 on a fresh worktree. The results go into design section 12.4.

- [ ] 6. Submission_Package (deadline)
  - [ ] 6.1 [Kiro] Demo script
    - Output: `scripts/rewa-demo.ps1` and `scripts/rewa-demo.mjs`, which print the six steps of design 11.4 with exit codes and stop on an unexpected exit code. Without Go, the check steps show `incomplete(toolchain)`
    - Files: `scripts/rewa-demo.ps1`, `scripts/rewa-demo.mjs`
    - Depends on: 5. Estimate: 1.5 h
    - Check: `pwsh scripts/rewa-demo.ps1` exits 0 and prints the expected exit codes 1, 1, 4 and the ranked rows
    - Pass: no step needs a key or the network after `npm ci`. Fail: any step reads `.env`
    - _Requirements: 22.2, 22.6_
  - [ ] 6.2 [Kiro] README update to the built state
    - Output: the README of `feat/rewa-specs` with every `roadmap` mark removed from the commands tasks 2 to 4 shipped. It keeps the sentence on the flat-versus-Relate tie with the measured numbers from 4.3, and it links `examples/date-fns-isvalid/`
    - Files: `README.md`
    - Depends on: 6.1, 1.2. Estimate: 1.5 h
    - Check: `npm run build:scripts && npm run readme-check`; every quickstart command was run in 6.4
    - Pass: readme-check exits 0. Fail: a command in Get started that was not run
    - _Requirements: 1.1, 1.2, 12.4, 22.1, 22.5, 23.1, 23.2, 23.3, 23.4, 23.5, 24.3_
  - [ ]* 6.3 [Owner approval] Real agent transcript for the decision step
    - Output: one Dev run of a coding agent (CodeBuddy or Codex) on `examples/date-fns-isvalid` with the corrected port, using the graph tools. The prompt hides the answer. The transcript is redacted and committed, and it is shown in the video only if the agent used `graph next` and changed its action
    - Depends on: 6.1, owner approval of one run (at most 2 USD or the subscription plan). Estimate: 1 h
    - Check: `npm run secret-scan` on the transcript
    - Fallback: the video shows the ranked rows only and says so
    - _Requirements: 22.6_
  - [ ] 6.4 [Kiro] Clean-clone run
    - Output: a log of the checklist of design 11.6 run in a new folder (`git clone` of the pushed branch, or `git worktree add` of the local branch if not pushed), with timings
    - Files: the log `docs/evidence/rewa/clean-clone-<date>.txt` (secret-scanned)
    - Depends on: 6.1. Estimate: 1 h
    - Check: every step exits as expected
    - Pass: the total time from clone to the last demo step is recorded. Fail: any undocumented prerequisite
    - _Requirements: 22.2, 23.3_
  - [ ]* 6.5 [Kiro] New hero image for the README
    - Output: `docs/assets/readme/rewa-hero.png` built from the real demo output, with alt text, in the existing visual style
    - Depends on: 6.1. Estimate: 2 h
    - Fallback: keep the Twinport hero with a caption naming the run
    - _Requirements: 23.1_
  - [ ] 6.6 [Kiro] Devpost text, disclosure and owner checklist
    - Output: `docs/submission/relate.md` with the title, the description, the rubric map (design 11.3), the setup, the capabilities used, the disclosure (11.7) and the owner-only steps (11.8)
    - Depends on: 6.2. Estimate: 1 h
    - Check: `npm run secret-scan`
    - _Requirements: 22.3, 22.4, 22.5, 22.7_
  - [ ] 6.7 [Owner] Publish and submit
    - Push the release branch, set topics `relate` and `relate-neo4j-hackathon`, upload the video (public), fill the Devpost form and submit before 2026-12-12 08:00 ICT
    - _Requirements: 22.4, 22.6_

- [ ] 7. Checkpoint: submission
  - Ensure all tests pass, and ask the user if questions arise.

- [ ] 8. Adapter conformance and policy versioning (P1, 0 USD)
  - [ ] 8.1 [Kiro] Probe suite per pair
    - Output: source-against-source runs and seeded wrong ports for the seven cases of Requirement 7.5, on all four pairs
    - Files: `src/rewa/probes/**`, `tests/rewa/probes.test.ts`, `harness/**` (encoders as needed)
    - Depends on: 2.2. Estimate: 8 h
    - Check: `npx vitest run tests/rewa/probes.test.ts`
    - Pass: every seeded wrong port is caught and every source-against-source run matches. Fail: a pair stays `verified` with a failing probe
    - _Requirements: 7.5, 7.6_
  - [ ] 8.2 [Coder] Invalid Date and zero-time encoding
    - Output: the TypeScript encoder emits `{"t":"datetime","v":{"invalid":true}}`, the Go decoder maps it to a distinct value, and 0001-01-01 round-trips. `FORMAT-THROW-001` gets an Oracle recorded from `format`
    - Files: `harness/node/runner.mjs`, `harness/go/runner/main.go.tmpl`, `src/adapters/pairs/ts-go.ts`, tests
    - Depends on: 8.1. Estimate: 4 h
    - Check: Base; `rewa check` on the example now reports `FORMAT-THROW-001` as passed or failed, not incomplete
    - _Requirements: 7.5, 11.6_
  - [ ] 8.3 [Kiro] Calls-source detection
    - Output: with `replaceSource: true`, the runners deny spawning the source runtime, and a static import scan flags the source path
    - Depends on: 8.1. Estimate: 4 h
    - _Requirements: 7.7, 16.5_
  - [ ] 8.4 [Kiro] Policy registry and the Iteration 1 rescore under policy v2 (0 USD)
    - Output: versioned Policies with rationale. The 24 kept Test ports and the Dev ports are rescored for both arms under v1 and v2, with both columns printed, and the result is labelled post-hoc
    - Files: `src/rewa/policy.ts`, `scripts/bench-rescore.ts`, `docs/evidence/bench/rescore-v2.md`
    - Depends on: 2.2. Estimate: 3 h
    - Check: `node dist-scripts/scripts/bench-rescore.js --policy ts-go@2,py-ts@2 --both-arms`
    - Pass: design 1.3's projection is confirmed or corrected in the README. Fail: only one arm rescored
    - _Requirements: 8.1, 8.2, 8.3, 8.4_

- [ ] 9. MCP, Skills, setup and doctor (P1)
  - [ ] 9.1 [Coder] MCP tools `check`, `verify`, `evidence_show`, `graph_next` with CLI fallback in errors
    - Files: `src/mcp/tools.ts`, `tests/mcp/rewa-tools.test.ts`
    - Depends on: 2.3, 3.2, 4.4. Estimate: 4 h
    - _Requirements: 13.1, 13.2, 13.3_
  - [ ] 9.2 [Coder] CLI and MCP parity test on the example
    - Depends on: 9.1. Estimate: 2 h
    - _Requirements: 13.4_
  - [ ] 9.3 [Kiro] Three Skills (`rewa-rewrite`, `rewa-evidence`, `rewa-contract`) replacing the 37-Skill catalog in the REWA plugin
    - Output: bodies under 1,500 tokens each, with the stop rule and the definition of done. Installable with `npx skills add`
    - Files: `templates/skills/rewa-*/SKILL.md`, `plugins/*/` manifests
    - Depends on: 9.1. Estimate: 3 h
    - _Requirements: 13.5, 13.6, 15.1, 15.2_
  - [ ] 9.4 [Coder] `rewa.hosts.json`, `rewa setup` (dry-run, backup, approval) and `rewa doctor`
    - Depends on: 9.3. Estimate: 8 h
    - _Requirements: 14.1, 14.2, 14.3, 14.4, 14.5, 14.6_
  - [ ] 9.5 [Kiro] Onboarding test on Codex, Claude Code and Cursor, and a second repository
    - Output: timings and the completion table of design 5.11
    - Depends on: 9.4. Estimate: 4 h
    - _Requirements: 14.6_
  - [ ]* 9.6 [Coder] Property test: repair loop stop rule
    - **Property 20: Repair loop stop rule**
    - **Validates: Requirements 15.1**

- [ ] 10. Project-level and upgrade (P2, each stage needs its approval)
  - [ ] 10.1 [Coder] Two black-box tests for `format` at the public boundary
    - Output: the hand-written tests of design 3.1 C, run against a seeded caller bug, before any session recorder exists
    - Estimate: 2 h
    - _Requirements: 16.1_
  - [ ] 10.2 [Kiro] Session Obligations and the CLI file-effect driver
    - Depends on: 10.1. Estimate: 3 days
    - _Requirements: 16.1, 16.2, 16.4, 16.6_
  - [ ] 10.3 [Kiro] Service driver: HTTP, DB rows, ordered events against stand-ins
    - Depends on: 10.2. Estimate: 4 days
    - _Requirements: 16.3, 9.2_
  - [ ] 10.4 [Kiro] Java adapter and the three-run upgrade mode with Deltas
    - Output: the JDK 9 golden, the JDK 23 same-artifact run and the JDK 23 Candidate run. The charset Delta passes, and the `de-DE` format regression fails (design 5.13)
    - Depends on: 8.1. Estimate: 5 days
    - _Requirements: 17.1, 17.2, 17.3, 17.4, 17.5_
  - [ ] 10.5 [Coder] OS sandbox modes for Candidate runs
    - Depends on: 8.3. Estimate: 3 days
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5_
  - [ ]* 10.6 [Coder] Property tests: USD per pass and Delta scoping
    - **Property 21: USD per Project_Pass counts every run** (Validates: Requirements 15.4)
    - **Property 22: Delta scoping** (Validates: Requirements 2.7, 17.3, 17.4)

- [ ] 11. Benchmark (P1 harness, paid stages need approval)
  - [ ] 11.1 [Kiro] Three-arm harness with instruction isolation, randomized order and returned-model capture
    - Files: `src/bench/harness.ts`, `src/bench/arm-check.ts`
    - Estimate: 2 days
    - _Requirements: 18.1, 18.2, 18.3, 18.4, 18.6, 18.7_
  - [ ] 11.2 [Kiro] Hidden_Scorer isolation, locked Oracles, controls and the append-only ledger with the completeness check
    - Files: `src/bench/scorer.ts`, `src/bench/ledger.ts`, `scripts/loop.ts`
    - Estimate: 2 days
    - _Requirements: 18.5, 19.1, 19.2, 19.3, 19.4, 19.5, 19.6, 19.7, 19.8_
  - [ ] 11.3 [Kiro] Tool spans, budget gate and approval files
    - Files: `src/bench/measurements.ts`, `src/bench/budget.ts`, `bench/approvals/*.json`
    - Estimate: 1 day
    - _Requirements: 15.3, 15.4, 21.1, 21.2, 21.3, 21.4_
  - [ ] 11.4 [Kiro] Statistics and claim gate
    - Output: exact McNemar, paired stratified bootstrap, Holm correction and the claim function of design 8.6
    - Estimate: 1 day
    - _Requirements: 20.1, 20.2, 20.3, 20.4, 20.5, 20.6, 20.7_
  - [ ]* 11.5 [Coder] Property tests: ledger completeness, budget gate, claim gate
    - **Property 23: Ledger completeness** (Validates: Requirements 19.7)
    - **Property 24: Budget gate** (Validates: Requirements 21.2)
    - **Property 25: Claim gate** (Validates: Requirements 20.3, 20.4, 20.5)
  - [ ] 11.6 [Owner approval] Stage 1 smoke (12 USD cap), then stage 1b Relate ablation (48 USD cap)
    - Depends on: 11.1 to 11.4. Gate: design 9
    - _Requirements: 18.7, 21.3, 24.3_
  - [ ] 11.7 [Owner approval] Pilot (180 USD), Dev (1,080 USD), and Final with preregistration (7,500 USD)
    - Depends on: 10.2, 10.4, 11.6. Gate: design 9
    - _Requirements: 19.3, 20.3, 21.3_

- [ ] 12. Checkpoint: post-contest
  - Ensure all tests pass, and ask the user if questions arise.

## Notes

- Tasks marked `*` are optional property tests or extras. Properties 3, 10 and 19 are required because they guard the never-cut decisions.
- Every paid step (6.3, 11.6, 11.7) needs an approval file with a cap and an expiry before it starts.
- Tasks 1 to 7 change no file under `docs/evidence/**` except the new `docs/evidence/rewa/` log in 6.4.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1", "4.1"] },
    { "id": 1, "tasks": ["1.2", "2.2"] },
    { "id": 2, "tasks": ["2.3", "8.1", "8.4"] },
    { "id": 3, "tasks": ["2.4", "2.5", "3.1", "8.2", "8.3"] },
    { "id": 4, "tasks": ["3.2", "4.2", "10.4"] },
    { "id": 5, "tasks": ["3.3", "4.3", "4.4", "3.6"] },
    { "id": 6, "tasks": ["3.4", "3.5", "4.5", "4.6", "9.1"] },
    { "id": 7, "tasks": ["5", "9.2", "9.3", "10.1", "10.5"] },
    { "id": 8, "tasks": ["6.1", "9.4", "9.6", "10.2"] },
    { "id": 9, "tasks": ["6.2", "6.3", "6.4", "6.5", "9.5", "10.3"] },
    { "id": 10, "tasks": ["6.6", "10.6", "11.1", "11.2", "11.3", "11.4"] },
    { "id": 11, "tasks": ["6.7", "11.5", "11.6"] },
    { "id": 12, "tasks": ["7", "11.7"] },
    { "id": 13, "tasks": ["12"] }
  ]
}
```
