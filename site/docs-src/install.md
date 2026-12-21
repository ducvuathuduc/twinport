---
title: Installation
summary: Connect REWA to your coding agent with one command. Choose an agent and review the changes before saving.
---

# Installation

Open a terminal in your project. With [Node.js](https://nodejs.org/en/download) 22 or later, run

```bash
npx rewa-agents setup
```

## Choose your agent

If npm asks to download `rewa-agents`, confirm. Pick an agent by number or ID. Type `more` to see the full list when REWA shows detected agents first.

## Review the changes

Check the proposed file paths. Confirm with `y` to add REWA, then restart the selected agent. Existing servers stay in place.

> [!NOTE]
> A user configuration follows you across projects. A project configuration applies to this folder. [Find your agent](../catalog/).

## Agent access

Ask your agent to list its REWA tools. Look for `review`, `guard` and `verify`. The MCP server starts with write approval off. Use the CLI for local execution in a trusted project.

[Run your first example](../getting-started/).
