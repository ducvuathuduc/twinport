# Example: date-fns `isValid` from TypeScript to Go

> [!NOTE]
> Paths in this historical example refer to the source repository. The npm package includes only this guide.

A behavior Contract, three stored Go ports, two traces recorded from the source, the check results for each port and the Relate evidence store built from them. Everything here runs offline with no model call. Run every command from the repository root, after `npm ci` and `npm run build`, with Go 1.23 or later on `PATH` and date-fns cloned into `vendor/date-fns` at `a9739fb3e5384a810e90d7376446f6d84ecc5029` (`npm run rewa:demo` does the clone).

## The Contract

`rewa.contract.json` (`date-fns.isValid.ts-go`, version 1, Policy `ts-go` v2) holds three required Obligations:

| Obligation | Covers | Oracle |
|---|---|---|
| `ISVALID-RANGE-001` | `isValid` on the original trace: 4 fixture inputs and 114 generated inputs | `range.trace` |
| `ISVALID-YEAR1-001` | `isValid` on the expanded trace: the same 4 fixture inputs plus `0001-01-01T00:00:00Z`, and 22 generated inputs | `year-0001.trace` |
| `FORMAT-THROW-001` | the public caller `format`, which throws `RangeError("Invalid time value")` when `isValid` is false ([`format/index.ts:368-371`](https://github.com/date-fns/date-fns/blob/a9739fb3e5384a810e90d7376446f6d84ecc5029/pkgs/core/src/format/index.ts#L368-L371)) | none yet: the wire cannot encode an Invalid Date, so this Obligation stays `incomplete` |

The two traces overlap: both hold the 4 fixture inputs. They are separate Obligations so that a pass on one never stands for the other.

## Files and where they came from

| File | Provenance | SHA-256 |
|---|---|---|
| `range.trace` | Byte copy of `docs/evidence/pairs/ts-go/isValid/legacy-port-caught/pkgs_core_src_isValid_index.ts_isValid-1f7d665306b2.trace`, recorded from the pinned source on 2026-12-09. Entry digest `cbaa5cab…` | `bd01e4f2…` |
| `year-0001.fixture.jsonl` | The 4 lines of `docs/evidence/pairs/ts-go/isValid/real-inputs.fixture.jsonl` plus `{"t":"datetime","v":{"ms":"-62135596800000"}}` | `91df5885…` |
| `year-0001.trace` | Recorded on 2026-12-11 with `node dist/toolkit-cli.js record --pair "typescript->go" --unit pkgs/core/src/isValid/index.ts#isValid --repo vendor/date-fns --budget 0 --fixture examples/date-fns-isvalid/year-0001.fixture.jsonl --approve`. Entry digest `796b3541…`, the same as the research run of 2026-12-10 | `2598a0ae…` |
| `ports/legacy/` | Byte copy of `docs/evidence/pairs/ts-go/isValid/legacy-port-caught/port/`: the StepFun step-5 port that passed its own 5 Go tests | `isValid.go` `59716955…` |
| `ports/corrected/` | Byte copy of `docs/evidence/demo-video/cli-20261209-103206-0723bd/output/port/`: the corrected port from the Twinport demo video | `isvalid.go` `b5678600…` |
| `ports/fixed-year1/` | **Hand edit**, not an agent fix: the corrected port with its three-line `if d.IsZero() { return false }` guard removed. Public Dev evidence; it repairs a failure already disclosed | `isvalid.go` `cc3ea6f9…` |
| `evidence/<port>/` | `check.json`, `receipt.json`, `groups.json` and the two parity reports of `rewa check` on each port, made by `npm run rewa:example` | see each receipt |
| `rewa.rl`, `rewa.flat.json` | The Relate store and the Flat_Index with the same facts, built by `rewa graph build` from the Contract, `ports.json`, the evidence folders and `seeded-controls.json` | rebuilt files differ in bytes; compare query rows |

## Expected results

| Port | `ISVALID-RANGE-001` (`range.trace`) | `ISVALID-YEAR1-001` (`year-0001.trace`) | `FORMAT-THROW-001` | `rewa check` exit |
|---|---|---|---|---|
| legacy | failed, 10/118 cases (for example `1e21`: TypeScript `false`, Go `true`) | failed, 3/27 | incomplete (missing-oracle) | 1 |
| corrected | passed, 118/118 | failed, 1/27 (`0001-01-01T00:00:00Z`: TypeScript `true`, Go `false`) | incomplete (missing-oracle) | 1 |
| fixed-year1 | passed, 118/118 | passed, 27/27 | incomplete (missing-oracle) | 3 |

`rewa check … --only ISVALID-RANGE-001,ISVALID-YEAR1-001` on `fixed-year1` exits 0: a pass scoped to the unit. `rewa verify` of that receipt against the whole Contract exits 3 and names `FORMAT-THROW-001`. After a one-byte edit of the Candidate it exits 4 (`candidateSha256`).

## Seeded controls in the store

`seeded-controls.json` adds two CALLS edges that are not in the pinned source. Both carry `seeded: true` in the store, and `graph next` labels answers that use them.

- `formatISO → isValid` with an old commit and `current: false`: a stale edge. It never answers a current query. `graph next --caller formatISO` returns nothing; add `--history` to see it.
- `intlFormat → isValid` with `kind: inferred`: answers through it are labelled unverified.

The other 8 CALLS edges come from the TypeScript compiler API over `vendor/date-fns/pkgs/core/src` (`rewa-calls-ts/1`), each with file and line, for example `format/index.ts:370`. Callers such as `lightFormat` have no Obligation of their own; `graph next --caller lightFormat` says so.
