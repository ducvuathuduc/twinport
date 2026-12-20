# Lane F · Runtime upgrades and REA handoff

## Implementation

- `src/rewa/upgrade.ts` runs the original module on old and new Node executables and the candidate module on new Node. It returns the A→B runtime differences, the B→C code differences and the A→C differences, plus observations and scope digests.
- An approval records the reviewer, date, rule version, comparison pair, runtime versions, artifact digests, input digest and exact before/after predicate for one row. A subprocess failure or incomplete output yields `unverified`.
- `src/rewa/handoff.ts` reads an Evidence record directly or from the MCP result's structured content or first text block. It checks that the two carriers agree when both are present and fingerprints the record independently of its carrier. Existing two-field Evidence projections still work.
- Handoff compares original with reconstruction, reconstruction with target and original with target over the caller's observations. Missing original observations or required probes yield `unverified`. The input Evidence supplies provenance only.
- Test files changed: `tests/rewa/upgrade.test.ts`, `tests/rewa/handoff.test.ts`, `tests/rewa/handoff-native.test.ts`.

## Executed checks

| Command | Exit | Observation |
| --- | ---: | --- |
| `git ls-remote https://github.com/morluto/rea HEAD` | 0 | Contract checked at `0724df811821ee69685ddba7c1fcc3794e60cc60`. |
| `node node_modules/vitest/vitest.mjs run tests/rewa/upgrade.test.ts tests/rewa/handoff.test.ts` before implementation | 1 | Missing upgrade module, rejected text-only carrier and missing comparison decision. |
| `npx --yes rea-agents@7.2.0 analyze-javascript-application <temp-app> --detail complete --json` | 0 | Emitted a complete Evidence record for a two-file synthetic app. |
| `node node_modules/vitest/vitest.mjs run tests/rewa/handoff.test.ts tests/rewa/handoff-native.test.ts tests/rewa/upgrade.test.ts` | 0 | **7/7** passed with both complementary end-to-end checks enabled and the REA record attached. |
| `npm run build` | 0 | TypeScript build passed. The first run exited 1 because the subprocess error type lacked a declared code. Corrected and reran. |
| `node dist/rewa-cli.js handoff --source examples/recovered/Recovered.cs --evidence <temp-evidence.json>` | 0 | Parsed the REA record and returned `unverified` because no runtime observations were supplied to the preview. |
| `git diff --cached --check` | 0 | Clean after trimming a trailing blank line in the native fixture. |

### Reproduce from a built checkout

1. Set `REWA_TEST_OLD_NODE` and `REWA_TEST_NEW_NODE` to absolute Node executable paths. The fixture used existing binaries at 22.23.5 and 24.24.0 on Windows.
2. On Windows x64, set `REWA_TEST_NATIVE_HANDOFF=1` and add Go to PATH. The native fixture used Go 1.27.4 and the Windows .NET Framework compiler.
3. Optionally generate real Evidence. In a temporary folder, create `index.js` containing `export const name = "charge-fixture";` and `package.json` containing `{"name":"charge-fixture","type":"module","main":"index.js"}`. Analyze that folder with the pinned REA command above and capture stdout to a UTF-8 file. Set `REWA_TEST_EVIDENCE` to that file. The Evidence describes the synthetic app and is separate from the C# fixture.
4. Run the three Vitest files listed above. The two integration tests are skipped unless their respective settings are present.

## Measurements

- For two inputs in the Node fixture, the old artifact returned `[1.0001, 2]` on Node 22 and `[1, 2]` on Node 24. The candidate returned `[2, 3]` on Node 24. REWA recorded one runtime difference, two code differences and two end-to-end differences. It accepted an exact approval for the runtime-only variant and rejected reuse after changing the inputs or candidate.
- The native fixture executed seven probes for each comparison. The unchanged reconstruction and Go port matched all seven. The deliberately wrong reconstruction produced four original↔reconstruction differences and zero reconstruction↔target differences. The deliberately wrong target produced zero original↔reconstruction differences and two reconstruction↔target differences.
- The REA record attached during the checks was `ev_64b8d604b2fc6e1b4e66117b301991be59856e20bfdd98e5b38192018b1e762c`. The CLI handoff retained the Evidence ID. There were no upstream source files copied.

## Scope and risks

- The upgrade runner executes trusted, self-contained Node modules with a JSON stdin/stdout protocol. The working directory, reduced environment and time limit provide repeatability controls. A caller must isolate untrusted code separately. There is no Go upgrade adapter. JSON values should use explicit tags for non-JSON distinctions such as NaN or signed zero.
- Handoff still supports the declared Charge template only. Comparison results are claims about the supplied probe rows. REA snapshots, evidence bundles, provider-specific analysis fields and general reconstruction are outside this lane.
- Live Evidence came from the pinned REA CLI, which shares the MCP Evidence contract. The MCP reply carriers were tested with fixtures. A live MCP server transport was outside this check.
- The existing handoff CLI remains a preview. Upgrade execution and comparison of supplied handoff observations are available through the lane's TypeScript functions.

## References

- [REA MCP runtime contracts at the checked commit](https://github.com/morluto/rea/blob/0724df811821ee69685ddba7c1fcc3794e60cc60/docs/reference/mcp-contracts.md#tool-results)
- [REA CLI Evidence workflows](https://github.com/morluto/rea/blob/0724df811821ee69685ddba7c1fcc3794e60cc60/docs/getting-started/cli.md)
- [Node.js 24 release and Float16Array](https://nodejs.org/en/blog/release/v24.0.0)
- [Node.js synchronous child process options](https://nodejs.org/download/release/latest-v24.x/docs/api/child_process.html#child_processspawnsynccommand-args-options)
