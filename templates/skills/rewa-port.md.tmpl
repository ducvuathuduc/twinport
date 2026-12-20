---
name: rewa-port
description: Rewrite, port, or upgrade a project and use REWA to check the candidate against source behavior.
---

# Rewrite with REWA

Take the user's starting point, requested change, and target language or version. Handle REWA commands and evidence yourself. If the user's intent leaves a material behavior decision open, ask about that behavior in plain language.

1. Run the original behavior where possible and record representative cases before touching the candidate. Keep the oracle, contract, and owner-controlled tests separate from the files you change.
2. Create the candidate separately and review its behavior. For a supported bundled suite, use `rewa review` with the matching suite, target, and candidate. For a project contract, use `rewa check`. Fix confirmed mismatches and keep their regression tests.
3. For a bundled suite, pass each repair to `rewa guard accept <candidate> --suite <suite> --target <target> --store <directory outside the candidate>`. Reuse the same store within one rewrite. Keep the reported best path when a repair is rejected. Report any remaining failures even if Guard accepts the best available candidate.
4. For the chosen bundled candidate, run `rewa review --verify <best.receipt> --candidate <best.path> --shrink-runs 0 --schedule full` with the same suite, target, and workspace member if used. Verify the held-out receipt with the same challenge file when provided. For a project contract, use `rewa verify` with the original contract and the exact candidate. A partial or failed check leaves the corresponding behavior unverified.
5. Tell the user which files to use, what behavior you checked, and what remains open. Link the receipt and any failing test. Keep routine setup paths and command flags out of the summary unless the user asks.
