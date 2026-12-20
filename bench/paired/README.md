# Step 5 paired migration pilot

Two repair workflows translated one JavaScript function from each of twelve repositories to Rust. The primary comparison tied. Neither arm established an accuracy advantage.

## Offline verification

Use Node 22+, rustc with a working linker and a built checkout. No new StepCode requests are made by these commands.

~~~sh
npm run build
npm run benchmark:paired
npm run benchmark:paired -- --audit
npm run benchmark:paired -- --audit --control
~~~

Only run reviewed benchmark inputs. The scorer executes the original JS and compiles submitted Rust in temporary directories. The source filter, restricted environment and time limits are not a system sandbox.

| Score out of 12 | Examples only (A) | REWA feedback (B) |
| --- | ---: | ---: |
| One repair, original scoring set | 8 | 8 |
| Second repair, raw output | 8 | 9 |
| Second repair, keep prior if development status deteriorates | 8 | 10 |
| One repair, additional audit set | 9 | 8 |
| Second repair, raw output on audit | 9 | 9 |
| Second repair with fallback on audit | 9 | 10 |

## Results by upstream

One task passes if it builds and matches all public examples and all scoring inputs. Build errors count as failures. The last column uses the independently added audit set after fallback. Links point to pinned upstream files. [Sources A](sources-a.json) and [sources B](sources-b.json) include the original file hashes, license notices and adapted JS entry points.

| Project | Entry | Inputs held out | One repair A / B | Second with fallback A / B | Audit A / B |
|---|---|---:|---|---|---|
| [moment/moment](https://github.com/moment/moment/blob/c2a703a4d84aa57ee2722ff8fb4a8016279fb3c4/src/lib/locale/locales.js) | `normalizeLocale` | 14 | pass / pass | pass / pass | pass / pass |
| [eslint/eslint](https://github.com/eslint/eslint/blob/096cd5280cfc64702fa606af6e5b35eaebdacae5/lib/shared/string-utils.js) | `upperCaseFirst` | 18 | pass / pass | pass / pass | pass / pass |
| [axios/axios](https://github.com/axios/axios/blob/d0b4227ce75fd93ff069aecda4b45361db4371cb/lib/helpers/buildURL.js) | `encode` | 12 | miss / pass | miss / pass | miss / pass |
| [markdown-it/markdown-it](https://github.com/markdown-it/markdown-it/blob/0fe7ccb4b7f30236fb05f623be6924961d296d3d/lib/common/utils.mjs) | `unescapeMd` | 15 | pass / pass | pass / pass | pass / pass |
| [trekhleb/javascript-algorithms](https://github.com/trekhleb/javascript-algorithms/blob/85293e3e2b88f4d2ce330d956b139cf628aa1e82/src/algorithms/string/palindrome/isPalindrome.js) | `isPalindrome` | 15 | pass / pass | pass / pass | pass / pass |
| [sindresorhus/escape-string-regexp](https://github.com/sindresorhus/escape-string-regexp/blob/a7f7dabaf336bda98d2166848af15d9168b10bcf/index.js) | `escapeStringRegexp` | 15 | pass / pass | pass / pass | pass / pass |
| [tailwindlabs/tailwindcss](https://github.com/tailwindlabs/tailwindcss/blob/f38be227df384504a170409c2131ca5ca8bfe025/src/util/negateValue.js) | `negateValue` | 21 | miss / miss | miss / miss | miss / miss |
| [jquery/jquery](https://github.com/jquery/jquery/blob/1bb74a971d615351d3b9af62ef8a0f0e4b1a6286/src/selector/escapeSelector.js) | `escapeSelector` | 17 | miss / build error | miss / build error | pass / build error |
| [markedjs/marked](https://github.com/markedjs/marked/blob/d65cf6353c93bde557665787270daa3a25514ce8/src/helpers.js) | `splitTableRow` | 17 | pass / miss | pass / pass | pass / pass |
| [ramda/ramda](https://github.com/ramda/ramda/blob/2e6dfaf00dff3255e3324b36841c0ea4411e3466/source/trim.js) | `trim` | 14 | pass / pass | pass / pass | pass / pass |
| [validatorjs/validator.js](https://github.com/validatorjs/validator.js/blob/9ff342479591ca5a43cb30000195bcf55c1bbed9/src/lib/isISBN.js) | `isISBN` | 16 | pass / pass | pass / pass | pass / pass |
| [webpack/webpack](https://github.com/webpack/webpack/blob/21fcdbb8f2bb3820d3309df8e399c6deced12b42/lib/Template.js) | `numberToIdentifier` | 19 | build error / miss | build error / pass | build error / pass |

## What changed

- Axios passed only with B after one repair. A encoded the final ò in Hải Phòng as a single byte. The reference uses UTF-8.
- Marked passed only with A after one repair. B dropped an emoji while reconstructing a table cell from UTF-16 units. Its second repair passed.
- Both first repairs missed the leading plus sign in Tailwind CSS. One webpack repair failed to compile and the other returned `a_` instead of `a0` for 2808. A second B repair fixed webpack.
- The jQuery feedback exposed a leading-digit escape bug. B then produced invalid Rust syntax. A compiled but mishandled the empty string. A correct diagnosis did not guarantee a correct patch.

## Design and limits

On Windows x64, StepCode CLI 0.1.9 reported `step-5` with low reasoning effort requested. Twelve shared drafts passed five tasks before repair. The first stage used 12 drafts plus 24 separate repair calls. A received compiler feedback and two examples. B received compiler feedback and a larger development input pool with REWA's sequence planner, Rust driver and reducer. StepCode did not autonomously call MCP. The harness ran the tools. The order of A and B alternated across tasks sorted by source length. Neither arm received held-out observations in the prompt. Each call ran with no agent tools, a separate temporary working directory, no session persistence and a local request hook limiting output to 10,000 tokens.

The original set contains 193 additional inputs. We added [240 audit inputs](audit-inputs.json) after freezing the candidate outputs. They are disjoint from the public and development inputs for the corresponding functions. The audit agent was instructed to avoid the results. The scorer used the same OS account. These tasks are now public development data. Eleven repositories had over 20,000 stars at selection. This was a curated sample of function ports, not twelve complete application migrations or a global popularity ranking.

The exploratory follow-up used 24 more calls, reversed the arm order and added development cases for B after inspecting the first results. Both arms retained the previous output when the new development result dropped from pass to mismatch, or from a better state to a build or execution failure. This retained the earlier Axios B repair. The second stage is not independent confirmation.

A flat replay on the same B inputs matched all 24 scheduled decisions and first differences. Every reported witness contained one input. In round one, the flat control used 277 completed calls versus 14,853 scheduled. In round two it used 482 versus 25,026. These counts exclude reduction work. The experiment found no extra detection from ordering for this set. The repair comparison combines input selection and feedback, so it cannot isolate the effect of REWA itself.

The [ledger](results.json) includes frozen outputs, hashes and CLI-reported usage. The first stage used 81,431 tokens including the shared drafts once. The exploratory stage used 60,702. Zero cost fields from the CLI do not establish a zero bill. Step 3.5 preflight and interrupted requests were excluded. The first-stage runner is recorded at `2246060` and the follow-up at `7c2fad4`. To reproduce the decisions use [offline replay](replay.mjs). The model runner needs a separate, expiring authorization tied to the precise inputs and implementation. It is never part of the default tests.
