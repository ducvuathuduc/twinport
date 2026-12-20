# REWA · Rewrite Anything

## Where to start

| What you have | What to run from a built checkout | What you learn |
| --- | --- | --- |
| A minute to try it | `node try.mjs` | Why an escape function can pass the table and fail on a second call |
| Rust or Python escape port | `node dist/rewa-cli.js review --suite escape --target rust --example bad` | [Standalone port and regression](../review/README.md#rust-and-python) |
| A trusted Go package | `node try.mjs escape PORT` | [Review](../review/README.md): table, fresh-process and warm sequences, a reduced Go test and a replayable receipt |
| Several contracts for one project | `node dist/rewa-cli.js project --manifest FILE --sha256 DIGEST` | [Project verification](project.md) with an owner-pinned manifest |
| A reconstructed pricing rule | `node try.mjs --charge 1751 --bench` | [Windows fixture](../examples/recovered/README.md) with separate checks for reconstruction and translation |
| A coding agent | `node try.mjs --setup` | Read-only setup preview and [workflow skill](../skills/rewa-review/SKILL.md) |
| A trace or a missed caller | `node dist/rewa-cli.js check --help` | [Historical contract example](../examples/date-fns-isvalid/README.md) |

[Architecture and trust model](architecture.md) · [Benchmark plan](benchmark-plan.md) · [Fixed-candidate results](../bench/fixed-candidates/README.md) · [Roadmap](roadmap.md)

The portable folder runs without npm. Source development needs the existing dependencies and a build. The published `rewa-mcp@0.1.0` predates `review`, `project` and `handoff`.

## Where to change it

| Area | Authoritative files | Check |
| --- | --- | --- |
| Entry points | [CLI](../src/rewa-cli.ts), [commands](../src/toolkit-cli/commands), [MCP](../src/mcp/tools.ts) | [stdio](../tests/mcp/stdio-smoke.test.ts) |
| Caller comparison | [Review](../src/rewa/review.ts), [schedules and reduction](../src/rewa/sequence.ts), [project](../src/rewa/project.ts), [handoff](../src/rewa/handoff.ts), [pinned inputs](../review) | [Regression tests](../tests/rewa) |
| Reusable parity engine | [Engine](../src/engine), [adapters](../src/adapters), [runners](../harness), [formats](../schemas) | [Language pairs](../tests/pairs) |
| Host integrations | [Templates](../templates), [generator](../src/catalog), [packaged outputs](../plugins/README.md) | `npm run catalog-check` |
| Documentation | [Source pages](../site/docs-src), [generator](../scripts/site-build.ts), [landing page](../site/index.html) | `npm run site-build -- --check` |
| Maintenance | [Oracle rebuilds](../scripts/review), [measurements](../scripts/studies), [walkthroughs](../scripts/demo) | Old top-level script names forward to these modules |
| Prior work | [Pilots](../examples/README.md), [benchmarks](../bench) | Keep recorded inputs, IDs and paths stable |
| Original research CLI | [Manual](legacy/migration-agent.md), [entry](../src/cli.ts) | [Legacy regression](../tests/legacy-cli-regression.test.ts) |

REWA is the product. The repository URL, compatibility commands, plugin IDs and MCP data directory retain the Twinport name. A prior benchmark uses that name for the version measured. Generated copies follow their templates. Never edit a recorded result to update the brand.
