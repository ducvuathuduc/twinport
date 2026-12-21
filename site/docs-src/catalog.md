---
title: Skills and agents
summary: Choose your agent during setup. REWA shows the files it will change before it writes anything.
---

# Skills and agents

## Find your agent

Use the name in the menu or enter the ID below. User settings follow you between projects. Project settings belong to the current folder.

| Agent | ID | Scope | Checked |
| --- | --- | --- | --- |
| Claude Code | `claude-code` | User | Setup and MCP |
| Codex CLI | `codex` | User | Setup and MCP |
| Cursor | `cursor` | User | Setup |
| Gemini CLI | `gemini-cli` | User | Setup and MCP |
| VS Code + Copilot | `vscode` | Project | Setup |
| Kiro | `kiro` | User | Setup |
| OpenCode V2 | `opencode` | User | Setup and MCP |
| Windsurf Cascade | `windsurf` | User | Setup |
| Cline CLI | `cline` | User | Setup |
| Zed | `zed` | Project | Setup |
| Roo Code | `roo-code` | Project | Config |
| Kilo Code | `kilo-code` | Project | Config |
| Continue | `continue` | Project | Config |
| Goose | `goose` | User | Config |
| Amp | `amp` | Project | Config |
| Qwen Code | `qwen-code` | User | Config |
| Crush | `crush` | Project | Config |
| Claude Desktop | `claude-desktop` | User | Config |
| JetBrains Junie CLI | `junie` | User | Config |
| Augment Auggie CLI | `augment` | User | Config |
| Warp | `warp` | User | Config |
| Antigravity | `antigravity` | User | Config |
| Factory Droid | `factory-droid` | User | Config |
| GitHub Copilot CLI | `copilot-cli` | User | Config |
| Grok Build Terminal UI | `grok-build` | User | Config |
| Aider | `aider` | Project | Instructions |

## What we checked

- **Setup and MCP** means we installed twice, removed the integration and called the configured server over stdio.
- **Setup** means we checked installation, repeat installation and removal in a temporary home directory.
- **Config** means we generated and read back the configuration file.

Aider reads the instructions in AGENTS.md. These checks ran on Windows. The editor may ask you to trust the server before it starts.

## Ask for a port

The `rewa-port` skill guides your agent through a rewrite. Start with a function, a language and a caller you want to protect.

> Move the HTML escaping function to Go. Use REWA to check repeated calls and save the regression test.

## Work with tools

The MCP server exposes 13 tools. Use `review` to compare the port, `guard` to keep a better repair and `verify` to check a receipt. [Review access settings](../install/#agent-access).
