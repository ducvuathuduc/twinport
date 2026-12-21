---
title: Benchmarks
summary: A port matched every recorded example. Two calls in the same process exposed a cache bug. Here is how to reproduce it.
---

# Benchmarks

## One input, twice

We planted a bug in a Rust port of HTML escaping. The function remembers the last input. When the caller repeats it, the function returns raw HTML.

Rust Anything 6.3.0 passed the file on **224 of 224** recorded inputs. Its held-out check also passed 16 fresh cases and 50 perturbations with seed 41.

REWA checked the identical Rust file against the bundled Lodash oracle. The nine table rows matched. A two-call sequence showed the change.

```text
Input       <b>A&B</b>
First       &lt;b&gt;A&amp;B&lt;/b&gt;
Second      <b>A&B</b>
```

The generated Rust regression reproduced the bug and passed on the corrected control. [Run the example](../getting-started/#catch-a-cache-bug).

## A shorter schedule

Across the same 31 Go candidates, adaptive review reached the same decisions as the full schedule. It ran **11,312 fewer calls**.

| Windows run | Scheduled calls | Planted bugs caught | Correct controls accepted |
| --- | ---: | ---: | ---: |
| Full | 122,512 | 23/25 | 6/6 |
| Adaptive | 111,200 | 23/25 | 6/6 |

Four candidates used the shorter schedule. The two runs used the same inputs and the same candidate files.

## Keep the working version

In a Go replay, the replacement changed 87 results on the challenge schedule. Repair Guard kept the earlier implementation. The retained copy stayed available by its content digest.

## How to read the results

These experiments measure detection on specific functions and planted bugs. The Rust tools used different reference implementations and schedules. Compare them on your own inputs by adding a reviewer challenge.

[Inspect the Rust gate and candidate](../../evidence/rust-hh.json) · [Read the run data](../../evidence/results.json)
