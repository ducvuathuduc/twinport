# Rust port replay

Run `npm run build` and `npm run benchmark:agents` from the source checkout after installing the locked dependencies. You need Node 22+, rustc with a linker, and no model account. The script verifies the recorded input and submission hashes, compiles ten frozen ports, and compares each output twice in fresh processes with the installed JavaScript implementation. A different output, a build error or a missing case makes the command fail.

> [!WARNING]
> The submissions run native code with your OS permissions. Inspect any changes before running. The scorer is for these reviewed files only.

## What the agents saw

Two Codex subagents received the same source functions, string interface and examples in separate contexts. They could read the upstream JS and check their work locally. One received the first three tasks in reverse order. We then added language negotiation. The last task was a separate first-draft exercise with only compilation and the three examples allowed. Each input set was fixed before assigning its group, and no scorer feedback was provided before freezing the outputs. The two writers shared a filesystem. They were instructed to avoid the scorer and other submissions. The separation was procedural, not enforced by different OS identities.

| Upstream and version | Function and boundary | Examples | Additional inputs per port |
| --- | --- | ---: | ---: |
| [toidentifier 1.0.1](https://github.com/component/toidentifier/blob/a885785de8dc9eb3f5dba0c38de034ffdb68223f/index.js) | Identifier casing, filtering and word boundaries | 2 | 24 |
| [encodeurl 2.0.3](https://github.com/pillarjs/encodeurl/blob/a6138232877445bf179b02ee4549baccf9f7e020/index.js) | Percent encoding of Unicode scalar strings | 2 | 24 |
| [range-parser 1.3.0](https://github.com/jshttp/range-parser/blob/855f5b1fa37340263fe009137d74346088f81c85/index.js) | Size 100, combine enabled, exact type, order and ranges or numeric error | 2 | 24 |
| [negotiator 1.1.0](https://github.com/jshttp/negotiator/blob/14b0a7b88e7e7bb1cae38681195951bff29ca2fd/lib/language.js) | Six choices, ordered language preferences using nested [content-type 2.1.0](https://registry.npmjs.org/content-type/2.1.0) | 2 | 32 |
| [ipaddr.js 1.9.1](https://github.com/whitequark/ipaddr.js/blob/760416b27a4b348e7a39fdacfccd6cb047026c98/lib/ipaddr.js) | IPv6 text parsing and formatting only | 3 | 32 |

The last two functions map exceptions to `!error`. The score does not compare exception messages. See the [initial plan](agent-plan.json), [negotiation inputs](negotiator-plan.json), [formatting inputs](format-plan.json), [submission hashes](submissions.json), [scorer](run.mjs) and [license notices](NOTICE). All inputs are now public regression data.

## Result and limitations

On Windows x64 with Node 22.23.5 and Rust 1.100.1, both agents matched every recorded output across the five functions. The 22 example checks and 272 additional checks count the same inputs separately for each agent. Repeats measure stability and add no new cases. No translation error was observed in this sample.

These packages were already transitive dependencies. We found no previous use of these functions as REWA evaluation tasks in inspected history or project artifacts. The experiment covers five public functions, not full upstream repositories. The agents could be familiar with the libraries. They received no randomized treatment, and we did not measure token cost or time to repair. No conclusion about REWA improving model accuracy follows from this replay.
