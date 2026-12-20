# Offline replay

Changed bench/nexus/{PREREG.md,offline.mjs,offline.test.mjs}. No provider is required.
Run npm run build, then node bench/nexus/offline.mjs plan for 72 public prompts.
Both exited 0 on Windows. node --test bench/nexus/offline.test.mjs initially
exited 1 (missing runner), then 0 with 4/4 checks including actual Rust and Go
controls, negative cases, frozen selection and ledger protection.

Use node bench/nexus/offline.mjs replay snapshots.json fresh.jsonl in an
isolated environment. Only use trusted code. Each input key is a plan ID with
three objects containing code or error, requested, returned, tokens, cost and
elapsedMs since the cell started. The evaluator trusts supplied provenance.
It runs local code under your account and does not isolate filesystem access.

No three-arm dataset was collected. The 24-task plan contains typed wrappers
of JS functions, not six independent TypeScript projects. C uses a development
fallback. Replay cannot prove how a model received feedback. The measured
elapsed time field comes from snapshots, excluding offline rescoring.
