# Set up REWA for a coding agent

Run `rewa doctor` to check the runtime and `rewa demo` to run the bundled Go port review. Preview settings with `rewa setup --agent all --dry-run`, then run `rewa setup --agent <id>` for the client you use.

Project adapters write under the current directory. User adapters write in the client’s settings directory. Inspect a project config before committing it because it may contain paths specific to your machine. The generated launch uses the current Node executable and the installed REWA MCP server. When setup runs through npm’s execution cache, setup uses the cached package lock to recover the release URL or local tarball and configures npm to locate it again. Keep a local tarball at its configured path.

`rewa setup --uninstall` removes the entries recorded by setup under your current home. Use `--agent <id>` to limit removal to one adapter. Setup preserves existing entries and leaves a user-edited REWA entry in place for manual review. The local MCP server starts with write approval off. Use the CLI for write operations or configure MCP approval explicitly after reviewing the server's write permissions.

| Agent | ID | Scope | Status | Configuration |
| --- | --- | --- | --- | --- |
| Claude Code | `claude-code` | User | tested · stdio | [MCP](https://code.claude.com/docs/en/mcp#user-scope) |
| Codex CLI | `codex` | User | tested · stdio | [MCP](https://learn.chatgpt.com/docs/extend/mcp?surface=cli#configure-with-configtoml) |
| Cursor | `cursor` | User | tested | [MCP](https://cursor.com/docs/context/mcp) |
| Gemini CLI | `gemini-cli` | User | tested · stdio | [MCP](https://geminicli.com/docs/tools/mcp-server/#overview-of-the-mcp-configuration) |
| VS Code + Copilot | `vscode` | Project | tested | [MCP](https://code.visualstudio.com/docs/agents/reference/mcp-configuration#portable-copilot-configuration) |
| Kiro | `kiro` | User | tested | [MCP](https://kiro.dev/docs/mcp/configuration/) |
| OpenCode V2 | `opencode` | User | tested · stdio | [MCP](https://opencode.ai/docs/mcp-servers/#config) |
| Windsurf Cascade | `windsurf` | User | tested | [MCP](https://docs.windsurf.com/llms-full.txt) |
| Cline CLI | `cline` | User | tested | [MCP](https://docs.cline.bot/mcp/mcp-overview#manual-config) |
| Zed | `zed` | Project | tested | [MCP](https://zed.dev/docs/ai/mcp#custom-servers) |
| Roo Code | `roo-code` | Project | config-only | [MCP](https://roocodeinc.github.io/Roo-Code/features/mcp/using-mcp-in-roo/) |
| Kilo Code | `kilo-code` | Project | config-only | [MCP](https://github.com/Kilo-Org/kilocode/blob/main/packages/kilo-docs/pages/automate/mcp/using-in-kilo-code.md) |
| Continue | `continue` | Project | config-only | [MCP](https://docs.continue.dev/customize/deep-dives/mcp#using-json-mcp-format-from-claude-cursor-cline-etc) |
| Goose | `goose` | User | config-only | [Extensions](https://github.com/aaif-goose/goose/blob/main/documentation/docs/guides/config-files.md#extensions-configuration) |
| Amp | `amp` | Project | config-only | [MCP](https://ampcode.com/docs/customize/mcp) |
| Qwen Code | `qwen-code` | User | config-only | [MCP](https://qwenlm.github.io/qwen-code-docs/en/developers/tools/mcp-server/) |
| Crush | `crush` | Project | config-only | [MCP](https://next-docs.charm.land/crush/integrations/mcps.html) |
| Claude Desktop | `claude-desktop` | User | config-only | [MCP](https://modelcontextprotocol.io/docs/2026-07-28/develop/connect-local-servers) |
| JetBrains Junie CLI | `junie` | User | config-only | [MCP](https://junie.jetbrains.com/docs/junie-cli-mcp-configuration.html#add-an-mcp-server-from-json-configuration) |
| Augment Auggie CLI | `augment` | User | config-only | [MCP](https://docs.augmentcode.com/cli/settings) |
| Warp | `warp` | User | config-only | [MCP](https://docs.warp.dev/agents/capabilities/mcp/) |
| Antigravity | `antigravity` | User | config-only | [MCP](https://antigravity.google/docs/mcp/) |
| Trae | `trae` | User | not-supported | The writable config path remains unverified. |
| Factory Droid | `factory-droid` | User | config-only | [MCP](https://docs.factory.com/harness/mcp#configuration-files) |
| GitHub Copilot CLI | `copilot-cli` | User | config-only | [MCP](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-mcp-servers) |
| Grok Build Terminal UI | `grok-build` | User | config-only | [MCP](https://docs.grok.com/build/features/mcp-servers) |
| Aider | `aider` | Project | config-only · instructions | [Conventions](https://aider.chat/docs/usage/conventions.html) |

The `tested` rows completed setup, a second unchanged run, and uninstall with temporary Windows settings. The four `stdio` rows also launched REWA using the command read from the generated config and called `tools/list` through the MCP SDK. The checks used isolated configuration and subprocesses. GUI discovery and macOS and Linux were outside this test run.

The `config-only` entries were written and parsed in tests. For Aider, run `aider --read AGENTS.md` in the project that received the instructions.

REWA installs the `rewa-port` skill for Claude Code, Codex CLI, Gemini CLI, Kiro, and OpenCode. Source paths and the rest of the adapter settings live in `src/setup/catalog.ts`.
