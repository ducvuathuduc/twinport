# Port es-toolkit's mean and sum to Go

[es-toolkit's public `mean`](https://github.com/toss/es-toolkit/blob/628fc0dae414cfe49792d02005988c470ba4b7a2/src/math/mean.ts) calls the public [`sum`](https://github.com/toss/es-toolkit/blob/628fc0dae414cfe49792d02005988c470ba4b7a2/src/math/sum.ts) in a separate file. The [upstream mean tests](https://github.com/toss/es-toolkit/blob/628fc0dae414cfe49792d02005988c470ba4b7a2/src/math/mean.spec.ts) include an empty array. A Go port can preserve every observed `sum` result while breaking what `mean` returns to callers. The deliberately changed port returns zero for an empty input, where the pinned source returns NaN.

Run from the REWA repository root with Git, Node 22+, and Go 1.23+ available. Set `GO_BIN` if Go is outside PATH. The example fetches one pinned MIT-licensed source revision into an ignored directory. After setup the two candidates and their verifier run locally without a model.

```sh
npm ci
npm run build
node examples/second/smoke.mjs
```

The script checks the complete two-function contract, confirms that the regression fails only the caller's obligation, and asks `rewa verify` to rerun both obligations for the correct candidate. It prints the directory containing the results and receipts.

| Candidate | Sum cases | Mean cases | Check exit |
| --- | ---: | ---: | ---: |
| Correct | 11/11 | 10/10 | 0 |
| Empty-mean regression | 11/11 | 9/10 | 1 |

`mean.trace` and `sum.trace` were recorded from the pinned TypeScript checkout with `rewa record`, Node 22.23.5, and Go 1.27.4 on Windows. The supplied fixture covers nine finite, dense numeric arrays, including an empty array, negative and fractional numbers, and order-sensitive floating-point cancellation. The recorder extracts additional inputs from inline examples and deduplicates cases, so the two traces differ in size. Counts cover only the cases in those traces. This example exercises one caller relationship in the math module.

To record new observations without changing the checked-in evidence, add an array to a copy of `numbers.fixture.jsonl` and point `--fixture` at that copy. The following command records the caller with the supplied fixture.

```sh
node dist/rewa-cli.js record --pair "typescript->go" --unit "src/math/mean.ts#mean" --repo examples/second/.cache/es-toolkit --fixture examples/second/numbers.fixture.jsonl --budget 0 --runs-dir examples/second/.cache --approve
```

See [the upstream license](https://github.com/toss/es-toolkit/blob/628fc0dae414cfe49792d02005988c470ba4b7a2/LICENSE) and the included notice for the Go example ports.
