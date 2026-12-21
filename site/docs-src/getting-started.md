---
title: Getting Started
summary: Go from a working port to a test that catches the first behavior change. You can follow along with your agent or run the example yourself.
---

# Getting Started

[Connect your agent](../install/) and open a project you trust. Install Go to run the bundled demo.

## Prompts

Pick a task and copy the prompt into your agent. Ask it to show the exact command, the changed files and the result.

### Try REWA without a checkout

```text
Run npx rewa-agents demo in a clean folder. Show the failing input, the expected and actual results, and the verified receipt. Leave my project untouched.
```

### Reproduce the date-fns repair

In the REWA repository, start with the supplied Go fixture. The recording used Claude Code with the same fixture alongside a pinned date-fns checkout.

```text
Copy review/date/bad to a new directory named port. Stop if port already exists. Run npx rewa-agents review --suite date --candidate port. Compare the exact RangeError message. Edit only port/format.go, rerun the review and execute the verification command it prints. Show the patch and both counts.
```

Claude Code changed `Invalid date` to `Invalid time value`. The repaired Go port matched all 153 table rows and 36,739 ordered calls. The GIF shows selected tool events from a live terminal recording with pauses shortened.

### Port your own function

```text
Find the public callers of [function] in [file]. Check which REWA workflow fits [target language]. Record the original behavior first. Write the port in a separate folder. Compare empty inputs, Unicode and repeated calls. Keep the smallest failing test and show me what you verified.
```

### Keep an earlier repair

```text
Use the REWA escape suite on the Go package in port/. Save the baseline with guard accept in a new store outside port/. Check every repair with the same store and inputs. If it regresses, keep the earlier copy. Report the retained path and independently verify the passing receipt.
```

### Upgrade a runtime

```text
Use REWA upgrade with the two Node executables I provide. Run the original on both versions first. Compare the replacement on the new version. Separate runtime changes from code changes and let me review every proposed exception.
```

## Review a migration

Give your agent a small, concrete task. Tell it what to keep the same.

> Use REWA to port Lodash escape to Go. Pass the same HTML twice. If a result changes, save a test and fix the port.

Prefer to try it yourself? Run the built-in example.

```bash
npx rewa-agents demo
```

The demo checks a Go implementation, runs a native regression test and replays a corrected version. Look for the line `Corrected port PASSED and independently replayed`.

## Catch a cache bug

Try a different example with Rust installed. This port works the first time you call it.

```bash
npx rewa-agents review --suite escape --target rust --example bad
```

The table matches all nine cases. On the second call, the cache returns the original HTML. REWA exits with code 1 and prints a short sequence.

```text
Calls      ["<b>A&B</b>", "<b>A&B</b>"]
Expected   &lt;b&gt;A&amp;B&lt;/b&gt;
Actual     <b>A&B</b>
```

## Verify the repair

Run the corrected implementation against the same contract.

```bash
npx rewa-agents review --suite escape --target rust --example good
```

Use the replay command printed at the end. REWA checks the files and reruns the recorded inputs. Share the receipt with your reviewer.

## Questions

### Can I bring my own code?

Yes. For a matching interface, pass your implementation as a candidate. For a different interface, [record the original](../parity-engine/#record-and-replay) or supply a contract.

### What should I commit?

Commit the repaired source and the regression test that reproduces the bug. Keep private inputs and generated receipts out of public commits.

### Which runtime do I need?

Use the compiler or interpreter for your target. Check what is available on your machine.

```bash
npx rewa-agents doctor
```
