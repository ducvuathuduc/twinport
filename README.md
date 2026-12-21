<div align="center">

<img src="site/assets/rewa.png" alt="REWA" width="104" height="104">

# REWA: Rewrite Anything

**Change the language and keep the behavior.**

Ask your agent to port a function, rewrite a module, or upgrade Node.js. REWA compares both versions and turns a changed result into a test you can keep.

[![GitHub stars](https://img.shields.io/github/stars/ducvuathuduc/twinport?style=flat-square&logo=github)](https://github.com/ducvuathuduc/twinport)
[![Node.js runtime](https://img.shields.io/badge/node-22%2B-333333?style=flat-square)](#quickstart)
[![MIT license](https://img.shields.io/badge/license-MIT-414141?style=flat-square)](LICENSE)
[![Follow on X](https://img.shields.io/badge/X-%40vtech_studio-202020?style=flat-square)](https://x.com/vtech_studio)

<p>English · <a href="README.vi.md">Tiếng Việt</a></p>

<a href="#quickstart"><img alt="Get started" src="https://img.shields.io/badge/Get%20started-171717?style=for-the-badge" height="40"></a> <a href="https://rewriteanything.tech/"><img alt="Docs" src="https://img.shields.io/badge/Docs-414141?style=for-the-badge" height="40"></a> <a href="https://rewriteanything.tech/docs/benchmark/"><img alt="Benchmark" src="https://img.shields.io/badge/Benchmark-16151c?style=for-the-badge" height="40"></a>

<br />

<img src="site/assets/claude-date-fns.gif" alt="Claude Code uses REWA to repair the date-fns Go port and verify the result" width="900">

<sub>Claude Code repairs the date-fns Go port · Recorded terminal output, idle time shortened</sub>

</div>

## What REWA catches

A Rust port of HTML escaping matched **224 out of 224** recorded examples. Then REWA called it twice with the same input.

| Call | Input | Result |
| --- | --- | --- |
| First | `<b>A&B</b>` | `&lt;b&gt;A&amp;B&lt;/b&gt;` |
| Second | `<b>A&B</b>` | `<b>A&B</b>` |

The cache returned raw HTML on a hit. REWA reduced the failure to those two calls and wrote a [Rust regression test](bench/upstream-compare/rust-hh/rewa_regression.rs). It reproduced the bug and passed on the corrected implementation.

## Quickstart

With [Node.js](https://nodejs.org/en/download) 22 or later, run this in your project.

```bash
npx rewa-agents setup
```

Choose your agent, confirm the files to update and restart the agent. [Installation guide](https://rewriteanything.tech/docs/install/) · [Live preview](https://preview.twinport.pages.dev/)

## Use with your agent

Start with one caller. Tell the agent what it must preserve and what you want back.

**Try the demo with your agent**

> Run `npx rewa-agents demo` in a fresh folder. Show the input that changes, the expected and actual values, and the path to the passing receipt.

**Repair the date-fns port from the recording**

> In this REWA checkout, copy review/date/bad into a fresh port folder. Run the date suite against the copy. Fix only the Go formatter. Replay the new receipt and show me the diff.

[Copy a prompt for your project](https://rewriteanything.tech/docs/getting-started/#prompts) · [Recording notes](examples/review-history.md#date-fns-repair)

**Move a hot path to Rust**

> Use REWA to port our HTML escaping function to Rust. Check repeated inputs and emoji. Save a regression test for any difference.

**Upgrade Node.js**

> Run the original on Node 22 and 24. Compare my patch on Node 24. Show me which changes come from the runtime.

**Review an agent’s repair**

> Keep the working version of the Go port. Try the new implementation against the same inputs and tell me if it changes any answers.

[Explore agent integrations](https://rewriteanything.tech/docs/catalog/) · [Try a guided example](https://rewriteanything.tech/docs/getting-started/)

## Review your own Go port

For a Go package implementing the bundled escape contract, place the source in `port/` and run

```bash
npx rewa-agents review --suite escape --candidate ./port
```

For a ready-to-run example, try `npx rewa-agents demo` with Go installed. It checks a broken port, runs the generated test and replays the repair.

## How REWA works

1. **Record the original.** Capture the answers and errors your callers depend on.
2. **Try the rewrite.** Let your agent build the candidate in a separate directory.
3. **Replay the calls.** Check each case alone and in sequence. Reduce a difference to a repeatable example.
4. **Verify the repair.** Rerun the recorded check on the files you plan to merge.

## What is supported

| Task | Start here |
| --- | --- |
| Review Go, Rust, Cargo and Python implementations | [Language guides](https://rewriteanything.tech/docs/language-pairs/) |
| Compare a Node.js upgrade with a code change | [Runtime upgrades](docs/upgrade.md) |
| Record and replay an existing interface | [CLI reference](https://rewriteanything.tech/docs/parity-engine/) |
| Compare original, reconstructed and translated behavior | [REA handoff](docs/upgrade.md#separate-a-reconstruction-error-from-a-translation-error) |

## Evidence

The adaptive schedule reached the same decisions as the full schedule on **31 Go candidates** with **11,312 fewer calls**. Both accepted all six correct controls. [Methods and full results](https://rewriteanything.tech/docs/benchmark/)

<details>
<summary>Explore four cases</summary>

### Rust: catch a cache hit

<a href="bench/upstream-compare/README.md"><img src="review/brand.svg" alt="Two calls expose an HTML escaping bug" width="720"></a>

Compare the recorded gate with the two-call witness. [Read the case study](examples/review-history.md#rust-cache)

### date-fns: check the date range

<a href="https://github.com/ducvuathuduc/twinport/blob/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/evidence/pairs/ts-go/isValid/legacy-port-caught/README.md"><img src="https://raw.githubusercontent.com/ducvuathuduc/twinport/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/assets/readme/caught.png" alt="Left, go test output for a Go port of isValid: 5 of 5 of its own tests pass. Right, the gate on the same port: 118 cases replayed, 10 divergences, each a large float where the original returns false and the port returns true." width="540" /></a>

The port passed its own tests. Replaying the original inputs found a range check it needed. [Read the case study](examples/review-history.md#range)

### Calendar dates: go back to year one

<a href="https://github.com/ducvuathuduc/twinport/blob/5f15ae9222a44d8387e40a01f5101986a94c4d77/examples/date-fns-isvalid/README.md"><img src="https://raw.githubusercontent.com/ducvuathuduc/twinport/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/assets/readme/isvalid-parity.png" alt="Left, the agent reports that StepFun step-5 wrote the Go port in one LLM call and found 0 divergences in 126 cases; the port checks that a timestamp is within 8640000000000000. Right, the gate output: verdict parity, 126 case runs replayed with zero divergences." width="540" /></a>

A caller supplied a valid date outside the first trace. [Read the case study](examples/review-history.md#year)

### Callers: follow the changed result

<a href="https://github.com/ducvuathuduc/twinport/blob/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/assets/readme/relate-path.svg"><img src="https://raw.githubusercontent.com/ducvuathuduc/twinport/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/assets/readme/relate-path.svg" alt="A terminal reading the Relate store read-only in a new process. For caller format, callee isValid at format/index.ts line 370, the corrected port is at parity with 0 of 118 divergences, and the legacy port failed with 10 of 118, including 1e21 where the source returns false and the target true." width="540" /></a>

Trace a date-formatting call back to the value that changed. [Read the case study](examples/review-history.md#caller)

</details>

## Documentation

[Docs](https://rewriteanything.tech/) · [CLI examples](https://rewriteanything.tech/docs/parity-engine/) · [Developer guides](docs/README.md) · [Agent context](https://rewriteanything.tech/llms-full.txt)

<details>
<summary>What a passing review covers</summary>

## Limitations

Each receipt describes the inputs, call order, code and runtime that were checked. Add your own caller sequences before a release. Run trusted code only. [Execution guide](https://rewriteanything.tech/docs/safety/)

</details>

## Contributing

Bring a real example, the expected answer and a small port that changes it. [Contributing guide](CONTRIBUTING.md)

## License

[MIT](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)
