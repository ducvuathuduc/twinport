# Historical REWA examples

These results belong to the [earlier release](https://github.com/ducvuathuduc/twinport/tree/5f15ae9222a44d8387e40a01f5101986a94c4d77). Follow the [current review guide](../review/README.md) for beta commands.

## Range

A Go port accepted timestamps outside the JavaScript date range. The original [range replay](https://github.com/ducvuathuduc/twinport/blob/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/evidence/pairs/ts-go/isValid/legacy-port-caught/README.md) includes the failing input.

## Year

The next version treated the Go zero date as invalid. [The historical example](https://github.com/ducvuathuduc/twinport/blob/5f15ae9222a44d8387e40a01f5101986a94c4d77/examples/date-fns-isvalid/README.md) records the year-one regression.

## Caller

The [old contract](https://github.com/ducvuathuduc/twinport/blob/5f15ae9222a44d8387e40a01f5101986a94c4d77/examples/date-fns-isvalid/rewa.contract.json) leaves the formatter open. The [beta contract](../review/date/contract.json) tests a concrete UTC format against a Go implementation.

## Benchmark

The [paired study](https://github.com/ducvuathuduc/twinport/blob/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/evidence/bench/benchmark-table.md) measured the earlier engine on held-out functions. It does not evaluate the new review command.

## Rust cache

The escape implementation remembered the last input. A cache hit returned the original string without escaping it. The recorded gate passed all 224 examples. Two consecutive calls exposed the change and a standalone Rust test reproduced it. [See the candidate, commands and gate output](../bench/upstream-compare/README.md).
