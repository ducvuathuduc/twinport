# Compare a Node upgrade

Start with two trusted Node executables and two self-contained ESM programs.
Each program receives a JSON array on stdin and writes a JSON array on stdout,
with one result per input in order. REWA runs each in a fresh directory.
Run only code you trust. The process can access your operating system.

Save this as `before.mjs` and copy it to `after.mjs`. Save `[1.0001,2]` in
`inputs.json`. Adjust the two executable paths to your installation.

~~~js
import { readFileSync } from "node:fs";
const inputs = JSON.parse(readFileSync(0, "utf8"));
const convert = x => typeof Float16Array === "function" ? new Float16Array([x])[0] : x;
console.log(JSON.stringify(inputs.map(convert)));
~~~

~~~sh
rewa upgrade --old-node ./node22 --new-node ./node24 --original before.mjs --candidate after.mjs --inputs inputs.json
~~~

On Node 22.23.5 and 24.24.0 the first value changed from 1.0001 to 1.
Look at `runtime` for changes to the unchanged program, `code` for differences
between programs on the new runtime, and `endToEnd` for the overall change.
A code change that cancels a runtime change still needs review.

A match exits 0. Unapproved differences exit 1. Invalid arguments exit 2.
Incomplete observations exit 3. To approve an intentional change, pass
`--approvals file.json` containing an array of objects. For each reviewed
difference, copy the complete output `scope`, set `version` to 1, provide
`reviewer` and a YYYY-MM-DD `date`, and choose `pair` of `runtime` or `code`.
The `predicate` object must have `kind` equal to `equals` and the exact
`index`, `before` and `after` values. An approved run exits 0 with
`approved-deltas`. Keep this file under reviewer control. Names are unsigned.
Only JSON values are compared. Logs, filesystem effects and timing are outside
this comparison.

## Separate a reconstruction error from a translation error

~~~sh
rewa handoff --source examples/recovered/Recovered.cs
rewa handoff --source examples/recovered/Recovered.cs --evidence evidence.json --observations rows.json
~~~

The preview prints a Go port and the required probe values for the bundled
C# Charge template. Run the original, reconstruction and port independently.
Supply one row per probe, for example
`{"units":1001,"original":"35","reconstruction":"35","target":"35"}`
inside a JSON array. Results are signed integer strings. Evidence is an
optional REA analysis record or MCP tool result. REWA compares the supplied
observations pairwise. It does not authenticate their origin. An incomplete
observation set exits 3 and stays unverified. A complete mismatch exits 1.
