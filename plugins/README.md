# REWA host packages

Start with the [current workflow](../skills/rewa-review/SKILL.md). For the built preview, `node try.mjs --setup` prints an MCP entry without changing any client.

| Host | Packaged manifest | Source |
| --- | --- | --- |
| Claude Code | [Plugin](claude/.claude-plugin/plugin.json) | [Template](../templates/plugins/claude/.claude-plugin/plugin.json) |
| Codex | [Plugin](codex/.codex-plugin/plugin.json) | [Template](../templates/plugins/codex/.codex-plugin/plugin.json) |
| Cursor | [Plugin](cursor/.cursor-plugin/plugin.json) | [Template](../templates/plugins/cursor/.cursor-plugin/plugin.json) |

These generated catalogs cover the earlier parity workflow. The local review skill is separate. The server command and ID in older manifests retain compatibility names. To change generated files, edit templates, regenerate in a disposable checkout and run the catalog check. Inspect the diff before using a host.
