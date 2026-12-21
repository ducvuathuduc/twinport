---
title: Language pairs
summary: Pick the language you want to ship. Start with a bundled example or record the behavior of a function in your own project.
---

# Language pairs

## Go

Review HTML escaping or date handling against a pinned JavaScript implementation. For your own TypeScript or Python functions, the recording workflow compares the original with Go.

Ask your agent to check the same value in a fresh process and after earlier calls. Keep the generated Go test with the package.

If `port/escape.go` defines `func Escape(value string) string` in package `port`, run

```bash
npx rewa-agents review --suite escape --candidate ./port
```

## Rust and Cargo

Start with a standalone Rust file or a locked Cargo library. Select the package you want to check in a workspace. REWA reports compiler locations and errors to the agent.

```bash
npx rewa-agents review --suite integer --target cargo --example good
```

This example computes `a*b + a` for signed integers. The fixture includes values beyond the 32-bit boundary.

### Floating point

Use the float suite to check the sign of zero, infinities, NaN and the boundary between normal and subnormal values.

```bash
npx rewa-agents review --suite float --target rust --example good
```

### Unicode

Check a port with emoji and accented text such as `Hải Phòng`. A JavaScript string index counts UTF-16 code units. A Rust string offset uses UTF-8 bytes.

## Python

Use the escape suite with a standalone `port.py`. For arithmetic, the integer suite compares exact results on signed input pairs.

```bash
npx rewa-agents review --suite escape --target python --example good
```

## TypeScript

Record JavaScript or Python functions before moving them to TypeScript. Replay the trace after each edit. Use the same input set to compare candidate implementations.

List the language pairs registered for the recording workflow.

```bash
npx rewa-agents pairs
```

## Runtime upgrades

Keep the code fixed first. Run the original with the old and new Node executables, then run the candidate on the new one. [See the upgrade workflow](../parity-engine/#upgrade).
