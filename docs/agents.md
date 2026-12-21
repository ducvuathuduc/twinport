# Set up REWA for a coding agent

Run `npx rewa-agents setup` in your project, choose your coding agents, and review the files REWA will update. Approve the changes, restart the selected agents, and paste the example task into one of them. If that configuration is already in place, setup will tell you which agents to open.

For scripts, use `npx rewa-agents setup --agent <id>`. Preview every adapter with `npx rewa-agents setup --agent all --dry-run`. Run `npx rewa-agents doctor` to check the runtime or `npx rewa-agents demo` to see REWA detect a behavioral difference and replay the corrected port's receipt.

Project adapters write under the current directory. User adapters write in the client’s settings directory. Inspect a project config before committing it because it may contain paths specific to your machine. The generated launch uses the current Node executable and the installed REWA MCP server. For npm registry installs the generated configuration pins the exact REWA version. npm can fetch it again after cache cleanup.

`npx rewa-agents setup --uninstall` removes the entries recorded by setup under your current home. Use `--agent <id>` to limit removal to one adapter. Setup preserves existing entries and leaves a user-edited REWA entry in place for manual review. The local MCP server starts with write approval off. Use the CLI for write operations or configure MCP approval explicitly after reviewing the server's write permissions.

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

## Review hooks for Go ports

In a trusted project with a Go candidate in `port/`, preview `npx rewa-agents setup --agent claude-code --hook-suite escape --dry-run`. Remove `--dry-run` to install. Choose `date` instead of `escape` when the port follows the date suite. Setup leaves an existing hook definition in place if the path conflicts. Local Node must be on PATH for clients that use shell commands.

After a detected edit to `port/`, the hook runs a short review. At turn end it runs a full review and independently replays the receipt before accepting a pass. Hooks run the candidate locally and put their evidence under the system temporary directory. Edits made through a tool without a file event can still be checked by the turn-end hook.

| Client | Turn-end behavior | Hook docs |
| --- | --- | --- |
| Claude Code | Returns a Stop block on failed review | [Hooks](https://code.claude.com/docs/en/hooks) |
| Codex CLI | Requests continuation on failed review after the definitions are trusted | [Hooks and trust](https://learn.chatgpt.com/docs/hooks) |
| Gemini CLI | Rejects the response on failed review and requests a retry | [Hooks](https://geminicli.com/docs/hooks/reference/) |
| Cursor | Asks the client to continue through its stop follow-up mechanism | [Hooks](https://cursor.com/blog/agent-best-practices) |
| Kiro IDE and CLI V3 | Reports the result through the Stop hook's command output | [Hooks](https://kiro.dev/docs/hooks/) |

Cursor applies its own loop limit. Kiro documents Stop as a post-processing event. Use an explicit `rewa review` and verify the receipt where the host cannot enforce continuation.
