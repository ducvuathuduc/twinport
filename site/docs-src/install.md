---
title: Install
summary: Connect Claude Code or Codex with one command. npx loads rewa-mcp from npm without a clone or global install.
---

# Install

Use Node.js 22 or later and your agent CLI. In your project, run **one** command for your agent and operating system. The package is `rewa-mcp` on npm. Its name inside your agent is `rewa`.

## Claude Code

macOS / Linux

```bash
claude mcp add rewa -- npx -y rewa-mcp --approve
```

Windows PowerShell

```bash
claude.cmd mcp add rewa -- cmd /c npx -y rewa-mcp --approve
```

## Codex

macOS / Linux

```bash
codex mcp add rewa -- npx -y rewa-mcp --approve
```

Windows PowerShell

```bash
codex.cmd mcp add rewa -- cmd /c npx -y rewa-mcp --approve
```

## Check the connection

Open a new chat in your project. Ask “Use REWA to list the supported language pairs.” You should see TypeScript to Go, Python to Go, JavaScript to TypeScript and Python to TypeScript. [Try your first port](../getting-started/#port-a-function).

The `--approve` flag allows record, replay, fuzz and gate to save traces and reports under `~/.twinport/runs`. Your agent writes the port in your project. Omit the flag for read-only use.

## Cursor

Use the [MCP settings](#mcp) for the current npm command. Put the server in [Cursor’s project or user configuration](https://cursor.com/guides/coding-agent-mcp). Merge it with existing servers, and choose one scope.

If you use the bundled Cursor plugin, the following examples match its compatibility command. They require `twinport-mcp` on PATH. Neither grants permission to write traces. Use the approved setup below only for a workspace you trust.

For just this repository, use `.cursor/mcp.json`.

```json
{
  "mcpServers": {
    "rewa": { "command": "twinport-mcp", "args": [] }
  }
}
```

For all projects, use `~/.cursor/mcp.json`. The name below distinguishes a shared installation from a project entry.

```json
{
  "mcpServers": {
    "rewa-shared": { "command": "twinport-mcp", "args": [] }
  }
}
```

## MCP

For a stdio client, name the server `rewa`, use `npx` as the command and pass `["-y", "rewa-mcp", "--approve"]`. On Windows use `cmd` with `["/c", "npx", "-y", "rewa-mcp", "--approve"]`.

## CLI

Only the [local Relate walkthrough](../getting-started/#trace-callers-with-relate) needs a release checkout. It requires Node.js 22+, Git and Go 1.23+ on your PATH. No model key or database server is needed.
