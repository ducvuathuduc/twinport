import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { CommandContext, CommandSpec } from "../toolkit-cli/command.js";
import { CliStop } from "../toolkit-cli/shared.js";
import { agents, type AgentAdapter } from "./catalog.js";
import { setup, type SetupContext, type Target } from "./installer.js";
import { mcpLaunch, rewaLaunch, withLocalPaths } from "./launch.js";
import { hookTargets, supportsHooks } from "./hooks.js";
import { chooseAgents, firstTask, terminalPrompt, type SetupPrompt } from "./guided.js";

function context(ctx: CommandContext): SetupContext {
  const home = process.platform === "win32" ? ctx.env.USERPROFILE || ctx.env.HOME : ctx.env.HOME;
  return { home: resolve(home || homedir()), env: ctx.env, cwd: ctx.cwd, platform: process.platform };
}

const skillFile = fileURLToPath(new URL("../../plugins/rewa-port/SKILL.md", import.meta.url));
function skill(ctx: SetupContext) {
  const launch = rewaLaunch(ctx.env);
  return readFileSync(skillFile, "utf8").trimEnd()
    + "\n\nIf the rewa command is unavailable, use this executable and arguments as the command prefix. Append the REWA subcommand and its arguments.\n\n"
    + JSON.stringify([launch.command, ...launch.args]) + "\n";
}

function instructions(ctx: SetupContext) {
  return "\n<!-- REWA setup start -->\n"
    + skill(ctx).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim()
    + "\n<!-- REWA setup end -->\n";
}

function targetsFor(agent: AgentAdapter, ctx: SetupContext): Target[] {
  const file = resolve(agent.file(ctx));
  const id = agent.id;
  const scope = agent.scope === "project" ? { projectRoot: ctx.cwd } : {};
  if (agent.format === "instructions") return [{ id, file, ...scope, kind: "text", text: instructions(ctx) }];
  const path = [...(agent.keyPath ?? agent.key?.split(".") ?? []), "rewa"];
  const launch = mcpLaunch(ctx.env);
  const value = agent.server?.(launch) ?? launch;
  const targets: Target[] = [{ id, file, ...scope, kind: "config", path, value, format: agent.format }];
  if (agent.skill) targets.push({
    id, file: resolve(agent.skill(ctx)), kind: "text", text: skill(ctx), standalone: true,
  });
  return targets;
}

async function guidedSetup(ctx: CommandContext): Promise<number> {
  const prompt = (ctx.services.setupPrompt as SetupPrompt | undefined) ?? terminalPrompt();
  if (!prompt) {
    ctx.io.out("Choose an agent in a terminal with rewa setup. For a script, use rewa setup --agent codex.\n");
    return 0;
  }
  try {
    const setupCtx = context(ctx);
    const selected = await chooseAgents(agents, setupCtx, ctx.io.err, prompt);
    if (!selected) {
      ctx.io.err("Setup cancelled.\n");
      return 0;
    }
    const targets = selected.flatMap(agent => targetsFor(agent, setupCtx));
    const options = { context: setupCtx, uninstall: false, agent: "all", targets };
    const preview = setup({ ...options, dryRun: true });
    if (preview.failed) {
      for (const line of preview.lines.filter(line => line.startsWith("!"))) ctx.io.err(line + "\n");
      ctx.io.err("Setup could not prepare all selected agents. No changes were made.\n");
      return 1;
    }
    const changes = preview.lines.filter(line => line.startsWith("+++ ")).map(line => line.slice(4));
    const names = new Intl.ListFormat("en").format(selected.map(agent => agent.name));
    if (changes.length) {
      ctx.io.err("REWA will update these files:\n");
      for (const file of changes) ctx.io.err("  " + file + "\n");
      if (selected.some(agent => agent.id === "claude-desktop")) ctx.io.err("Quit Claude Desktop before applying the changes.\n");
      const answer = await prompt.question("Apply these changes? [y/N] ");
      if (!answer || !/^(y|yes)$/i.test(answer.trim())) {
        ctx.io.err("Setup cancelled.\n");
        return 0;
      }
      const applied = setup({ ...options, dryRun: false });
      if (applied.failed) {
        for (const line of applied.lines.filter(line => line.startsWith("!"))) ctx.io.err(line + "\n");
        return 1;
      }
      ctx.io.out("Restart " + names + " to load REWA.\n");
    } else {
      ctx.io.out("Open " + names + ". REWA is already set up.\n");
    }
    if (selected.some(agent => agent.id === "aider")) ctx.io.out("Start Aider with aider --read AGENTS.md.\n");
    ctx.io.out("\nTry asking your agent:\n" + firstTask + "\n");
    return 0;
  } finally {
    prompt.close();
  }
}

export const setupCommand: CommandSpec = {
  name: "setup",
  summary: "add or remove REWA agent configuration",
  usesLlm: false,
  flags: [
    { name: "agent", kind: "string", value: "<id|all>", description: "Adapter ID. Use all with --dry-run or --uninstall." },
    { name: "dry-run", kind: "boolean", description: "Print the proposed changes without writing any files." },
    { name: "hook-suite", kind: "string", value: "<date|escape>", description: "Opt in to project hooks for a trusted Go port in port/." },
    { name: "uninstall", kind: "boolean", description: "Remove only files and entries managed by REWA setup." },
  ],
  examples: ["setup", "setup --agent all --dry-run", "setup --uninstall"],
  async run(flags, ctx) {
    if (Object.keys(flags).length === 0) return guidedSetup(ctx);
    const dryRun = flags["dry-run"] === true;
    const uninstall = flags.uninstall === true;
    const id = flags.agent === undefined && uninstall ? "all" : flags.agent;
    if (typeof id !== "string" || (id !== "all" && !agents.some(a => a.id === id))) {
      throw new CliStop(2, "Choose --agent from " + agents.map(a => a.id).join(", ") + ", or all.", true);
    }
    if (id === "all" && !dryRun && !uninstall) {
      throw new CliStop(2, "Choose the agent to install. Use --agent all --dry-run to preview every adapter.", true);
    }
    const candidates = uninstall ? [] : agents.filter(agent => id === "all" || id === agent.id);
    const supported = candidates.filter(agent => agent.available !== false);
    if (id !== "all" && candidates.length && !supported.length) throw new CliStop(2, "This adapter is unavailable.", true);
    const setupCtx = context(ctx);
    const hookSuite = flags["hook-suite"];
    if (hookSuite !== undefined && (uninstall || !supportsHooks(id) || (hookSuite !== "date" && hookSuite !== "escape"))) {
      throw new CliStop(2, "Choose a supported hook client and --hook-suite date or escape.", true);
    }
    const targets = supported.flatMap(agent => targetsFor(agent, setupCtx));
    if (supportsHooks(id) && (hookSuite === "date" || hookSuite === "escape")) targets.push(...hookTargets(setupCtx, id, hookSuite).map(target => ({ ...target, projectRoot: setupCtx.cwd })));
    const result = setup({ context: setupCtx, dryRun, uninstall, agent: id, targets });
    for (const line of result.lines) ctx.io.out(line + "\n");
    for (const agent of candidates.filter(agent => agent.available === false)) ctx.io.out("  " + agent.id + " unavailable\n");
    if (!result.lines.length && uninstall) ctx.io.out("No managed entries to remove.\n");
    return result.failed ? 1 : 0;
  },
};

function version(command: string, args: string[], ctx: SetupContext, env = ctx.env): string | undefined {
  const r = spawnSync(command, args, { cwd: ctx.home, env, encoding: "utf8", timeout: 5000, windowsHide: true });
  return r.status === 0 ? r.stdout.trim() || undefined : undefined;
}

const Install = {
  win32: ["winget install OpenJS.NodeJS.LTS", "winget install GoLang.Go", "winget install Rustlang.Rustup"],
  darwin: ["brew install node", "brew install go", "brew install rustup && rustup default stable"],
  linux: ["Install Node.js 22+ from https://nodejs.org/en/download", "Install Go from https://go.dev/doc/install", "Install Cargo from https://rust-lang.org/tools/install/"],
};

export const doctorCommand: CommandSpec = {
  name: "doctor",
  summary: "check Node, Go and Cargo and print installation guidance",
  usesLlm: false,
  flags: [],
  examples: ["doctor"],
  async run(_flags, ctx) {
    const setupCtx = context(ctx);
    const env = withLocalPaths(setupCtx);
    const nodeMajor = Number(process.versions.node.split(".")[0]);
    const results = [nodeMajor >= 22 ? process.version : undefined, version("go", ["version"], setupCtx, env), version("cargo", ["--version"], setupCtx, env)];
    const suggestions = setupCtx.platform === "win32" ? Install.win32 : setupCtx.platform === "darwin" ? Install.darwin : Install.linux;
    for (const [i, tool] of ["Node.js", "Go", "Cargo"].entries()) {
      ctx.io.out(tool + "  " + (results[i] ?? "missing or unsupported. " + suggestions[i]) + "\n");
    }
    return results.every(Boolean) ? 0 : 3;
  },
};

interface ReviewResult {
  decision: string;
  reason?: string;
  verified?: boolean;
  receipt?: string;
  witness?: unknown;
  sequence?: unknown;
  regression?: string;
  regressionCheck?: string;
}

export const demoCommand: CommandSpec = {
  name: "demo",
  summary: "catch a bundled port bug, run a native regression test and replay a passing receipt",
  usesLlm: false,
  flags: [{ name: "runs-dir", kind: "path", value: "<directory>", description: "Output for receipts. Default: runs/ in the current directory." }],
  examples: ["demo"],
  async run(flags, ctx) {
    const setupCtx = context(ctx);
    const env = withLocalPaths(setupCtx);
    if (!version("go", ["version"], setupCtx, env)) {
      ctx.io.err("Go is needed for the bundled native review. Run rewa doctor for installation guidance.\n");
      return 3;
    }
    const cli = fileURLToPath(new URL("../rewa-cli.js", import.meta.url));
    const runs = resolve(ctx.cwd, typeof flags["runs-dir"] === "string" ? flags["runs-dir"] : "runs");
    function review(example: string, verify?: string): ReviewResult {
      const argv = [cli, "review", "--suite", "escape", "--example", example, "--runs-dir", runs, "--json"];
      if (verify) argv.push("--verify", verify);
      const result = spawnSync(process.execPath, argv, { cwd: ctx.cwd, env, encoding: "utf8", timeout: 120000, windowsHide: true });
      if (result.error || !result.stdout) throw new Error(result.stderr || result.error?.message || "review produced no output");
      const observation = JSON.parse(result.stdout) as ReviewResult;
      if (result.status !== (observation.decision === "passed" ? 0 : observation.decision === "failed" ? 1 : 3)) {
        throw new Error(observation.reason ?? "unexpected review exit code");
      }
      return observation;
    }
    const bad = review("bad");
    if (bad.decision !== "failed" || (!bad.witness && !bad.sequence) || !bad.regression) {
      ctx.io.err("The bundled incorrect port did not produce a native regression. " + (bad.reason ?? "") + "\n");
      return 1;
    }
    ctx.io.out("Incorrect port FAILED\n");
    ctx.io.out("Witness " + JSON.stringify(bad.witness ?? bad.sequence) + "\n");
    ctx.io.out("Native regression " + bad.regression + " (" + bad.regressionCheck + ")\n");
    const good = review("good");
    if (good.decision !== "passed" || !good.receipt) {
      ctx.io.err("The bundled corrected port failed to produce a passing receipt. " + (good.reason ?? "") + "\n");
      return 1;
    }
    const verified = review("good", good.receipt);
    if (verified.decision !== "passed" || !verified.verified) {
      ctx.io.err("Receipt replay failed. " + (verified.reason ?? "") + "\n");
      return 1;
    }
    ctx.io.out("Corrected port PASSED and independently replayed\nReceipt " + good.receipt + "\n");
    return 0;
  },
};
