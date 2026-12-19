# Reconstructed C# to Go

A service includes the first 1,000 units. Each additional block of 250 or part thereof costs 35 cents. Negative inputs return −1. At 1,001 units a port that truncates division charges zero.

Run `node try.mjs --charge 1751 --bench` from a built checkout or portable folder on Windows x64 with Node 22+, Go and the .NET Framework C# compiler. The fixture writes source, binaries, inputs and a JSON report under a fresh runs directory. Use synthetic values.

[Reference.cs](Reference.cs) is a separate, hand-written implementation of this example contract. [Recovered.cs](Recovered.cs) is a synthetic reconstruction. Neither came from REA. The runner generates Go from the reconstruction, compares both with the reference and tests two deliberately wrong variants. Timing follows successful checks only. It excludes launch, compilation and text I/O. Each runtime uses one worker for the loop, the same inputs, warm-up and rounds, with rotating order and checksums.

## Preview another rule

From the full checkout, run `node dist/rewa-cli.js handoff --source examples/recovered/Recovered.cs`. Adjust decimal constants in a copy. Keep the exact method and spacing shown, a matching threshold and offset, and a rounding addend one below the divisor. Values are limited to nine decimal digits without leading zeroes. Only signed integer inputs from −1 through 2,000,000,000 are in scope.

An optional `--evidence FILE` accepts one small JSON record with `evidence_id` and an object `normalized_result`, directly or under `structuredContent`. The MCP tool takes `source` and optional `evidence` as text. The ID and digest are provenance hints. No code is extracted or executed from the record. This is a partial reader for the [REA contract](https://github.com/morluto/rea/blob/fa28edb8bcaa88c8e4a1b0fb5a80460076f01362/docs/reference/mcp-contracts.md).

The preview always returns unverified. Only the bundled example has a reference runner. For other rules, collect authorized original observations, inspect the proposed probes and verify both stages separately. No general C# parser, arbitrary binary import, C++, Java or Rust support is implied.
