import { spawnSync } from "node:child_process";
import { lstatSync, mkdtempSync, realpathSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { CommandSpec } from "../toolkit-cli/command.js";
import { CliStop } from "../toolkit-cli/shared.js";
import { rewaLaunch, withLocalPaths } from "./launch.js";
import type { SetupContext, Target } from "./installer.js";

const CLIENTS = ["claude-code", "codex", "cursor", "gemini-cli", "kiro"] as const;
type Client = (typeof CLIENTS)[number];
type Event = "post-edit" | "stop";
type Suite = "date" | "escape";
type Review = { decision: string; receipt?: string; verified?: boolean; reason?: string };
type Reviewer = (extra: string[]) => Review;
const clients: readonly string[] = CLIENTS;
export const supportsHooks = (client: string): client is Client => clients.includes(client);

function launcher(ctx: SetupContext, client: Client, suite: Suite, event: Event) {
  const launch = rewaLaunch(ctx.env);
  const args = [...launch.args];
  args.push("hook", "--client", client, "--event", event, "--suite", suite, "--project", ctx.cwd);
  return { command: launch.command, args };
}

function shellCommand(launch: { command: string; args: string[] }) {
  // One fixed shell expression works in cmd and POSIX shells. Encode the literal
  // argv so paths from setup cannot become shell syntax.
  const data = Buffer.from(JSON.stringify(launch), "utf8").toString("base64");
  const program = "const p=JSON.parse(Buffer.from('" + data
    + "','base64')); const r=require('node:child_process').spawnSync(p.command,p.args,{stdio:'inherit'}); process.exitCode=r.status===null?1:r.status";
  return 'node -e "' + program + '"';
}

const writeMatcher = "Write|Edit|MultiEdit|apply_patch";
export function hookTargets(ctx: SetupContext, client: Client, suite: Suite): Target[] {
  const id = client;
  const afterLaunch = launcher(ctx, client, suite, "post-edit");
  const stopLaunch = launcher(ctx, client, suite, "stop");
  const after = shellCommand(afterLaunch);
  const stop = shellCommand(stopLaunch);
  const handler = (text: string, timeout: number) => ({ type: "command", command: text, timeout });
  if (client === "claude-code") {
    const file = join(ctx.cwd, ".claude", "settings.local.json");
    const value = {
      PostToolUse: [{ matcher: writeMatcher, hooks: [{ ...handler(after, 120), ...afterLaunch }] }],
      Stop: [{ hooks: [{ ...handler(stop, 210), ...stopLaunch }] }],
    };
    return [{ id, file, kind: "config", format: "json", path: ["hooks"], value }];
  }
  const groups = {
    PostToolUse: [{ matcher: writeMatcher, hooks: [handler(after, 120)] }],
    Stop: [{ hooks: [handler(stop, 210)] }],
  };
  if (client === "codex") {
    const file = join(ctx.cwd, ".codex", "hooks.json");
    return [{ id, file, kind: "config", format: "json", path: ["hooks"], value: groups }];
  }
  if (client === "gemini-cli") {
    const value = {
      AfterTool: [{ matcher: "write_file|replace|apply_patch", hooks: [handler(after, 120000)] }],
      AfterAgent: [{ hooks: [handler(stop, 210000)] }],
    };
    return [{ id, file: join(ctx.cwd, ".gemini", "settings.json"), kind: "config", format: "json", path: ["hooks"], value }];
  }
  if (client === "cursor") {
    const content = { version: 1, hooks: { afterFileEdit: [{ command: after, timeout: 120 }], stop: [{ command: stop, timeout: 210 }] } };
    return [{
      id, file: join(ctx.cwd, ".cursor", "hooks.json"), kind: "text", standalone: true, label: "REWA review hooks",
      text: JSON.stringify(content, null, 2) + "\n",
    }];
  }
  const content = {
    version: "v1",
    hooks: [
      { name: "REWA review after edit", trigger: "PostFileSave", timeout: 120, matcher: "(^|[/\\\\])port[/\\\\]", action: { type: "command", command: after } },
      { name: "REWA verify at turn end", trigger: "Stop", timeout: 210, action: { type: "command", command: stop } },
    ],
  };
  return [{
    id, file: join(ctx.cwd, ".kiro", "hooks", "rewa.json"), kind: "text", standalone: true, label: "REWA review hooks",
    text: JSON.stringify(content, null, 2) + "\n",
  }];
}

function inside(root: string, file: string) {
  const rel = relative(root, file);
  return !!rel && rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel);
}

function object(input: unknown): Record<string, unknown> {
  return input && typeof input === "object" && !Array.isArray(input) ? input as Record<string, unknown> : {};
}

function editedPort(payload: unknown, project: string): boolean {
  const input = object(payload);
  const params = object(input.tool_input);
  const candidate = join(project, "port");
  const cwd = typeof input.cwd === "string" && isAbsolute(input.cwd) && inside(project, input.cwd) ? input.cwd : project;
  const supplied = [input.file_path, input.filePath, input.path, params.file_path, params.filePath, params.path];
  for (const value of supplied) {
    if (typeof value === "string" && inside(candidate, resolve(cwd, value))) return true;
  }
  // Codex's apply_patch supplies a patch body rather than individual paths.
  const patch = typeof input.tool_input === "string" ? input.tool_input : params.patch ?? params.command;
  if (input.tool_name === "apply_patch" && typeof patch === "string") {
    for (const row of patch.matchAll(/^\*\*\* (?:Update|Add|Delete) File: (.+)$/mg)) {
      if (inside(candidate, resolve(cwd, row[1].trim()))) return true;
    }
  }
  return false;
}

export function checkHook(event: Event, payload: unknown, project: string, reviewer: Reviewer): string | undefined {
  if (event === "post-edit" && !editedPort(payload, project)) return;
  const review = reviewer(event === "post-edit" ? ["--budget", "12", "--sessions", "3", "--random-calls", "0", "--shrink-runs", "0"] : ["--schedule", "full"]);
  const message = "REWA " + review.decision + ". " + (review.reason ? review.reason.slice(0, 300) + " " : "") + "Review port/ before ending this turn.";
  if (review.decision !== "passed") return message;
  if (event === "post-edit") return;
  if (!review.receipt) return "REWA reported a pass without a receipt. Run a new review of port/.";
  const replay = reviewer(["--schedule", "full", "--verify", review.receipt]);
  if (replay.decision !== "passed" || replay.verified !== true) return "REWA receipt did not replay successfully. Review port/ again.";
}

export function hookOutput(client: Client, event: Event, reason: string): string {
  if (client === "kiro") return reason;
  if (client === "cursor") return event === "stop" ? JSON.stringify({ followup_message: reason }) : reason;
  if (event === "stop") return JSON.stringify({ decision: client === "gemini-cli" ? "deny" : "block", reason });
  return JSON.stringify({
    hookSpecificOutput: { hookEventName: client === "gemini-cli" ? "AfterTool" : "PostToolUse", additionalContext: reason },
  });
}

async function stdinPayload(): Promise<unknown> {
  if (process.stdin.isTTY) return {};
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += bytes.byteLength;
    if (size > 2 * 1024 * 1024) return {};
    chunks.push(bytes);
  }
  if (!size) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { return {}; }
}

export const hookCommand: CommandSpec = {
  name: "hook",
  summary: "run the opted-in agent hook for a project port",
  usesLlm: false,
  flags: [
    { name: "project", kind: "dir", value: "<directory>", required: true, description: "Project root selected at setup." },
    { name: "client", kind: "string", value: "<agent>", required: true, description: "Client hook protocol." },
    { name: "event", kind: "string", value: "<post-edit|stop>", required: true, description: "Client event." },
    { name: "suite", kind: "string", value: "<date|escape>", required: true, description: "Bundled source oracle." },
  ],
  examples: ["hook --project . --client codex --event stop --suite escape"],
  async run(flags, ctx) {
    const client = String(flags.client), suite = flags.suite, event = flags.event;
    if (!supportsHooks(client) || (suite !== "date" && suite !== "escape") || (event !== "post-edit" && event !== "stop")) {
      throw new CliStop(2, "invalid hook client, suite, or event");
    }
    const project = realpathSync(String(flags.project));
    const candidate = join(project, "port");
    const input = await stdinPayload();
    // Kiro applies the port path matcher before invoking this event.
    const payload = client === "kiro" && event === "post-edit" ? { file_path: "port/_changed" } : input;
    const feedback = (reason?: string) => {
      if (reason && client === "cursor" && event === "post-edit") ctx.io.err(reason + "\n");
      else if (reason) ctx.io.out(hookOutput(client, event, reason) + "\n");
      else if (client !== "kiro") ctx.io.out("{}\n");
      return 0;
    };
    if (event === "post-edit" && !editedPort(payload, project)) return feedback();
    if (client === "cursor" && event === "stop" && object(payload).status === "aborted") return feedback();
    let stats;
    try { stats = lstatSync(candidate); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      return feedback("REWA needs a Go candidate in port/ before ending this turn.");
    }
    if (!stats.isDirectory() || stats.isSymbolicLink()) {
      const reason = "REWA cannot review port/. Use a regular candidate directory inside the project.";
      return feedback(reason);
    }
    const cli = fileURLToPath(new URL("../rewa-cli.js", import.meta.url));
    const env = withLocalPaths({ home: homedir(), env: ctx.env });
    const base = [cli, "review", "--suite", suite, "--candidate", candidate, "--runs-dir", mkdtempSync(join(tmpdir(), "rewa-hook-")), "--json"];
    const reason = checkHook(event, payload, project, (extra) => {
      const result = spawnSync(process.execPath, [...base, ...extra], { cwd: project, env, encoding: "utf8", timeout: 95000, windowsHide: true });
      try {
        const review = JSON.parse(result.stdout) as Review;
        if (result.status === 0 && review.decision === "passed") return review;
        if (result.status === 1 && review.decision === "failed") return review;
        return { decision: "incomplete", reason: review.reason };
      } catch {
        return { decision: "incomplete", reason: "The review did not finish. Run rewa doctor and retry." };
      }
    });
    return feedback(reason);
  },
};
