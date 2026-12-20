import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterEach, expect, test } from "vitest";
import { agents } from "../../src/setup/catalog.js";
import { entry } from "../../src/setup/config.js";

const roots: string[] = [];
const cli = resolve("dist/rewa-cli.js");

function sandbox() {
  const home = mkdtempSync(join(tmpdir(), "rewa-setup-test-"));
  roots.push(home);
  const cwd = join(home, "project");
  mkdirSync(cwd);
  const env = {
    ...process.env, HOME: home, USERPROFILE: home, APPDATA: join(home, "AppData", "Roaming"),
    LOCALAPPDATA: join(home, "AppData", "Local"), CODEX_HOME: join(home, ".codex"),
    XDG_CONFIG_HOME: join(home, ".config"), CLAUDE_CONFIG_DIR: join(home, ".claude"),
    XDG_DATA_HOME: join(home, ".local", "share"), COPILOT_HOME: join(home, ".copilot"),
    CLINE_MCP_SETTINGS_PATH: join(home, ".cline", "data", "settings", "cline_mcp_settings.json"),
  };
  return { home, cwd, env, platform: process.platform };
}

function run(ctx: ReturnType<typeof sandbox>, args: string[], code: number | number[] = 0) {
  const result = spawnSync(process.execPath, [cli, ...args], { ...ctx, encoding: "utf8", timeout: 30000 });
  expect(Array.isArray(code) ? code : [code], result.stderr + result.stdout).toContain(result.status);
  return result.stdout;
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

test("setup dry run writes nothing and doctor reports the current Node", () => {
  const ctx = sandbox();
  expect(run(ctx, ["setup", "--agent", "all", "--dry-run"])).toContain("+");
  expect(existsSync(join(ctx.home, ".rewa"))).toBe(false);
  expect(run(ctx, ["doctor"], [0, 3])).toContain(process.version);
});

for (const agent of agents.filter(x => x.available !== false)) {
  test(agent.name + " round-trips an isolated config", async () => {
    const ctx = sandbox();
    const file = agent.file(ctx);
    const skillPath = agent.skill?.(ctx);
    const format = agent.format;
    const key = [...(agent.keyPath ?? agent.key?.split(".") ?? [])];
    const supplied = { anExistingSetting: true };
    const initial = format === "toml" ? "# Existing settings\nmodel = \"demo\"\n"
      : format === "yaml" ? "# Existing settings\nanExistingSetting: true\n"
      : format === "jsonc" ? '{\n  // Keep this comment\n  "anExistingSetting":true,\n}\n'
      : format === "instructions" ? "# Keep existing instructions\n" : JSON.stringify(supplied) + "\n";
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, initial);
    const args = ["setup", "--agent", agent.id];
    expect(run(ctx, args)).toContain("+++");
    const installed = readFileSync(file, "utf8");
    expect(installed).not.toBe(initial);
    if (format === "instructions") {
      expect(installed).toContain(initial);
      expect(installed).toContain("rewa verify");
    } else {
      const config = entry(format, installed, [...key, "rewa"]) as {
        command?: string | string[]; args?: string[]; cmd?: string;
      };
      expect(config).toBeDefined();
      if (format !== "toml") expect(entry(format, installed, ["anExistingSetting"])).toBe(true);
      if (format === "toml") expect(entry(format, installed, ["model"])).toBe("demo");
      if (["claude-code", "codex", "gemini-cli", "opencode"].includes(agent.id)) {
        const argv = Array.isArray(config.command) ? config.command : [config.command ?? config.cmd!, ...(config.args ?? [])];
        const transport = new StdioClientTransport({
          command: argv[0], args: argv.slice(1), cwd: ctx.cwd,
          env: { HOME: ctx.home, USERPROFILE: ctx.home, APPDATA: ctx.env.APPDATA },
        });
        const client = new Client({ name: "rewa-setup-test", version: "1.0.0" });
        try {
          await client.connect(transport, { timeout: 10000 });
          const result = await client.listTools({}, { timeout: 10000 });
          expect(result.tools.map(tool => tool.name)).toContain("review");
        } finally {
          await client.close();
          await transport.close();
        }
      }
    }
    if (skillPath) expect(readFileSync(skillPath, "utf8")).toContain("name: rewa-port");
    expect(run(ctx, args)).toContain("unchanged");
    expect(readFileSync(file, "utf8")).toBe(installed);
    expect(run(ctx, ["setup", "--uninstall"])).toContain("- ");
    const restored = readFileSync(file, "utf8");
    if (format === "yaml") {
      expect(entry("yaml", restored, ["anExistingSetting"])).toBe(true);
      expect(entry("yaml", restored, [...key, "rewa"])).toBeUndefined();
    } else {
      expect(restored).toBe(initial);
    }
    if (skillPath) expect(existsSync(skillPath)).toBe(false);
    expect(run(ctx, ["setup", "--uninstall"])).toContain("No managed");
  }, 20000);
}

test("setup preserves a pre-existing conflicting server and a modified managed server", () => {
  const ctx = sandbox();
  const file = join(ctx.home, ".cursor", "mcp.json");
  mkdirSync(dirname(file));
  const original = '{"mcpServers":{"rewa":{"command":"custom"},"keep":{"command":"other"}}}';
  writeFileSync(file, original);
  const install = ["setup", "--agent", "cursor"];
  run(ctx, install, 1);
  expect(readFileSync(file, "utf8")).toBe(original);
  run(ctx, ["setup", "--uninstall"]);
  expect(readFileSync(file, "utf8")).toBe(original);

  writeFileSync(file, '{"mcpServers":{"keep":{"command":"other"}}}');
  run(ctx, install);
  const edited = JSON.parse(readFileSync(file, "utf8"));
  edited.mcpServers.rewa.command = "changed-by-user";
  writeFileSync(file, JSON.stringify(edited));
  run(ctx, ["setup", "--uninstall"], 1);
  expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(edited);
});

test("uninstall removes a generated server but preserves configuration added later", () => {
  const ctx = sandbox();
  const file = join(ctx.home, ".cursor", "mcp.json");
  run(ctx, ["setup", "--agent", "cursor"]);
  const config = JSON.parse(readFileSync(file, "utf8"));
  config.mcpServers.newServer = { command: "keep" };
  writeFileSync(file, JSON.stringify(config));
  run(ctx, ["setup", "--uninstall"]);
  expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ mcpServers: { newServer: { command: "keep" } } });
});

test("malformed JSONC, duplicate keys and a foreign skill are left intact", () => {
  const ctx = sandbox();
  const cfg = join(ctx.home, ".cursor", "mcp.json");
  mkdirSync(dirname(cfg));
  for (const ambiguous of ['{"mcpServers":{}', '{"mcpServers":{},"mcpServers":{}}']) {
    writeFileSync(cfg, ambiguous);
    run(ctx, ["setup", "--agent", "cursor"], 1);
    expect(readFileSync(cfg, "utf8")).toBe(ambiguous);
  }
  const skill = join(ctx.home, ".claude", "skills", "rewa-port", "SKILL.md");
  mkdirSync(dirname(skill), { recursive: true });
  writeFileSync(skill, "Private skill\n");
  run(ctx, ["setup", "--agent", "claude-code"], 1);
  run(ctx, ["setup", "--uninstall"]);
  expect(readFileSync(skill, "utf8")).toBe("Private skill\n");
});

test("project setup leaves a configuration outside a linked project folder alone", () => {
  const ctx = sandbox();
  const external = join(ctx.home, "outside-project");
  mkdirSync(external);
  const config = join(external, "settings.json");
  const initial = '{"other":true}';
  writeFileSync(config, initial);
  symlinkSync(external, join(ctx.cwd, ".zed"), process.platform === "win32" ? "junction" : "dir");
  run(ctx, ["setup", "--agent", "zed"], 1);
  expect(readFileSync(config, "utf8")).toBe(initial);
});
