# Lane B · Repair Guard

Run `rewa guard accept <dir> --suite date --store <separate-dir>` for a trusted Go candidate. The MCP `guard` tool uses a named pool under its runs directory and requires server startup with `--approve`. Use a separate store for each candidate lineage. The result includes the decision, the retained candidate digest and its snapshot path, and receipts when scoring completes.

A score records build status, table and sequence failures, held-out failures, side effects, crashes, and stubs. Every available dimension must stay at least as good as the best recorded score. The optional `--held-out` file uses the reviewer challenge format. Its score covers the challenge-augmented run and includes the common table and sequence checks. The store pins the input bytes and review configuration. The optional `--protect` pins an owner-controlled file outside the candidate. Accepted snapshots pin recognized candidate test, oracle, challenge and contract files. Literal output matching and harness detection use static heuristics and can miss variants or flag legitimate code. Review executes trusted source and does not provide an OS isolation boundary.

## Changes

- `src/rewa/guard.ts` stores candidates by digest and implements scoring and policy checks.
- `src/rewa/review.ts` exposes the pinned oracle table outputs to in-process callers. Review CLI and MCP responses retain the existing shape.
- `src/toolkit-cli/commands/guard.ts`, `src/toolkit-cli.ts`, and `src/mcp/tools.ts` expose the feature.
- `tests/rewa/guard.test.ts` exercises the policy rules and snapshot retention. `tests/rewa/guard-entrypoints.test.ts` exercises actual Go candidates across CLI and MCP. The MCP list expectations in `tests/mcp/mcp-client.test.ts` and `tests/mcp/stdio-smoke.test.ts` include the new tool.
- `tests/rewa/guard-step5.mjs` scores adjacent frozen attempts from the paired benchmark.

## Local verification

Windows amd64 with Node v22.23.5 and Go go1.27.4.

| Command | Exit | Observation |
| --- | ---: | --- |
| `node node_modules/vitest/vitest.mjs run tests/rewa/guard.test.ts` before implementation | 1 | Import failed because Repair Guard was absent. |
| `node node_modules/typescript/bin/tsc -p tsconfig.json` | 0 | Compiled package. |
| `node node_modules/vitest/vitest.mjs run tests/rewa/guard.test.ts tests/rewa/guard-entrypoints.test.ts tests/mcp/mcp-client.test.ts tests/mcp/stdio-smoke.test.ts` | 0 | 26 passed across 4 files. |
| `node dist/rewa-cli.js guard accept review/date/good --store <temp>` | 0 | Retained the baseline with zero table or sequence differences. |
| `node dist/rewa-cli.js guard accept review/date/bad --store <same-temp>` | 1 | Rejected 3 table failures and 1,270 sequence failures. The best digest stayed `8be844b9fd49a0893edf3126f08bc39a6ec529eb637cf0640021fd1f464cf677`. |
| `node tests/rewa/guard-step5.mjs` | 0 | Post-hoc: 60 frozen attempts, 48 adjacent comparisons, 3 regressions blocked, 0 static policy violations among repairs. |
| `git diff --cached --check` | 0 | No whitespace errors. |

The three post-hoc regressions were Axios draft to A on held-out observations, Axios B to B2 on sequence and held-out observations, and jQuery draft to B on build. Eleven transitions had comparable sequence counts. The scorer omits unavailable dimensions per pair and uses the original benchmark's saved observations. It did not run the Rust candidates again because `rustc` was unavailable in this lane. These are adjacent frozen transitions and do not estimate a new run after Guard changes the repair history. Direct end-to-end tests covered Go. Rust, Cargo and Python Guard end-to-end checks and the full suite remain integration work.
