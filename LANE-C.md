# Lane C

Implemented `rewa demo`, `rewa doctor`, and `rewa setup` with a 27-entry adapter catalog. Setup supports 25 MCP configurations and Aider instructions. The guided flow follows the selection, review, approval, and restart sequence in REA at commit 4c0045f0c1438f170a03821c801fb24e57a0e635. No REA implementation code was copied. Trae remains disabled because its writable config location could not be verified. The catalog links each adapter to its first-party configuration guide.

Files changed

- `src/rewa-cli.ts` registers the commands for the REWA executable.
- `src/setup/` contains the catalog, config editors, setup state, npm launch resolution, guided selection, command hooks, and skill generator.
- `templates/skills/rewa-port.md.tmpl` generates `plugins/rewa-port/SKILL.md`.
- `package.json` and `package-lock.json` declare the JSONC, TOML, and YAML parsers.
- `tests/setup/` tests the CLI against temporary homes and starts the MCP server from four generated configs.
- `docs/agents.md` lists the adapters and verified status.

Verification on Windows

| Command | Exit | Observation |
| --- | ---: | --- |
| `npm run build` | 0 | TypeScript compiled. |
| `node node_modules/vitest/vitest.mjs run tests/setup/setup.test.ts` on the base, with the first new test | 1 | Base CLI rejected the absent setup command. |
| `node node_modules/vitest/vitest.mjs run tests/setup --reporter=dot` | 0 | 38/38 tests passed in 29.74 seconds. The suite covers guided selection, approved changes, cancellation, redirected input, hook commands, and protection against project paths that point outside the workspace. All ten Tier 1 configs installed, reran unchanged and uninstalled. The Claude Code, Codex, Gemini CLI and OpenCode commands answered `tools/list` through the MCP SDK. |
| `node dist/rewa-cli.js demo --runs-dir <temporary directory>` | 0 | Escaping an apostrophe emitted the expected `&#39;` versus actual `&#x27;` witness. The native regression test failed on that candidate. A fresh process replayed the passing corrected receipt. |
| `node dist/rewa-cli.js doctor` | 3 | Node 22.23.5 and Go 1.27.4 detected. Cargo was unavailable in this shell. |
| `npm pack --dry-run --json` | 0 | The package includes compiled setup, generated skill, and the two Go demo candidates. |
| `git diff --check` | 0 | Whitespace check. |

Remaining checks

- Test the remote release URL when its tarball is available. Windows application hosts and macOS and Linux installs were outside the verified setup scope. The Windows test invokes the generated subprocess command through an MCP client. Desktop application discovery remains unverified.
- Hook configurations are opt-in for trusted projects and use the bundled Go date or escape suite against port/. Kiro reports its Stop result without blocking. Cursor applies its own continuation loop limit. Live host activation and policy acceptance remain unverified.
- Verify third-party application discovery where the docs provide multiple paths or external permissions. Setup keeps user-owned settings and refuses ambiguous files. An interrupted setup can leave an empty lock directory in the user's REWA state.
