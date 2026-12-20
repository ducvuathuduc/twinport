import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { CommandContext, CommandSpec } from "../toolkit-cli/command.js";
import { CliStop } from "../toolkit-cli/shared.js";
import { agents, type AgentAdapter } from "./catalog.js";
import { setup, type SetupContext, type Target } from "./installer.js";
import { mcpLaunch } from "./launch.js";

function context(ctx: CommandContext): SetupContext {
  const home = process.platform === "win32" ? ctx.env.USERPROFILE || ctx.env.HOME : ctx.env.HOME;
  return { home: resolve(home || homedir()), env: ctx.env, cwd: ctx.cwd, platform: process.platform };
}

const skillFile = fileURLToPath(new URL("../../plugins/rewa-port/SKILL.md", import.meta.url));
const instructions = () => "\n<!-- REWA setup start -->\n"
  + readFileSync(skillFile, "utf8").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim()
  + "\n<!-- REWA setup end -->\n";

function targetsFor(agent: AgentAdapter, ctx: SetupContext): Target[] {
  const file = resolve(agent.file(ctx));
  const id = agent.id;
  if (agent.format === "instructions") return [{ id, file, kind: "text", text: instructions() }];
  const path = [...(agent.keyPath ?? agent.key?.split(".") ?? []), "rewa"];
  const launch = mcpLaunch(ctx.env);
  const value = agent.server?.(launch) ?? launch;
  const targets: Target[] = [{ id, file, kind: "config", path, value, format: agent.format }];
  if (agent.skill) targets.push({
    id, file: resolve(agent.skill(ctx)), kind: "text", text: readFileSync(skillFile, "utf8"), standalone: true,
  });
  return targets;
}

export const setupCommand: CommandSpec = {
  name: "setup",
  summary: "add or remove REWA agent configuration",
  usesLlm: false,
  flags: [
    { name: "agent", kind: "string", value: "<id|all>", description: "Adapter ID. Use all with --dry-run or --uninstall." },
    { name: "dry-run", kind: "boolean", description: "Print the proposed changes without writing any files." },
    { name: "uninstall", kind: "boolean", description: "Remove only files and entries managed by REWA setup." },
  ],
  examples: ["setup --agent all --dry-run", "setup --agent codex", "setup --uninstall"],
  async run(flags, ctx) {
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
    const result = setup({ context: setupCtx, dryRun, uninstall, agent: id, targets: supported.flatMap(agent => targetsFor(agent, setupCtx)) });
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

function withLocalPaths(ctx: SetupContext) {
  const folders = [join(ctx.home, ".local", "go", "bin"), join(ctx.home, ".cargo", "bin")].filter(existsSync);
  if (!folders.length) return ctx.env;
  const inherited = Object.entries(ctx.env).find(([key]) => key.toLowerCase() === "path")?.[1] ?? "";
  const env = Object.fromEntries(Object.entries(ctx.env).filter(([key]) => key.toLowerCase() !== "path"));
  env.PATH = [...folders, inherited].join(delimiter);
  return env;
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
