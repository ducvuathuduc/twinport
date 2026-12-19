# Requirements Document

## Introduction

REWA (Rewrite Anything) is an open-source framework that a coding agent uses when its user asks for one of two jobs:

1. **Port**: move software to another language and keep the behavior that users and dependent systems observe.
2. **Upgrade**: move software to a newer language, runtime, framework or platform version, keep the old behavior on every required part, and accept only intentional changes that the product owner approved.

The user's own coding agent writes and fixes the code. REWA supplies the behavior contract, picks the evidence the agent needs next, runs an independent check, and leaves results that anyone can replay.

REWA is built on the Twinport code in this repository (branch `feat/twinport`, commit `af24bfb`, package `twinport` 0.1.0). Twinport stays the name of the measured baseline and of every historical artifact. REWE is the earlier proposal name and appears only where a document traces back to it. Iteration 1 ran toolkit `40cca41` and was rescored with `twinport-scorer/2`. Design and task documents are the next deliverables.

Scope of this spec:

- **Deadline slice (2026-12-12 09:00 ICT):** Use the requirements below to deliver the offline date-fns walkthrough in 24.4, including an independently verified scoped verdict. Record clean-clone setup time separately from warm replay. No model key is required after setup.
- **After the contest:** Requirements 9, 13 to 21. They are specified now so that the deadline slice does not block them.

P0 covers the demonstrated path. For the deadline, use one explicit Contract, one language pair and one caller. Requirement 24.4 governs the cut: limit graph data and the flat control to those used by the walkthrough; schedule general-purpose schema/export, ordering, pagination and convenience flags as P1. Record deferred criterion IDs in the task plan. P2 opens after the named pilot gate.

## Glossary

- **REWA**: the framework as a whole: Check_Engine, REWA_CLI, MCP_Server, Skill, Evidence_Graph and Verifier.
- **REWA_CLI**: the offline `rewa` command. During the deadline slice it is the same binary as `twinport` (`dist/toolkit-cli.js`) under a second name.
- **Check_Engine**: the single implementation of probe, record, replay, fuzz, shrink and verify. It extends the Twinport engine in `src/engine/`.
- **Contract**: a versioned file (`rewa.contract.json`) that fixes the public surface, input domain, observations, policies, obligations and approved deltas of one rewrite.
- **Contract_Digest**: SHA-256 of the canonical JSON of a Contract.
- **Obligation**: one behavior item of a Contract, with an ID, a criticality (`required` or `optional`), an Oracle and a check method.
- **Oracle**: the source of expected observations for an Obligation: a Trace recorded from the source, a reference artifact run on a pinned runtime, an approved Delta's expected value, or an independent consumer test.
- **Trace**: a recorded file of cases with inputs, environment and observations (existing Twinport `.trace` format).
- **Policy**: the comparison rules of a Contract (numeric policy, error map, type observability, message matching, tolerance), versioned with an ID and a rationale.
- **Delta**: an intentional behavior change in an Upgrade, with an ID, scope, input examples, a new Oracle, a rationale and the Contract_Owner's approval.
- **Contract_Owner**: the person named in the Contract who may approve a Delta or change an Obligation in a new Contract approved before grading.
- **Candidate**: the rewritten code tree under check.
- **Candidate_Digest**: SHA-256 over the sorted list of relative paths and file bytes of the Candidate tree, excluding build output named in the Contract.
- **Check_Result**: the JSON document `rewa check` prints (schema `rewa.check/1`).
- **Witness**: the smallest known failing input of one observed symptom group, with expected and actual observations and a replay command.
- **Receipt**: the JSON document (schema `rewa.receipt/1`) that binds a Check_Result to the Source, Candidate, Contract, Policy, toolchain and evidence digests.
- **Verifier**: `rewa verify`, run by the host or CI, which recomputes every digest of a Receipt and decides whether the Receipt still holds.
- **Status**: one of `passed`, `failed`, `incomplete`.
- **Evidence_Graph**: the Relate store (`.rl` single file) that holds source units, call edges, ports, gates, traces, obligations, witnesses and their provenance.
- **Flat_Index**: a JSON (and optional SQLite) file that holds the same facts as the Evidence_Graph, used as the control backend.
- **Language_Adapter**: the per-language code that builds inputs, calls a unit, encodes observations and maps types and errors.
- **Host_Adapter**: the per-agent code that registers REWA with a coding agent (config, Skill, MCP, hooks or CI).
- **MCP_Server**: the `rewa-mcp` stdio server (today `twinport-mcp`).
- **Skill**: an Agent Skills `SKILL.md` that tells the agent when to call REWA and what to do with the result.
- **Setup_Command**: `rewa setup`, which detects hosts and writes their configuration.
- **Doctor**: `rewa doctor`, which checks toolchains, host registration and Evidence_Graph access.
- **Benchmark_Harness**: the code that runs arms A, B and C on a split and stores every run.
- **Hidden_Scorer**: the scorer that runs with its own identity and mounts, outside the agent sandbox.
- **Run_Ledger**: the append-only JSONL of every planned and started run, with its outcome and scorer revision.
- **Project_Pass**: a project counts as passed only when its target artifact installs and runs, every required public surface works, and every required Obligation ran and matched its Oracle.
- **Submission_Package**: the README, store, demo script, demo video, disclosure text and checklist the Relate entry needs.
- **README**: `README.md` at the repository root.

## Requirements

### Requirement 1: Product scope and naming (P0)

**User Story:** As a person who hands a port or an upgrade to a coding agent, I want to know exactly what REWA checks today, so that I do not trust a result REWA cannot give.

#### Acceptance Criteria

1. THE README SHALL name the two jobs (Port, Upgrade), the coding agent as the author of the Candidate, and REWA as the source of Contract, evidence, independent check and replay.
2. THE README SHALL list a capability matrix by entrypoint and language pair, with each row marked `runs today`, `specified` or `roadmap`, and SHALL mark every command that the deadline slice does not ship as `roadmap`.
3. THE REWA_CLI SHALL answer `rewa --help`, `rewa check --help` and `rewa verify --help` with exit code 0.
4. THE REWA_CLI SHALL keep the `twinport` and `twinport-mcp` binaries working with the same arguments and exit codes as commit `af24bfb`.
5. WHERE a document refers to the Iteration 1 benchmark, the parity reports or the live ports of December 2026, THE document SHALL name them Twinport results.
6. IF a document uses the name REWE, THEN THE document SHALL use it only to trace a decision back to `docs/rewe-research/README.md`.

### Requirement 2: Behavior contract (P0)

**User Story:** As a Contract_Owner, I want every required behavior written down with an ID and an Oracle before the agent starts, so that "done" means the same thing to me, the agent and CI.

#### Acceptance Criteria

1. THE Contract SHALL contain a schema version, the job (`port` or `upgrade`), the source reference (repository, commit, unit or entrypoint), the target (language and toolchain, or runtime version), the Contract_Owner, the Policy, the list of Obligations and the list of Deltas.
2. THE Contract SHALL give each Obligation a stable ID, a criticality, a surface (`function`, `module`, `cli`, `http`, `file-format` or `event`), an input domain, the observations it compares, an Oracle reference and a check method. An Oracle reference may be absent while drafting; its absence must reach the missing-oracle verdict in 2.6.
3. THE Contract SHALL describe the observations of an Obligation with these fields where they apply: return value and observable type, thrown error and its class, mutation of arguments, state before and after, side effects, order of I/O, locale, time zone, tolerance and nondeterminism handling.
4. WHEN the REWA_CLI loads a Contract, THE REWA_CLI SHALL validate it against the published JSON Schema and SHALL report each violation with its JSON pointer and exit code 2.
5. WHEN the REWA_CLI writes a Contract_Digest, THE REWA_CLI SHALL compute it over the canonical JSON form (sorted keys, UTF-8, no insignificant whitespace).
6. IF an Obligation marked `required` has no Oracle reference, THEN THE Check_Engine SHALL report that Obligation as `incomplete` with reason `missing-oracle`.
7. IF a Contract contains a Delta without a Contract_Owner approval record, THEN THE Check_Engine SHALL treat the Delta as absent and SHALL compare the affected inputs against the old behavior.
8. WHERE a Contract sets an input as outside the domain, THE Check_Engine SHALL exclude cases with that input from every verdict and SHALL list their count under `excluded` with the Contract rule that excluded them.

### Requirement 3: Direct check of one symbol or entrypoint (P0)

**User Story:** As a coding agent, I want to check one known symbol without planning the whole repository, so that a slow or failing repository scan does not stop me from getting evidence.

#### Acceptance Criteria

1. WHEN the agent runs `rewa check --contract <file> --candidate <dir>`, THE REWA_CLI SHALL run every Obligation of the Contract against the Candidate without running a repository-wide plan.
2. WHEN the agent runs `rewa check` with `--pair`, `--unit`, `--repo`, `--trace` and `--candidate` and no Contract file, THE REWA_CLI SHALL build a one-Obligation Contract from those arguments, write it next to the Check_Result and check it.
3. THE REWA_CLI SHALL finish a `rewa check` on the date-fns `isValid` example in 120 seconds or less on a documented reference machine with dependencies installed.
4. WHEN a `rewa check` finishes, THE REWA_CLI SHALL exit with code 0 for `passed`, 1 for `failed`, 3 for `incomplete` and 2 for a usage or input error.
5. THE REWA_CLI SHALL run `rewa check` with no network access and no model call.

### Requirement 4: Check output for agents and people (P0)

**User Story:** As a coding agent with a small context window, I want a short result that names what failed, one case I can fix, and the exact command to run next, so that I spend tokens on fixing code and not on reading logs.

#### Acceptance Criteria

1. THE Check_Result SHALL contain: schema version, Status, Contract ID and Contract_Digest, Candidate_Digest, source reference, Policy ID, counts (run, passed, failed, excluded, unrecordable), the open Obligations with reasons, one Witness per failing root-cause group, evidence IDs and the replay argv.
2. THE Witness SHALL contain the input, the environment (zone, locale), the expected observation with its provenance (Oracle kind, Trace file and line), the actual observation, the root-cause group key and the evidence ID.
3. WHEN `--json` is set, THE REWA_CLI SHALL print exactly one Check_Result JSON document to stdout and SHALL print progress lines only to stderr.
4. WHEN `--json` is not set, THE REWA_CLI SHALL print a text summary of at most 12 lines to stdout: Status line, open Obligations, first Witness, and the replay command.
5. WHERE `--quiet` is set without `--json`, THE REWA_CLI SHALL print only the Status line. With `--json` it SHALL preserve the machine-readable document.
6. WHERE `--verbose` is set, THE REWA_CLI SHALL also print the path of the full parity report and of each Trace to stderr.
7. THE REWA_CLI SHALL group divergences by root-cause group key (Obligation, observation field, source outcome kind, target outcome kind, error class pair) and SHALL report group counts and one Witness per group in the first page. Group keys identify symptoms; counts of distinct causes SHALL require independent triage.
8. WHEN the agent runs `rewa evidence show <evidence-id> --page <n>`, THE REWA_CLI SHALL print that page of cases of the group, at most 20 cases per page.
9. THE replay argv in a Check_Result SHALL run unchanged from the repository root and SHALL reproduce the same Status and the same Witness on the same Candidate.

### Requirement 5: Status and roll-up rules (P0)

**User Story:** As a reviewer, I want one rule that decides passed, failed or incomplete at every level, so that missing evidence can never look like success.

#### Acceptance Criteria

1. THE Check_Engine SHALL set an Obligation to `passed` only when its check ran on the current Candidate_Digest, every required observation was recorded and matched the Oracle under the Policy, and at least one in-domain case ran.
2. THE Check_Engine SHALL set an Obligation to `failed` when at least one non-excluded case diverged, the Candidate did not build, a stub was detected, or the target violated the Contract's permitted nondeterminism in repeat runs.
3. THE Check_Engine SHALL set an Obligation to `incomplete` when the Oracle is missing, zero cases ran, the check did not run, the harness could not establish whether the contracted surface was callable, or a case was unrecordable on a required input.
4. THE Check_Engine SHALL compute the Status of a Contract as `failed` if any required Obligation is `failed`, otherwise `incomplete` if any required Obligation is `incomplete`, otherwise `passed`. An empty required set SHALL yield `incomplete`. Within one Obligation a confirmed required failure takes precedence over missing observations; report both reasons.
5. THE Check_Engine SHALL report optional Obligations in the Check_Result and SHALL leave them out of the Contract Status.
6. WHEN a project holds several Contracts, THE Check_Engine SHALL compute the project Status with the same rule over all required Obligations of all Contracts. THE host SHALL grade against the owner-pinned list of required Contracts and public entrypoints. A missing required Contract or an empty manifest SHALL yield `incomplete` unless a confirmed failure already yields `failed`.
7. THE Check_Result SHALL keep `incomplete` distinct from `failed` in every count, table and exit code.

### Requirement 6: Receipt and independent verification (P0)

**User Story:** As a CI owner, I want a Receipt that stops holding the moment the Candidate, Contract or toolchain changes, so that a pass from an old checkout cannot be merged.

#### Acceptance Criteria

1. WHEN a `rewa check` finishes, THE REWA_CLI SHALL write a Receipt with: Status, Contract_Digest, Policy digest, source digest (commit and unit file bytes), Candidate_Digest, Language_Adapter and Check_Engine versions, toolchain versions, the digest of every Trace and report used, per-Obligation status, and the creation time.
2. WHEN the host or CI runs `rewa verify --receipt <file> --contract <file> --candidate <dir>`, THE Verifier SHALL recompute every digest the Receipt names. THE host SHALL obtain the expected source, Contract, Policy, checker and Oracle manifest independently of the Candidate. It SHALL rebuild executable output excluded from the digest using the sealed build inputs.
3. IF any recomputed digest differs from the Receipt, THEN THE Verifier SHALL report `invalid` with each differing field and SHALL exit with code 4.
4. IF the Receipt Status is not `passed`, THEN THE Verifier SHALL report that Status and SHALL exit with the code Requirement 3.4 gives for it.
5. IF a required Obligation in the Contract has no entry in the Receipt, THEN THE Verifier SHALL report `incomplete` and name that Obligation.
6. WHEN accepting a `passed` Receipt, THE Verifier SHALL independently rerun required checks against trusted Oracles on the immutable Candidate unless it can authenticate a matching result from a trusted grader. The deadline implementation SHALL use rerun. A fabricated pass with consistent report hashes SHALL be rejected.
7. THE Verifier SHALL decide only from digests, files and its own rerun, and SHALL ignore any text an agent wrote about the result.
8. THE Receipt SHALL never contain a secret value, an absolute home path or a model transcript.

### Requirement 7: Adapter conformance and failure classes (P0 for the classes, P1 for the probe suite)

**User Story:** As a maintainer of a language pair, I want the engine to tell a wrong port from a call it could not make, so that agents do not fix the wrong thing.

#### Acceptance Criteria

1. THE Check_Engine SHALL record the observed symptom (invocation, wire type, unmapped exception, value/outcome/effect or missing Oracle) separately from its contract disposition and any independently confirmed cause. Count each case once in verdict totals.
2. THE Check_Result SHALL report `excluded` only for predeclared domain exclusions, `incomplete` for adapter or Oracle gaps, and `failed` for a required mismatch demonstrated by an independent caller, including an unusable required API. An unmapped exception SHALL stay open until the contract or caller evidence resolves it.
3. WHERE the Contract marks the numeric type tag as not observable, THE Check_Engine SHALL compare numbers by value under the numeric Policy and SHALL count tag-only differences as matches.
4. WHERE the Contract marks the numeric type tag as observable, THE Check_Engine SHALL retain the `wire-type` symptom and grade a confirmed tag-only discrepancy as a required behavioral failure.
5. THE Language_Adapter probe suite SHALL include source-against-source runs and seeded wrong ports for: bool passed where an int is declared, integral float against int, error subclass hierarchy, JavaScript Invalid Date, the date 0001-01-01T00:00:00Z, values the target type cannot represent, and a Candidate that calls back into the source implementation.
6. WHEN a Language_Adapter is added for a new pair, THE Check_Engine SHALL accept it only after the probe suite passes on that pair: every source-against-source run matches and every seeded wrong port is caught.
7. IF the Candidate starts a process, loads a module or opens a network connection that reaches the source implementation, THEN THE Check_Engine SHALL mark the affected Obligations `failed` with reason `calls-source` where the Contract requires full replacement.

### Requirement 8: Policy versioning (P0)

**User Story:** As a person reading a score, I want every comparison rule change to carry a version and a reason, so that a better number cannot come from a looser rule.

#### Acceptance Criteria

1. THE Policy SHALL carry an ID, a version, a rationale and the date it was set.
2. WHEN a Policy changes, THE Check_Engine SHALL record a new Policy version and SHALL never rewrite an earlier Check_Result or Receipt.
3. WHEN a score is recomputed under a new Policy, THE Benchmark_Harness SHALL recompute every arm of the same split under that Policy and SHALL report the old and the new scores side by side.
4. IF a Policy is changed after the hidden split of a benchmark was opened, THEN THE Benchmark_Harness SHALL label every result computed under it `post-hoc` and SHALL require a new split for any confirmatory claim.

### Requirement 9: Candidate execution environment (P1)

**User Story:** As a user running unknown generated code, I want REWA to run the Candidate in a controlled environment, so that a check cannot leak data, reach the network or depend on my machine's clock.

#### Acceptance Criteria

1. THE Check_Engine SHALL run the source and the Candidate with the pinned time zone, locale, clock value, random seed, encoding and environment variables the Contract names.
2. WHILE a check runs a Candidate, THE Check_Engine SHALL deny outbound network access unless the Contract names a recorded stand-in for that endpoint.
3. THE Check_Engine SHALL run the Candidate with a working directory and temporary directory that are created for the run and deleted after it.
4. IF the Candidate writes outside its working and temporary directories, THEN THE Check_Engine SHALL fail the affected Obligation with reason `write-outside-sandbox`.
5. THE Check_Engine SHALL record the sandbox mode (`os-sandbox`, `container` or `process-only`) in the Receipt.

### Requirement 10: Evidence graph in Relate (P0)

**User Story:** As a coding agent, I want to ask which caller, trace or older regression bears on my next step, so that I replay the evidence that can change my decision.

#### Acceptance Criteria

1. THE Evidence_Graph SHALL store the node labels SourceUnit, Entrypoint, Port, Contract, Obligation, Trace, ParityGate, Witness, Receipt and Revision, and the relationship types CALLS, EXPOSES, PORTED_AS, CHECKED_BY, REPLAYED, FOUND, COVERS, REQUIRES, ISSUED and AT_REVISION, as needed by each shipped query, with provenance and revision fields documented in the design.
2. THE Evidence_Graph SHALL mark every CALLS edge with a provenance of `static`, `observed` or `inferred`, the source commit, the extractor version and the call-site file and line.
3. THE Evidence_Graph SHALL mark every node that comes from a file with the file path and its SHA-256.
4. WHEN source, Candidate, Contract, Policy or Oracle changes, THE Evidence_Graph SHALL preserve history and resolve current facts by the requested revision and digests. Recording a result on a second branch SHALL preserve valid evidence on the first.
5. WHEN selecting evidence, THE REWA_CLI SHALL distinguish current results from historical Witnesses proposed for replay. Only a check against the selected revision may close its Obligation.
6. THE REWA_CLI SHALL open a committed `.rl` store read-only from a new process and SHALL return the same rows as the process that wrote it.
7. THE Evidence_Graph SHALL be a single `.rl` file committed in the repository, so that a judge can inspect it without running the writer.
8. IF an edge the query needs has provenance `inferred` only, THEN THE REWA_CLI SHALL label the answer `unverified` and SHALL name the public-boundary Obligation that would confirm it.

### Requirement 11: Graph queries the agent uses (P0 for next, P1 for order and impact)

**User Story:** As a coding agent, I want three ready queries (port order, impact of a change, best next counterexample), so that I do not write Cypher during a fix.

#### Acceptance Criteria

1. WHEN the agent runs `rewa graph order --contract <file>`, THE REWA_CLI SHALL list the units of the Contract in dependency order, callees before callers, with units in one dependency cycle grouped into one step.
2. WHEN the agent runs `rewa graph impact --unit <id>`, THE REWA_CLI SHALL list every caller and Entrypoint that reaches the unit through current CALLS edges, with each related Obligation and its latest Status.
3. WHEN the agent runs `rewa graph next --unit <id>` or `rewa graph next --caller <id>`, THE REWA_CLI SHALL return the open Obligations reachable from that node and, for each, the Witness to replay first and its replay argv. For an uncovered Obligation without a Witness, THE REWA_CLI SHALL name the missing observation and the check needed to obtain it.
4. THE REWA_CLI SHALL rank `graph next` answers by: required before optional, `failed` before `incomplete`, Obligations at a public Entrypoint before internal ones, then most recent Revision.
5. THE REWA_CLI SHALL cap each graph answer at 2,000 tokens of output, counted with the tokenizer pinned in the experiment manifest, and SHALL print a continuation cursor when it truncates.
6. WHEN a caller transforms an input and the callee Trace does not establish the caller's observable outcome, THE REWA_CLI SHALL open a caller Obligation. For `format`, the trace includes numeric timestamps and the caller passes a normalized Date. Close this Obligation only after independently testing the caller's RangeError.
7. THE REWA_CLI SHALL print, with every graph answer, the Cypher text and parameters it ran, so that a judge can rerun the query with the `relate` CLI or the Node binding.

### Requirement 12: Flat control backend (P0)

**User Story:** As a judge or maintainer, I want the same facts in a flat file, so that I can see what the graph adds and what it does not.

#### Acceptance Criteria

1. THE REWA_CLI SHALL export every fact of the Evidence_Graph to a Flat_Index JSON file with the same node and edge records and the same provenance fields.
2. WHEN the agent runs a graph query with `--backend flat`, THE REWA_CLI SHALL answer it from the Flat_Index with the same output schema as the Relate backend.
3. THE repository SHALL test `graph next` on both backends over the same frozen facts and compare normalized answers byte for byte. Extend the check to `graph order` when it ships.
4. THE README SHALL state the measured difference between the two backends on the bundled example, including the case where they return the same answer.

### Requirement 13: MCP and Skill surfaces (P1)

**User Story:** As a coding agent in any host, I want the MCP tools, the Skill and the CLI to mean the same thing, so that a failing MCP transport never leaves me without a way forward.

#### Acceptance Criteria

1. THE MCP_Server SHALL expose `check`, `verify`, `evidence_show` and `graph_next` tools whose input and output schemas are the JSON Schemas of the matching CLI commands.
2. WHEN an MCP operation returns an error, THE MCP_Server SHALL report step, cause and retryability. For a dropped or timed-out transport, THE Host_Adapter SHALL derive exact fallback CLI argv from the original request without a response from the server.
3. THE MCP_Server SHALL answer a `check` call for a known unit without calling `plan`.
4. THE repository SHALL contain a test that runs the same fixture through the REWA_CLI and the MCP_Server and checks that the Status, Witness and Candidate_Digest are equal.
5. THE Skill set SHALL contain at most three Skills: one for Port and Upgrade work (`rewa-rewrite`), one for reading evidence (`rewa-evidence`) and one for Contract authoring (`rewa-contract`).
6. THE `rewa-rewrite` Skill SHALL instruct the agent to report completion only after `rewa verify` returns `passed`, and to hand any Delta to the Contract_Owner.

### Requirement 14: Setup, doctor and host matrix (P1)

**User Story:** As a new user, I want one setup command that shows what it will change and backs it up, so that my first check works without reading the source.

#### Acceptance Criteria

1. THE Setup_Command SHALL detect installed hosts, show the planned file changes with paths and backups, and apply them only after the user approves.
2. WHERE `--dry-run --json` is set, THE Setup_Command SHALL print the planned changes and SHALL write no file.
3. WHEN the Setup_Command edits an existing host configuration, THE Setup_Command SHALL keep a backup copy next to it and SHALL print its path.
4. THE Setup_Command SHALL generate every host configuration from one source file (`rewa.hosts.json`) in the repository.
5. WHEN the user runs `rewa doctor`, THE Doctor SHALL check Node, each toolchain the installed pairs need, the Relate binding, host registration and MCP tool discovery, and SHALL print one fix line per failed check.
6. THE README SHALL list each host with its verification state (`verified on <date>`, `transcript only` or `not verified`).

### Requirement 15: Repair loop, cost and escalation (P1)

**User Story:** As a user paying for model tokens, I want REWA to stop repair loops that do not converge, so that a stuck port costs a bounded amount.

#### Acceptance Criteria

1. THE Skill SHALL limit a repair loop to 5 verify rounds per Obligation, and SHALL stop earlier when 2 rounds in a row reproduce the same failing case IDs and observations without resolving an Obligation.
2. WHEN a repair loop stops without `passed`, THE Skill SHALL report the open Obligations, the last Witness and the replay argv to the user and SHALL hand any Obligation whose Oracle is in doubt to the Contract_Owner.
3. THE Benchmark_Harness SHALL record a span for every tool call with the bytes returned, the start and end time, the queue time, the retry count and the token counts of the next model turn.
4. THE Benchmark_Harness SHALL report USD per Project_Pass as the sum of the cost of every run of the arm, including failed runs, divided by the number of Project_Pass results.

### Requirement 16: Project-level rewrites (P2)

**User Story:** As a team migrating a module, CLI or service, I want the Contract to cover state, files, transactions and events at the public boundary, so that bugs between units are caught.

#### Acceptance Criteria

1. THE Contract SHALL support session Obligations: an ordered list of calls on one public surface with state carried between them.
2. THE Check_Engine SHALL check a CLI Obligation by its exit code, stdout, stderr and the files it creates, changes or deletes under a fixture directory.
3. THE Check_Engine SHALL check a service Obligation by status, headers, body, database rows after the transaction and the ordered list of emitted events, against recorded stand-ins.
4. THE Check_Engine SHALL group units in one dependency cycle into one check step with one shared Status.
5. WHEN a Contract requires that the Candidate replace the source, THE Check_Engine SHALL run the check with the source implementation absent from the Candidate's runtime path.
6. IF the Contract names an effect that the Check_Engine has no driver for, THEN THE Check_Engine SHALL set the Obligation `incomplete` with reason `no-effect-driver`.

### Requirement 17: Upgrade mode (P2)

**User Story:** As a platform owner moving Java 9 to Java 23, I want REWA to separate runtime changes from code changes, so that I approve only the changes I meant.

#### Acceptance Criteria

1. WHEN the job is `upgrade`, THE Check_Engine SHALL run three configurations: the original artifact on the old runtime (golden), the same artifact on the new runtime, and the rebuilt Candidate on the new runtime.
2. THE Check_Result SHALL report runtime-only differences (golden against same artifact on the new runtime) apart from code differences (same artifact on the new runtime against Candidate).
3. WHERE an approved Delta covers an input, THE Check_Engine SHALL compare that input against the Delta's expected Oracle and SHALL compare every other input against the golden run.
4. IF a difference falls outside every approved Delta, THEN THE Check_Engine SHALL fail the Obligation with reason `unapproved-delta`.
5. THE Contract SHALL record for each Delta the approver, the approval date, the scope (Obligations and input predicate) and the Contract version that introduced it.

### Requirement 18: Benchmark arms and fairness (P1)

**User Story:** As a researcher, I want three arms that differ only in the tool under test, so that a score difference can be attributed to REWA.

#### Acceptance Criteria

1. THE Benchmark_Harness SHALL run arm A (coding agent alone), arm B (the same agent plus Twinport pinned at `af24bfb`) and arm C (the same agent plus REWA pinned by commit and binary hash) on each project of a split.
2. THE Benchmark_Harness SHALL give the three arms the same model, effort, prompt, fixtures, permissions, toolchain, quota, wall limit and stop rule, and SHALL record the requested and the provider-returned model name.
3. THE Benchmark_Harness SHALL isolate user-level agent instructions (for example a home-directory `AGENTS.md`) from every arm and SHALL record the instruction files each arm could read.
4. THE Benchmark_Harness SHALL randomize arm order per project block with a recorded seed.
5. THE Hidden_Scorer SHALL run under a separate identity and mount set from the agent, with network disabled, on an immutable copy of the Candidate.
6. THE Benchmark_Harness SHALL record the agent's structured completion claim apart from the process exit code.
7. THE Benchmark_Harness SHALL preregister a blind paired Relate-versus-flat Dev pilot on 12 tasks with equal facts, 2,000 retrieval tokens, at most three retrieval calls and identical agent budgets per arm. Hide the expected caller and witness. Include clean, stale-edge and multiple-caller controls. Measure confirmed catches, false alerts, index cost, context and time to a qualifying fix. Continue investment on two extra confirmed catches, or equal detection with at least 20% improvement on the preregistered context or time metric and no new critical miss.
8. WHEN a public or Dev regression enters reusable evidence, THE Benchmark_Harness SHALL require independent replay, provenance, revision and applicable Contract/Policy, and deduplicate repeated observations. Compare frozen prior and updated knowledge on unseen Dev cases at equal budget. Report new catches, losses and false alerts; keep hidden Final results outside the learning loop.

### Requirement 19: Splits, ground truth and ledger (P1)

**User Story:** As a reviewer of a published claim, I want the splits, oracles and run list fixed before any score is seen, so that the result was not tuned on its own test.

#### Acceptance Criteria

1. THE Benchmark_Harness SHALL keep the 27 Twinport tasks as the regression and Dev set and SHALL never use them in a Final split.
2. THE Benchmark_Harness SHALL use the first 6 Dev repositories as the Pilot and expand to 24 Dev repositories total. The 100 Final repositories SHALL be disjoint by upstream, fork and dataset family from all development data.
3. THE Benchmark_Harness SHALL refuse to start a Final run unless a preregistration file with the sampling frame, strata quotas, exclusions, seeds, run order and primary analysis has a commit older than the first Final run.
4. THE Hidden_Scorer SHALL lock every Contract and Oracle of a split before the first agent run of that split and SHALL record their digests.
5. THE Hidden_Scorer SHALL pass a source-against-source control and catch each seeded regression of a project before that project enters a split.
6. THE Run_Ledger SHALL append one record per planned cell and per attempt, including failed, refused, timed-out, retried and missing cells, and SHALL never rewrite a record.
7. WHEN summarizing a split, THE Benchmark_Harness SHALL reconcile planned cells against terminal results, count missing or unfinished cells as non-passes in the assigned denominator and flag the matrix as incomplete. A planned record alone SHALL never count as an evaluated cell.
8. IF the source of a project is nondeterministic across 5 runs on a stratum, THEN THE Hidden_Scorer SHALL either fix the Oracle by a preregistered rule or exclude the project before the split is locked.
9. THE Benchmark_Harness SHALL gate expansion beyond Pilot on complete candidate and cost ledgers, at least 95% valid direct-check responses on supported probes, detection of every seeded critical regression and rejection of every stale receipt. Before opening Final, require at least three extra qualified Dev projects versus B, no new critical failure, and total cost and restricted mean time-to-pass no worse than A; publish a Dev trade-off if the gate is missed.

### Requirement 20: Metrics and publication rules (P1)

**User Story:** As a reader of the README, I want each claim tied to a preset rule, so that "more correct, cheaper, faster" means what it says.

#### Acceptance Criteria

1. THE Benchmark_Harness SHALL report Project_Pass/all assigned, false completions (claimed done and graded failed or incomplete) over all assignments and over all claims, severity, triaged causes, divergent cases, total USD, USD per Project_Pass, token categories, time to qualifying artifact and human time. Include every assigned run in restricted mean time-to-pass through a common cutoff; report undefined USD/pass at zero passes.
2. THE Benchmark_Harness SHALL compute paired comparisons per repository: exact McNemar for Project_Pass and paired bootstrap stratified by split stratum for cost and time, with Holm correction across the three primary metrics.
3. THE README SHALL state "reaches 90/100" only when arm C has at least 90 Project_Pass results on the Final split and no project counted as passed has a known required failure.
4. THE README SHALL claim simultaneous superiority to A only when the adjusted paired analysis supports a positive pass difference and upper cost and time ratio bounds below 1. Preregister the practical targets (+10 percentage points, −15% total cost, −15% time) and report attainment separately.
5. IF a confidence interval of a primary metric includes no difference, THEN THE README SHALL report the observed values and SHALL not claim an advantage on that metric.
6. THE README SHALL not claim a best published result unless REWA ran the named public benchmark with the same grader, metric, attempt count and budget class as the result it compares to.
7. THE Benchmark_Harness SHALL report runtime performance of the rewritten software (latency percentiles, throughput, CPU time, peak memory) only from a separate workload run on passed projects.

### Requirement 21: Budget gates (P1)

**User Story:** As the project owner, I want every paid run to need my approval and a hard cap, so that research cannot overspend.

#### Acceptance Criteria

1. THE Benchmark_Harness SHALL refuse to start a paid run unless an approval file for that stage names the stage, the cell list, the USD cap, the per-run cap, the expiry time and the bundle SHA-256.
2. WHILE the spent amount plus the reserved amount of running cells reaches the stage cap, THE Benchmark_Harness SHALL start no new cell.
3. THE Benchmark_Harness SHALL use these stage caps unless a newer approval file sets them: offline replay 0 USD, smoke 12 USD, agent ablation 48 USD, Pilot 180 USD, Dev 1,080 USD, Final 7,500 USD, compute excluded.
4. IF the model backend cannot enforce a USD or token cap, THEN THE Benchmark_Harness SHALL stop at the offline stage and report the missing cap. For subscription runs THE Benchmark_Harness SHALL record quota and estimated USD separately from incremental charges.
5. WHEN resuming a Dev batch, THE Benchmark_Harness SHALL reuse terminal cell records, record retries as separate attempts and respect shared reservations and provider limits. Extra attempts SHALL never replace the preregistered primary result.

### Requirement 22: Relate contest submission (P0)

**User Story:** As a Relate judge, I want to clone the repository, open the store and see the graph change an agent's next step without an API key, so that I can score Relate use and reproducibility myself.

#### Acceptance Criteria

1. THE README SHALL contain the Devpost template sections in substance: use case, which relationships matter, Relate mode (single file) and why, setup and run commands, and the path of the persistent store.
2. THE Submission_Package SHALL include a demo script that runs from a clean clone with Node 22, Go and the pinned date-fns checkout, needs no API key, and prints: the store query, the failing gate on `1e21`, the passing gate on the corrected port, the failing gate on 0001-01-01, the open caller Obligation and the invalidated Receipt.
3. THE Submission_Package SHALL include a disclosure text that lists the Twinport code reused from 2026-12-08 to 2026-12-10, the commit range of work done for the Relate entry, the third-party libraries and data, and the AI tools used.
4. THE Submission_Package SHALL identify project start evidence, release SHA, reused code and new contest work separately from the Infer-a-thon snapshot. List owner steps to publish, keep the repository public with required topic `relate` through the winner announcement, optionally add `relate-neo4j-hackathon`, upload the video and submit.
5. WHERE a feature needs a paid model, THE README SHALL name the provider, the model and the environment variable where the judge enters a key.
6. THE demo video SHALL run 60–120 seconds, open without login and show a persisted graph and a real replay. A claim about an agent changing its decision SHALL link the actual prompt, selected action and independent result. Label a scripted walkthrough as such.
7. THE Submission_Package SHALL use the Relate name only to identify the product and SHALL not modify the Relate logo or mascot.

### Requirement 23: README rewrite (P0)

**User Story:** As a first-time visitor, I want the top of the README to tell me who REWA is for, which bug it catches and how to see it myself, so that I can decide in one minute.

#### Acceptance Criteria

1. THE README SHALL keep the current layout order: centered logo, H1 with tagline, bold pitch, short paragraph, badge row, button row, hero image with caption, then the H2 sections in the baseline README order.
2. THE README SHALL state the Node requirement as Node.js 22 or later, equal to `package.json` `engines.node`.
3. THE README quickstart SHALL contain only commands successfully rerun from the documented clean checkout and environment. Retain the release SHA, commands and outputs.
4. THE README SHALL move every unbuilt command to a Roadmap section.
5. THE README SHALL show the Twinport Iteration 1 numbers with their limits: 12 functions, one run per arm, 3 discordant pairs, McNemar p = 0.25, cost up 79.5%.
6. THE README SHALL pass `npm run readme-check` and preserve layout and caption checks when updating expectations for the REWA name.

### Requirement 24: Self-review cases (P0)

**User Story:** As the project owner, I want the four risky situations covered by named requirements and tests, so that I can check the spec before code exists.

#### Acceptance Criteria

1. WHEN an agent reports completion and a required Obligation has no Oracle, THE Verifier SHALL return `incomplete` and name the Obligation.
2. WHEN one byte of the Candidate changes after a `passed` Receipt was written, THE Verifier SHALL return `invalid` with field `candidateDigest`.
3. WHEN the Evidence_Graph and the Flat_Index return the same answer for a query, THE README and the Benchmark_Harness SHALL report the tie and SHALL claim no retrieval gain for the Evidence_Graph on that query class until the blind ablation in Requirement 18.7 supports one.
4. WHERE the deadline leaves time for one use case only, THE tasks plan SHALL first ship the date-fns caller-to-witness replay, explicit coverage gap, independent check, persisted graph, flat control and clean-clone judge walkthrough. General CLI features and other surfaces SHALL follow that release.
5. THE Submission_Package SHALL map the rubric to reproducible actions: inspect the graph and provenance (30), reproduce fail/pass/extended-trace fail (25), identify the remaining caller obligation (20), run from a clean clone (15), and show how stored behavior informs a second check (10).
