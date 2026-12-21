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

## Date-fns repair

The homepage GIF is a time-compressed screen recording of a terminal displaying Claude Code tool events from its streaming CLI. We used the [date-fns checkout](https://github.com/date-fns/date-fns/tree/a9739fb3e5384a810e90d7376446f6d84ecc5029) with the [Go fixture](../review/date/bad/) copied to port/. The CLI reported minimax-m4[1m]. The view filters events to show the prompt excerpt, source reads, commands, changed lines, comparison counts and final answer. The terminal captured the live run. Long waits were cut before GIF encoding.

Claude Code read the TypeScript formatter and the Go port. The Go code returned the right error class with the wrong message. The first REWA review matched 150/153 table cases and 35,469/36,739 ordered calls. After the edit, all 153 table cases and 36,739 ordered calls matched. The independently replayed receipt confirmed the repair. This checks the UTC yyyy-MM-dd caller and a seeded Go port, not a migration of the whole date-fns repository.
