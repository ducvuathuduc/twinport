# Cursor compatibility fixtures

These examples document the historical plugin format. Use the [current installer](../../site/docs-src/install.md) for new projects.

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
