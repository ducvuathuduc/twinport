# Integrated Windows beta

The product snapshot is `45d795b` on `codex/rewa-unified`, starting at `c5cb036`. The final report is separate from the package. The previous local tarball was left intact. The new package is under `dist-release/unified-20261221/` alongside SHA256SUMS.

## Integration checks

The full Vitest runs used `npm run build` then `npm test -- --maxWorkers=5 --minWorkers=1 --reporter=dot`, reduced to four workers for G. The Windows environment included Node 22.23.5, Go 1.27.4, the local Rust toolchain, Node 24.24.0 for the upgrade test and the opt-in native C# handoff fixture.

| Stage | Exit | Observation |
| --- | --- | --- |
| B | 1 then 0 focused | 1,864/1,865. Codex plugin expected the old tool list. Updated the exact list and verified 11/11 focused checks. |
| D | 1 then 0 focused | 1,889/1,890. The stdio schema assertion omitted schedule. Updated it and passed 4/4 focused checks. |
| C | 0 | 1,932/1,932 |
| A | 0 | 1,936/1,936 |
| F | 0 | 1,941/1,941 |
| E | 1 then 0 focused | 1,940/1,941. A Cargo child reached the 30-second limit. The unchanged dependency checks passed 19/19 in isolation. |
| G | 1 then 0 full | 1,944/1,945 initially. Restored the standalone Go walkthrough in README and passed 20/20 documentation checks. Final run on 45d795b passed 1,945/1,945 in 187 files in 520.14 seconds. |

## Product checks

- `npm pack --ignore-scripts`, `npx -y ./rewa-mcp-0.2.0-beta.1.tgz setup`, `doctor` and `demo` exited 0 from a standalone package folder. A Windows terminal with a temporary profile selected Codex, reviewed the two paths and confirmed. The generated command answered tools/list with 13 tools. Uninstall kept the existing server. The last repack changed only README among 430 files.
- `node try.mjs` exited 0. The repeated input exposed the planted bug. The corrected Go port matched nine table cases and 3,934 ordered calls.
- `node --test bench/nexus/offline.test.mjs` exited 0 with 4/4 offline runner checks. There is no new model comparison.
- `npm run build:scripts`, `npm run catalog-check`, `npm run readme-check`, `npm run bench-leak-check` and `npm run secret-scan` exited 0. The history scan used the existing allowlist. README checks passed after restoring the section order and the standalone command.
- `bench/upstream-compare/verify-hh.ps1` exited 0, including the imported challenge and retained candidate. The upstream Rust selftest initially lacked native tools. With temporary MSYS2 dependencies, both requested controls passed. The Rust gate exited 1 for format and Clippy, then 0 after formatting and a const initializer. REWA returned 1 and verified the two-call failure on the identical final file. The emitted native test exited 101 on the planted bug and 0 on the control. See [results](bench/upstream-compare/results.json).

## Changes and limits

Integration covers the npm entry, CLI dispatch and upgrade and handoff commands, Guard scoring and storage, Stop hook scheduling, packaging, CI, both READMEs, benchmark documentation, upstream fixtures, notices and regression tests. Use `git diff --name-only c5cb036 45d795b` for the exact inventory and the other lane reports for feature-level details.

An independent examiner reviewed a snapshot without tests. The fixes cover a stub hidden in a production file named oracle.go, Go module settings inherited from an unrelated store parent and missing package documentation. The examiner confirmed the fixes in a second static review. Native checks ran separately.

The Windows Go Anything executable failed to start the source process. A passing upstream unit gate was demonstrated only with Rust Anything. The CLI invokes optional engines, and ordered recording import currently targets unary string calls in the escape workflow. Passing finite checks does not guarantee equivalence for an entire repository. Host application behavior and hook enforcement beyond the tested protocols remain unverified. The CI matrix includes Linux and macOS but was not executed remotely. No release was pushed or published.
