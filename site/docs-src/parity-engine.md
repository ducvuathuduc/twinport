---
title: CLI reference
summary: Run REWA from your terminal or let your agent choose the command. Start with a demo, then check a candidate against your own inputs.
---

# CLI reference

```bash
npx rewa-agents --help
```

## Review

Compare a candidate with the original and reduce the first mismatch to a regression test.

```bash
npx rewa-agents review --help
```

| Option | What it selects |
| --- | --- |
| `--suite` | `escape`, `date`, `integer` or `float` |
| `--target` | `go`, `rust`, `cargo` or `python` for a compatible suite |
| `--candidate` | Directory containing your implementation |
| `--member` | Package in a Cargo workspace |
| `--challenge` | Reviewer cases and required sequences |
| `--schedule full` | Complete call schedule |
| `--json` | Structured result for automation |

[Try a complete example](../getting-started/#catch-a-cache-bug).

## Verify

For a bundled review, use the printed `review --verify` command with the same suite, target and candidate. For a project contract, use `check` to create the receipt and `verify` to replay it. Use `evidence show` to inspect a group of differences.

## Guard

For the Go escape example, save a copy outside the port. Reuse the same directory on the next attempt.

```bash
npx rewa-agents guard accept ./port --suite escape --store ./repairs
```

The result includes the retained path and score. Check the receipt for a passing result before merging.

## Project

Run several contracts from one manifest. Pin its digest before reviewing changes. Each passing result gets an independent replay.

```bash
npx rewa-agents project --help
```

## Upgrade

Give REWA two Node executables, two standalone JavaScript modules and a JSON array of inputs. Each module reads the array from stdin and prints one result per input in a JSON array.

```bash
npx rewa-agents upgrade --help
```

Read `runtime` for changes caused by Node, `code` for changes introduced by the rewrite, and `endToEnd` for the result a caller sees.

On Windows, try the command below with `node22.exe` and `node24.exe` in the current folder. Save `[1.0001,2]` in `inputs.json`. For a runtime-only comparison, use this same program in both `original.mjs` and `candidate.mjs`.

```js
import { readFileSync } from "node:fs";
const values = JSON.parse(readFileSync(0, "utf8"));
const convert = x => typeof Float16Array === "function"
  ? new Float16Array([x])[0] : x;
console.log(JSON.stringify(values.map(convert)));
```

```bash
npx rewa-agents upgrade --old-node ./node22.exe --new-node ./node24.exe --original original.mjs --candidate candidate.mjs --inputs inputs.json
```

On Node 22.23.5 and 24.24.0, the first value changed from `1.0001` to `1`. The code comparison stayed empty. The command exits with code 1 to flag the runtime change.

## Handoff

Start from a reconstructed C# billing rule. An optional REA Evidence record identifies its origin. Supply observations from all three programs to compare the original, reconstruction and Go target.

```bash
npx rewa-agents handoff --help
```

With the supported `Recovered.cs` template in the current folder, preview the Go translation and the inputs to measure.

```bash
npx rewa-agents handoff --source Recovered.cs
```

## Record and replay

Use these commands for your own [language pair](../language-pairs/). Open the command's help for its required files and flags.

| Command | Action |
| --- | --- |
| `init` | Create a run configuration |
| `pairs` | Inspect available pairs and type mappings |
| `plan` | Identify functions to move |
| `record` | Capture the original answers, exceptions and output |
| `replay` | Run the candidate on the same inputs |
| `fuzz` | Generate edge cases and reduce differences |
| `gate` | Decide whether the recorded cases match |
| `port` | Generate and check a port with a configured model |
| `report` | Read the comparison report |
| `audit verify` | Verify a run's audit log |
| `bench` | Compare benchmark runs |

To reuse an existing recording, choose the Rust Anything or Go Anything engine. For the escape example, REWA can import unary string calls and replay their order.

## Find affected callers

Use `graph build` to index a contract and its recorded runs. Use `graph next` to prioritize callers, or `graph query` for a read-only query.
