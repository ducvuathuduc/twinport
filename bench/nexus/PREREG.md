# Offline comparison protocol

Freeze the sources, examples, development cases and audit inputs at c5cb036.
In sources-a then sources-b order use all 12 JS to Rust tasks. Repeat
sources-a as JS to Go and sources-b with a typed TypeScript wrapper to Rust.
These are 24 tasks derived from 12 functions. The public audit set is held
out of feedback but cannot establish generalization to unseen repositories.

Seed 20261220. Shuffle all 72 task and arm pairs by SHA-256 of seed and ID.
One draft and two repair opportunities per pair, with the same supplied model,
base prompt and output limit (32 KiB per candidate). No early stopping.
A sees compiler errors and public examples, B sees REWA development feedback,
C sees B feedback and retains the best development candidate, breaking ties
in favor of the earlier attempt. This fallback is a provisional comparator.
Do not use the audit set to choose candidates. No network or paid requests.
Score reviewed local snapshots only. Run inside a disposable isolated environment.

Primary endpoint is the number passing all examples and audit inputs per 24,
with descriptive Wilson 95% intervals per arm and paired wins, ties and losses.
Missing, interrupted and invalid cells count as failures. Secondary outcomes
are pass-to-fail transitions, reduced development witness lengths and elapsed
time from first request to first verified candidate when timestamps exist.
Record usage as unknown when unavailable. Never pool simulated or replay
results with model runs. Do not infer independent trials across wrappers.
