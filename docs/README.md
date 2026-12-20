# REWA · Rewrite Anything

## Where to start

| What you have | What to run from a built checkout | What you learn |
| --- | --- | --- |
| A minute to try it | `node try.mjs` | Why an escape function can pass the table and fail on a second call |
| Rust or Python escape port | `node dist/rewa-cli.js review --suite escape --target rust --example bad` | [Standalone port and regression](../review/README.md#rust-and-python) |
| Rust library | `node dist/rewa-cli.js review --suite integer --target cargo --example good` | [Cargo review](../review/README.md#cargo-libraries) |
| A trusted Go package | `node try.mjs escape PORT` | [Review](../review/README.md): table, fresh-process and warm sequences, a reduced Go test and a replayable receipt |
| Several contracts for one project | `node dist/rewa-cli.js project --manifest FILE --sha256 DIGEST` | [Project verification](project.md) with an owner-pinned manifest |
| A reconstructed pricing rule | `node try.mjs --charge 1751 --bench` | [Windows fixture](../examples/recovered/README.md) with separate checks for reconstruction and translation |
| A coding agent | `node try.mjs --setup` | Read-only setup preview and [workflow skill](../skills/rewa-review/SKILL.md) |
| A trace or a missed caller | `node dist/rewa-cli.js check --help` | [Historical contract example](../examples/date-fns-isvalid/README.md) |

[Architecture and trust model](architecture.md) · [Benchmark plan](benchmark-plan.md) · [Fixed-candidate results](../bench/fixed-candidates/README.md) · [Roadmap](roadmap.md)

The portable folder runs without npm. Source development needs the existing dependencies and a build. The published `rewa-mcp@0.1.0` predates `review`, `project` and `handoff`.

## Source checkout

The npm archive ships compiled commands, the skill, drivers and example ports. In the source repository, start with these paths:

| To change | Look in |
| --- | --- |
| CLI and MCP | `src/toolkit-cli/commands` and `src/mcp/tools.ts` |
| Candidate review and reduction | `src/rewa/review.ts`, `sequence.ts`, `escape-targets.ts` |
| Project verification | `src/rewa/project.ts` and [project manifests](project.md) |
| Host integrations | `templates/` and [generated plugins](../plugins/README.md) |
| Regression tests | `tests/rewa` and `tests/mcp` |
| Benchmark | `bench/ports.mjs` and `bench/fixed-candidates` |
| Original research CLI | [Legacy manual](legacy/migration-agent.md) |

Twinport remains in compatibility commands, historical results and the MCP data directory.
