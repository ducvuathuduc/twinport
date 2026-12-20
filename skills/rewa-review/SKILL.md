---
name: rewa-review
description: Compare a trusted Go, Rust or Python port with a pinned JavaScript caller. Use when reviewing a migration, reproducing a mismatch or verifying a repair before merge.
---

# Review a port

1. Identify the public function and the behavior the reviewer requires. Keep private challenges outside the candidate. Use a trusted checkout. Never grant execution approval, register a host or edit its settings silently.
2. With a REWA server started with `--approve`, call `review`. Use `date` for Go, `escape` for all targets or `integer` for exact signed multiply-add on Rust, Cargo or Python. Go is the default. For `target: cargo` use the workspace root, select `member` by package name, and verify the root lockfile, sibling sources and vendored crates. Report coverage only for the selected API. For a standalone file use rust or python. Never fall back from a rejected crate to just one source file. Pass the candidate directory inside the server workspace.
3. Read `decision` and `exitCode`. A successful tool call may report failure. For Unicode-sensitive escape callers include reviewer cases with combining marks, variation selectors and joined emoji. Inspect table and sequence differences, crashes, effects, and uncovered cases. Report an incomplete check as unresolved.
4. Reproduce a mismatch with the emitted test beside a disposable copy of the candidate. Keep the original test and run the same test on the repair. Do not edit the oracle or the approval manifest.
5. Run a new review after edits. Call the returned `replay.tool` with its exact `replay.arguments`. Require both `decision: passed` and `verified: true`. Report the checked files, inputs, platform and limits.
6. For multiple owner-pinned contracts use `project`. A helper passing cannot certify its callers. A C# `handoff` is an unverified preview and requires independent original observations.

Example MCP arguments:

~~~json
{"suite":"escape","target":"rust","candidate":"port","challenge":"cases/reviewer.json"}
~~~

When MCP is unavailable, the equivalent CLI from an installed beta is:

~~~sh
npx --no-install rewa review --suite escape --target rust --candidate port --challenge cases/reviewer.json --json
~~~

Use the returned `replayArgv` as an argument vector. Avoid parsing a shell string. Never send private inputs or receipts to a third party.
