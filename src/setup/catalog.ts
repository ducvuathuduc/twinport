import { existsSync } from "node:fs";
import { isAbsolute, join } from "node:path";

interface SetupContext {
  home: string;
  cwd: string;
  platform: NodeJS.Platform;
  env: NodeJS.ProcessEnv;
}

interface Launch {
  command: string;
  args: string[];
}

export interface AgentAdapter {
  id: string;
  name: string;
  tier: 1 | 2 | 3;
  source: string;
  scope: "user" | "project";
  file: (context: SetupContext) => string;
  format: "json" | "jsonc" | "toml" | "yaml" | "instructions";
  key?: string;
  /** Overrides dot splitting when a property itself contains a dot. */
  keyPath?: readonly string[];
  server?: (launch: Launch) => Record<string, unknown>;
  available?: boolean;
  detection?: string;
  skill?: (context: SetupContext) => string;
  skillSource?: string;
  pathSource?: string;
}

const userFile = (...parts: string[]) => ({ home }: SetupContext) => join(home, ...parts);
const projectFile = (...parts: string[]) => ({ cwd }: SetupContext) => join(cwd, ...parts);
const launchStdio = ({ command, args }: Launch) => ({ type: "stdio", command, args });
const skillFile = (...parts: string[]) => userFile(...parts, "rewa-port", "SKILL.md");
const opencodeDirectory = ({ home, env }: SetupContext) => join(env.XDG_CONFIG_HOME || join(home, ".config"), "opencode");
const launchLocal = ({ command, args }: Launch) => ({ type: "local", command: [command, ...args] });

function existingOrDefault(...paths: string[]): string {
  return paths.find(path => existsSync(path)) ?? paths[0]!;
}

export const agents: readonly AgentAdapter[] = [
  {
    id: "claude-code", name: "Claude Code", tier: 1, detection: "claude",
    source: "https://code.claude.com/docs/en/mcp#user-scope",
    scope: "user", file: userFile(".claude.json"), format: "json",
    key: "mcpServers", server: launchStdio,
    skill: skillFile(".claude", "skills"), skillSource: "https://code.claude.com/docs/en/skills#where-skills-live",
  },
  {
    id: "codex", name: "Codex CLI", tier: 1, detection: "codex",
    source: "https://learn.chatgpt.com/docs/extend/mcp?surface=cli#configure-with-configtoml",
    scope: "user", file: ({ home, env }) => join(env.CODEX_HOME || join(home, ".codex"), "config.toml"),
    format: "toml", key: "mcp_servers",
    skill: skillFile(".agents", "skills"), skillSource: "https://developers.openai.com/api/reference/cli#install-the-agent-skill",
  },
  {
    id: "cursor", name: "Cursor", tier: 1, detection: "cursor",
    source: "https://cursor.com/docs/context/mcp",
    scope: "user", file: userFile(".cursor", "mcp.json"), format: "json",
    key: "mcpServers",
  },
  {
    id: "gemini-cli", name: "Gemini CLI", tier: 1, detection: "gemini",
    source: "https://geminicli.com/docs/tools/mcp-server/#overview-of-the-mcp-configuration",
    scope: "user", file: userFile(".gemini", "settings.json"), format: "json",
    key: "mcpServers",
    skill: skillFile(".gemini", "skills"), skillSource: "https://geminicli.com/docs/cli/skills/",
  },
  {
    id: "vscode", name: "VS Code + Copilot", tier: 1, detection: "code",
    source: "https://code.visualstudio.com/docs/agents/reference/mcp-configuration#portable-copilot-configuration",
    scope: "project", file: projectFile(".mcp.json"), format: "json",
    key: "mcpServers", server: launch => ({ ...launchStdio(launch), tools: ["*"] }),
  },
  {
    id: "kiro", name: "Kiro", tier: 1, detection: "kiro",
    source: "https://kiro.dev/docs/mcp/configuration/",
    scope: "user", file: userFile(".kiro", "settings", "mcp.json"), format: "json",
    key: "mcpServers",
    skill: skillFile(".kiro", "skills"), skillSource: "https://kiro.dev/docs/skills/",
  },
  {
    id: "opencode", name: "OpenCode (V2)", tier: 1, detection: "opencode",
    source: "https://opencode.ai/docs/mcp-servers/#config",
    scope: "user",
    pathSource: "https://opencode.ai/docs/config/#global",
    file: context => {
      const directory = opencodeDirectory(context);
      return existingOrDefault(join(directory, "opencode.json"), join(directory, "opencode.jsonc"));
    },
    format: "jsonc", key: "mcp.servers", server: launchLocal,
    skill: context => join(opencodeDirectory(context), "skills", "rewa-port", "SKILL.md"),
    skillSource: "https://opencode.ai/docs/skills/",
  },
  {
    id: "windsurf", name: "Windsurf Cascade", tier: 1, detection: "windsurf",
    source: "https://docs.windsurf.com/llms-full.txt",
    scope: "user", file: userFile(".codeium", "windsurf", "mcp_config.json"), format: "json",
    key: "mcpServers",
  },
  {
    id: "cline", name: "Cline CLI", tier: 1, detection: "cline",
    source: "https://docs.cline.bot/mcp/mcp-overview#manual-config",
    scope: "user", file: ({ home, env }) =>
      env.CLINE_MCP_SETTINGS_PATH || join(home, ".cline", "data", "settings", "cline_mcp_settings.json"),
    format: "json", key: "mcpServers",
  },
  {
    id: "zed", name: "Zed", tier: 1, detection: "zed",
    source: "https://zed.dev/docs/ai/mcp#custom-servers",
    pathSource: "https://zed.dev/blog/secure-by-default",
    scope: "project", file: projectFile(".zed", "settings.json"), format: "jsonc",
    key: "context_servers",
  },
  {
    id: "roo-code", name: "Roo Code", tier: 2,
    source: "https://roocodeinc.github.io/Roo-Code/features/mcp/using-mcp-in-roo/",
    scope: "project", file: projectFile(".roo", "mcp.json"), format: "json",
    key: "mcpServers",
  },
  {
    id: "kilo-code", name: "Kilo Code", tier: 2, detection: "kilo",
    source: "https://github.com/Kilo-Org/kilocode/blob/main/packages/kilo-docs/pages/automate/mcp/using-in-kilo-code.md",
    scope: "project", file: ({ cwd }) => existingOrDefault(
      join(cwd, "kilo.jsonc"), join(cwd, "kilo.json"), join(cwd, ".kilo", "kilo.jsonc"), join(cwd, ".kilo", "kilo.json"),
    ),
    format: "jsonc", key: "mcp", server: launchLocal,
  },
  {
    id: "continue", name: "Continue", tier: 2,
    source: "https://docs.continue.dev/customize/deep-dives/mcp#using-json-mcp-format-from-claude-cursor-cline-etc",
    scope: "project", file: projectFile(".continue", "mcpServers", "rewa.json"), format: "json",
    key: "mcpServers",
  },
  {
    id: "goose", name: "Goose", tier: 2, detection: "goose",
    source: "https://github.com/aaif-goose/goose/blob/main/documentation/docs/guides/config-files.md#extensions-configuration",
    pathSource: "https://github.com/aaif-goose/goose/blob/main/crates/goose/src/config/paths.rs",
    scope: "user",
    file: ({ home, env, platform }) => {
      if (env.GOOSE_PATH_ROOT && isAbsolute(env.GOOSE_PATH_ROOT)) return join(env.GOOSE_PATH_ROOT, "config", "config.yaml");
      return platform === "win32"
        ? join(env.APPDATA || join(home, "AppData", "Roaming"), "Block", "goose", "config", "config.yaml")
        : join(env.XDG_CONFIG_HOME || join(home, ".config"), "goose", "config.yaml");
    },
    format: "yaml", key: "extensions",
    server: ({ command, args }) => ({ name: "rewa", type: "stdio", cmd: command, args, enabled: true, timeout: 300 }),
  },
  {
    id: "amp", name: "Amp", tier: 2, detection: "amp",
    source: "https://ampcode.com/docs/customize/mcp",
    scope: "project", file: projectFile(".amp", "settings.json"), format: "json",
    key: "amp.mcpServers", keyPath: ["amp.mcpServers"],
  },
  {
    id: "qwen-code", name: "Qwen Code", tier: 2, detection: "qwen",
    source: "https://qwenlm.github.io/qwen-code-docs/en/developers/tools/mcp-server/",
    scope: "user", file: userFile(".qwen", "settings.json"), format: "json",
    key: "mcpServers",
  },
  {
    id: "crush", name: "Crush", tier: 2, detection: "crush",
    source: "https://next-docs.charm.land/crush/integrations/mcps.html",
    pathSource: "https://next-docs.charm.land/crush/configuration/",
    scope: "project", file: projectFile("crush.json"), format: "json",
    key: "mcp", server: launchStdio,
  },
  {
    id: "claude-desktop", name: "Claude Desktop", tier: 2,
    source: "https://modelcontextprotocol.io/docs/2026-07-28/develop/connect-local-servers",
    scope: "user",
    file: ({ home, env, platform }) => {
      const directory = platform === "win32" ? env.APPDATA || join(home, "AppData", "Roaming")
        : platform === "darwin" ? join(home, "Library", "Application Support")
        : join(home, ".config");
      return join(directory, "Claude", "claude_desktop_config.json");
    },
    format: "json", key: "mcpServers",
  },
  {
    id: "junie", name: "JetBrains Junie CLI", tier: 2, detection: "junie",
    source: "https://junie.jetbrains.com/docs/junie-cli-mcp-configuration.html#add-an-mcp-server-from-json-configuration",
    scope: "user", file: userFile(".junie", "mcp", "mcp.json"), format: "json",
    key: "mcpServers",
  },
  {
    id: "augment", name: "Augment Auggie CLI", tier: 2, detection: "auggie",
    source: "https://docs.augmentcode.com/cli/settings",
    scope: "user", file: userFile(".augment", "settings.json"), format: "jsonc",
    key: "mcpServers",
  },
  {
    id: "warp", name: "Warp", tier: 2, detection: "warp",
    source: "https://docs.warp.dev/agents/capabilities/mcp/",
    scope: "user", file: userFile(".warp", ".mcp.json"), format: "json",
    key: "mcpServers",
  },
  {
    id: "antigravity", name: "Antigravity", tier: 2, detection: "agy",
    source: "https://antigravity.google/docs/mcp/",
    scope: "user", file: userFile(".gemini", "config", "mcp_config.json"), format: "json",
    key: "mcpServers",
  },
  {
    id: "trae", name: "Trae", tier: 2,
    source: "https://docs.trae.ai/",
    scope: "user", file: () => { throw new Error("Trae config path is unverified"); },
    format: "json", available: false,
  },
  {
    id: "factory-droid", name: "Factory Droid", tier: 2, detection: "droid",
    source: "https://docs.factory.com/harness/mcp#configuration-files",
    scope: "user", file: userFile(".factory", "mcp.json"), format: "json",
    key: "mcpServers", server: launchStdio,
  },
  {
    id: "copilot-cli", name: "GitHub Copilot CLI", tier: 2, detection: "copilot",
    source: "https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-mcp-servers",
    scope: "user", file: ({ home, env }) => join(env.COPILOT_HOME || join(home, ".copilot"), "mcp-config.json"),
    format: "json", key: "mcpServers", server: ({ command, args }) => ({ type: "local", command, args, tools: ["*"] }),
  },
  {
    id: "grok-build", name: "Grok Build Terminal UI", tier: 2, detection: "grok",
    source: "https://docs.grok.com/build/features/mcp-servers",
    scope: "user", file: userFile(".grok", "config.toml"), format: "toml",
    key: "mcp_servers",
  },
  {
    id: "aider", name: "Aider (instructions)", tier: 3, detection: "aider",
    source: "https://aider.chat/docs/usage/conventions.html",
    scope: "project", file: projectFile("AGENTS.md"), format: "instructions",
  },
];
