# Reviewing a Go change

Start with a trusted Go package. The beta builds and runs it locally. It makes no model calls. Give your coding agent only the source and the public examples. Keep the reviewer's extra cases separate until the candidate is frozen.

## Run locally

From the portable folder or built checkout, run the following against a trusted package. Replace PORT with the path to your own folder.

~~~sh
node try.mjs
node try.mjs escape review/escape/cache
node try.mjs date PORT 1e21
~~~

The demo exits successfully only after the supplied repair verifies. The second command exits 1 on purpose. Append `--verify PATH` with the receipt path from its JSON output.

The table runs twice. A separate process exercises the public formatter or escaper with A, A, B, A for each adjacent pair, wrapping around. It repeats the schedule once. Only the pinned caller inputs and the optional literal participate in this extra pass. Private challenge rows stay in the table. Read `decision` and both failure counts.

REWA tries suffixes of one, two and three calls and the full failing prefix, each in two fresh processes. A reproduced sequence whose last call matches alone yields `order_test.go` next to the receipt. Inspect it before copying it to a disposable copy of the Go package with its own module. Run `go test -count=1 -run ^TestREWAOrder$ .` there. Keep the original candidate folder free of test files. Use synthetic values.

The v3 receipt covers the schedule and observations. Recheck older receipts with the build that issued them or run a fresh review. Reduction does not prove a global minimum.

## Coding agent

Run one of these commands **from the built checkout** with a temporary host profile. It registers a local Node process and enables gated writes and execution for this server. Keep the install separate from an existing server registration.

```sh
codex mcp add rewa-beta -- node dist/mcp/main.js --approve
claude mcp add rewa-beta -- node dist/mcp/main.js --approve
```

For Windows PowerShell use the corresponding `.cmd` launcher. If the host starts elsewhere, set its working directory to this project and use the absolute entry path. Restart the host. Without `--approve`, the MCP server refuses review. It still maintains a session audit. The beta uses the existing per-user `.twinport/runs` directory for MCP receipts. CLI output defaults to `runs/` in your working directory.

> Port the UTC calendar date caller to Go in port/. Check its public behavior against date-fns. Use review with suite date and candidate port. Show me the input and both outcomes. Fix the smallest mismatch and call review again with the returned receipt as verify. Explain which callers are still outside scope.

To check the MCP exchange, start in the project with the unmodified bad port. Ask for the tool by name with these arguments. Each step uses the actual files in the same directory.

| Step | Tool arguments or action | Expected decision |
| --- | --- | --- |
| 1 | `{"suite":"date","candidate":"port","input":"invalid"}` | failed, four differences in 154 observations |
| 2 | Ask the agent to edit the message and repeat step 1 | passed |
| 3 | Repeat step 1 with `verify` set to the absolute receipt path returned in step 2 | passed, `verified` is true |
| 4 | Change `input` to `-86400001` and omit `verify` | passed, 1969-12-30 |
| 5 | Append a space to the candidate and repeat step 3 | invalid |

The agent edits code. The tool builds and compares it. A successful tool call can report a failed decision. To remove the registration, use `codex mcp remove rewa-beta` or `claude mcp remove rewa-beta`, then restart the host. Retain any receipts you need. Host inference and billing depend on your account.

## Reviewer's check

Use an independent trusted installation in CI. Keep this command outside the candidate's control. From a source checkout, run

```sh
node dist/rewa-cli.js review --suite date --candidate review/date/good --challenge review/more.json --json
```

Replace the challenge file with a private array of 1 to 256 objects. Each object has exactly two string fields, `op` and `value`. Date accepts `format` (milliseconds or `invalid`), `float` (number, `nan`, `inf`, `-inf`), `datetime` (valid integer milliseconds), or `string`. Escape accepts `escape` and Unicode text. See [more.json](more.json). Keep the file for verification. The CLI appends the extra rows and binds the receipt to them. A witness may reveal a failing input. Use synthetic data.

| Exit | Decision | Next action |
| --- | --- | --- |
| 0 | Passed on these rows | Rebuild and rerun with the printed `--verify` command. Inspect the diff. |
| 1 | Behavior differs | Check table and sequence failures, fix and rerun. |
| 2 | Usage error | Check `review --help` and paths. |
| 3 | Incomplete | Restore the toolchain, pinned assets or buildable entry point. |
| 4 | Invalid receipt | Check file changes, extra inputs, Node and Go versions. Generate fresh evidence. |

The receipt records digests of input rows, observations, source bundle, runner, contract, tool implementation and candidate. It is unsigned. Verification recomputes the result from trusted package bytes. It cannot establish authorship or detect every hardcoded answer. Keep a trusted copy of the reviewer inputs and package. The caller paths describe the pinned source. They do not prove which internal calls an arbitrary candidate makes.

## Scope

| Suite | Source | Go API | Observations |
| --- | --- | --- | --- |
| date | [date-fns](https://github.com/date-fns/date-fns/blob/a9739fb3e5384a810e90d7376446f6d84ecc5029/pkgs/core/src/format/index.ts#L368-L371) | IsValid(any) bool, Format(float64) (string, string, string) | 118 range and 27 year rows overlap. Eight UTC calendar checks use yyyy-MM-dd. Invalid Date crosses as NaN. Compare return value, error class and message exactly. |
| escape | [Lodash](escape/README.md) | Escape(string) string | Eight fixed string cases and a single apostrophe. No JavaScript coercion. |

Each candidate consists of a flat directory containing production `.go` files only, package `port`. Allowed direct imports are time, math, fmt, strings and strconv. The runner copies files to a temporary directory, disables Go downloads and cgo, limits child output and runtime, and runs twice. It does not isolate the operating system, network or filesystem. Use a disposable sandbox for untrusted changes. Cancellation during a synchronous build may wait for timeout. No evidence covers other formats, locales, concurrency, I/O, transactions or side effects.

The earlier `check`, `verify` and Relate graph use their original contract and traces. The legacy replay adapters cover TypeScript or Python to Go, and JavaScript or Python to TypeScript. Those modes carry separate evidence. A beta receipt cannot close an older graph obligation.

## Add an adapter

1. Start from the [escape contract](escape/contract.json). Pin source provenance, license, caller, required observations and controls before writing the port.
2. Build a self-contained oracle and compare it to upstream tests. From source, run `node scripts/review/rebuild-escape.mjs --check` or, after the historical demo, `node scripts/review/rebuild-date.mjs`. Check hashes and inspect the diff. Preserve license notices.
3. Add a runner like [main.go](escape/main.go) and both a matching candidate and a one-change negative control. Each observation is a three-string array of return value, error class and error message.
4. Extend the suite selector, reviewed hashes and input validation in `src/rewa/review.ts`, the CLI and MCP schemas. Run `npm run build` and `npm test -- tests/rewa tests/mcp`. Test a wrong class, missing oracle, stale receipt and a fresh input. Require another reviewer to approve any changed expectation.

Adapters are compiled into the trusted package. No arbitrary plugin is loaded during review.
