---
title: Getting Started
summary: Go from a working port to a test that catches the first behavior change. You can follow along with your agent or run the example yourself.
---

# Getting Started

[Connect your agent](../install/) and open a project you trust. Install Go to run the bundled demo.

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
