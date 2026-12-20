# Lane A

Added a REWA CLI adapter for optional native engines, a bounded unary recording importer, upstream invocation receipts and links to native REWA review receipts. App replay is available through the adapter with `--rewa-app`. The importer currently drives only the bundled escape contract and its Go candidate runner. No engine source is vendored. See the provenance in `THIRD_PARTY_NOTICES.md`.

| Check | Exit | Observation |
| --- | ---: | --- |
| Clone Rust Anything and Go Anything into the separate upstream folder | 0 each | Rust head 380b32f1e4d4a1fc4a6841c4fd729961d6b2a80e and Go head a18b1336993c460d9f8ea50329c1be2f2c03f217 |
| Focused Vitest before implementation | 1 | Engine module missing |
| npm run build | 0 | TypeScript compiled |
| vitest run tests/rewa/upstream.test.ts --maxWorkers 1 --minWorkers 1 | 0 | 4 tests passed |
| rewa record --engine rust-anything --rewa-app | 0 | 2 Rust app cases recorded |
| rewa diff --engine rust-anything --rewa-app with imported calls | 1 | Upstream replay matched 2/2. REWA table matched 11/11 and ordered calls matched 4,441/4,528. |
| rewa review --verify | 1 | Independently reproduced the failed decision |
| go test -count=1 -run ^TestREWASequence$ . | 1 on HH, 0 on good | Native test caught the wrong second result |
| rewa selftest --engine rust-anything --lang ts --only hard-coded-table --only good-port --json | 1 | Both invoked, both blocked by GNU N-API build tools |
| rewa record --engine go-anything on a Wasm module | 2 | Released Windows engine failed to spawn Node |
| rewa gate --engine go-anything --json --held-out-seed 41 | 1 | Go unit gate reported gofmt, missing coverage and missing behavior recording |

The actual HH control is app replay. The passing unit-gate comparison remains unverified. Go Anything Windows recording requires a compatible host or an upstream fix. Rust selftest needs a working N-API toolchain on the current host. The engine receipt preserves process outcomes without turning them into REWA parity. Repair Guard store integration and generalized app or function recording adapters remain open.

Changed files are `src/rewa-cli.ts`, `src/rewa/upstream/engine.ts`, `tests/rewa/upstream.test.ts`, `bench/upstream-compare/*`, `docs/parity-with-upstream.md`, `THIRD_PARTY_NOTICES.md` and this report. Full-suite checks belong to integration.
