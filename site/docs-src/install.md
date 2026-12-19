---
title: Install
summary: Connect an agent to the public REWA MCP release or build the beta review command from a beta checkout.
---

# Install

For a local demo with Node 22+ and Go 1.23+, run `node try.mjs` in the portable folder. In a built checkout, `node try.mjs --setup` prints a local MCP configuration without changing your agent. The preview adds review and handoff. The published package contains earlier tools.

## Beta CLI

Use Node.js 22+, Git and Go 1.23+ on your PATH for the date suite. From the root of a REWA beta checkout, install its dependencies and build.

```bash
npm ci
npm run build
```

Then follow the [date review walkthrough](../getting-started/#review-a-migration). The public `rewa-mcp@0.1.0` release does not include the beta `review` command.

## Claude Code

For the public MCP release, use Node.js 22+ and your agent CLI. The npm package is `rewa-mcp` and the server appears as `rewa` in your agent.

macOS / Linux

```bash
claude mcp add rewa -- npx -y rewa-mcp@0.1.0
```

Windows PowerShell

```bash
claude.cmd mcp add rewa -- cmd /c npx -y rewa-mcp@0.1.0
```

## Codex

macOS / Linux

```bash
codex mcp add rewa -- npx -y rewa-mcp@0.1.0
```

Windows PowerShell

```bash
codex.cmd mcp add rewa -- cmd /c npx -y rewa-mcp@0.1.0
```

## Check the connection

Open a new chat in your project. Ask “Use REWA to list the supported language pairs.” You should see TypeScript to Go, Python to Go, JavaScript to TypeScript and Python to TypeScript. [Try your first port](../getting-started/#port-a-function).

When you want to enable record, replay, fuzz and gate, append `--approve` to the server's launch arguments and restart it. This lets the public server save traces and reports under its existing `~/.twinport/runs` directory. Your agent writes the port in your project.

## Cursor

The bundled Cursor plugin launches the compatibility binary `twinport-mcp`, an alias for `rewa-mcp`. For manual setup, install the published package globally so the binary is on Cursor's PATH.

```bash
npm install -g rewa-mcp@0.1.0
```

Add the `rewa` entry to `.cursor/mcp.json` in one project.

```json
{
  "mcpServers": {
    "rewa": {
      "command": "twinport-mcp",
      "args": []
    }
  }
}
```

For all projects, use `~/.cursor/mcp.json` instead. Choose one scope.

```json
{
  "mcpServers": {
    "rewa": {
      "command": "twinport-mcp",
      "args": []
    }
  }
}
```

Restart Cursor and check the connection. See [Cursor's MCP setup guide](https://cursor.com/guides/coding-agent-mcp) for configuration details.

## MCP

For other stdio clients, name the server `rewa`, use `npx` as the command and pass `["-y", "rewa-mcp@0.1.0"]`. On Windows use `cmd` with `["/c", "npx", "-y", "rewa-mcp@0.1.0"]`.

## CLI

The [historical Relate walkthrough](../getting-started/#trace-callers-with-relate) runs from the release checkout. It requires Node.js 22+, Git and Go 1.23+ on your PATH. It runs locally with no model key or database server.
