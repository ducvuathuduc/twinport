# Review a port before merge

A passing helper does not certify its callers. Ask the reviewer to pin the required entry points, then let REWA check all their contracts and independently replay each provisional pass. This beta adds `rewa project` to the CLI and a `project` tool with the same arguments (`manifest`, `sha256`) to the local MCP server started with `--approve`. It makes no model call. The published `rewa-mcp@0.1.0` has neither.

## Reproduce the two decisions

Use the **beta source tree** with Node 22+, Git and Go 1.23+. Run commands from its root. Initial setup downloads dependencies and the examples' original repositories. Read the example code first and run only trusted ports on an isolated machine.

```sh
npm ci
npm run build
node examples/second/smoke.mjs
```

The [es-toolkit example](../examples/second/README.md) covers two public functions. The helper `sum` can pass even when the port of its caller `mean` changes what happens to an empty array. Try the regression first. Expect exit 1.

```sh
node dist/rewa-cli.js project --manifest examples/second/project-regression.json --sha256 aab96a7f047a6331992250caa56a18b4384bdedfb3e9edf848bc61c53f4584b5
```

The original returns NaN. The broken port returns zero. Compare the correct implementation on the same cases. Expect exit 0 and check the generated report for `verified: true`.

```sh
node dist/rewa-cli.js project --manifest examples/second/project-correct.json --sha256 ed56a97f3b5e390ddd60ab30ea137c0e3504045e4a279ccfd5ca61dc28aca19f --json
```

For a missing caller check, use the [date-fns walkthrough](../examples/date-fns-isvalid/README.md).

```sh
npm run rewa:demo
npm run rewa:project
```

The second command intentionally exits **3**. Both `isValid` traces can match while the public `format` exception still lacks a reference trace. Keep the review open. Try changing one byte of a **copy** of the manifest and supplying its old SHA-256 to the CLI. Expect exit 2 before any candidate runs.

## Bring your own agent

Give a coding agent the repository, the approved manifest, and its digest from a trusted reviewer. Start with this instruction.

> Run the pinned project command. Identify the first required failure and the caller. Use the replay arguments in the report. Change only the candidate. Preserve all contracts, traces and the manifest. Rerun the original project command. Return the decision, tree digest, proof path and any unverified behavior.

The agent proposes a patch. The host owns the check. Keep the verifier, approved manifest hash and reference material outside the agent's writable scope. In CI, run a trusted installation of REWA in a separate job on a frozen checkout. Never compute a trusted hash from the pull request itself.

## What a pin covers

Each [manifest](../examples/second/project-correct.json) uses `rewa.project/1`. Its `contracts` array names one or more contracts. Each row contains the path to the contract, its canonical JSON `digest`, the `candidate` directory and mandatory `entries` in file#symbol form. Resolve paths from the current working directory. Use ordinary files in this directory. The manifest pin is SHA-256 over exact file bytes. For a new trusted contract use `loadContract(path).digest` from `dist/rewa/contract.js`. Keep the owner's manifest pin in protected CI configuration.

The JSON report includes the full candidate tree digest, per-contract decisions, a receipt path when available, missing entries and the first recorded witness. Replay arguments are an array to preserve quoting. Rerun the full project after a local fix. A successful partial replay is not project approval.

| Exit | Meaning |
| --- | --- |
| 0 | All required items passed their checks and independent reruns. |
| 1 | A required behavior failed. This takes precedence over other gaps. |
| 2 | Check invocation, manifest shape or trusted manifest digest. |
| 3 | Evidence, required coverage or a usable execution environment is missing. |
| 4 | A contract pin, receipt or checked input was invalidated. |

The owner decides how much of the project is in scope. This checks a finite set of recorded observations. It does not discover every caller, validate the provenance of a maliciously supplied oracle, isolate hostile code or guarantee equivalence for all inputs. Use a clean pinned source checkout and locked dependencies. Run untrusted work in a disposable environment without credentials or network access. Process-level controls alone do not provide that isolation.
