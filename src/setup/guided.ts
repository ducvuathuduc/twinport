import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";
import { createInterface } from "node:readline/promises";
import type { AgentAdapter } from "./catalog.js";
import type { SetupContext } from "./installer.js";

export interface SetupPrompt {
  question(message: string): Promise<string | undefined>;
  close(): void;
}

export const firstTask = "Use REWA to rewrite [the file or feature] in [the target language or version]. Check that the old and new behavior agree, keep the best verified result, and tell me what you checked.";

export function terminalPrompt(): SetupPrompt | undefined {
  if (!process.stdin.isTTY || !process.stdout.isTTY || !process.stderr.isTTY) return;
  const abort = new AbortController();
  const rl = createInterface({ input: process.stdin, output: process.stderr, terminal: true });
  rl.once("SIGINT", () => abort.abort());
  rl.once("close", () => abort.abort());
  return {
    async question(message) {
      try { return await rl.question(message, { signal: abort.signal }); }
      catch (error) {
        if (abort.signal.aborted) return undefined;
        throw error;
      }
    },
    close: () => rl.close(),
  };
}

function detected(agent: AgentAdapter, ctx: SetupContext): boolean {
  if (agent.scope === "user" && existsSync(agent.file(ctx))) return true;
  if (!agent.detection) return false;
  const path = Object.entries(ctx.env).find(([key]) => key.toLowerCase() === "path")?.[1] ?? "";
  const extensions = ctx.platform === "win32" ? (ctx.env.PATHEXT ?? ".exe;.cmd;.bat").split(";") : [""];
  return path.split(delimiter).filter(Boolean).some(directory => {
    const base = join(directory.replace(/^"|"$/g, ""), agent.detection!);
    return extensions.some(extension => existsSync(base + extension));
  });
}

export async function chooseAgents(
  adapters: readonly AgentAdapter[],
  ctx: SetupContext,
  out: (line: string) => void,
  prompt: SetupPrompt,
): Promise<AgentAdapter[] | undefined> {
  const available = adapters.filter(agent => agent.available !== false);
  const choices = available.map(agent => ({ agent, detected: detected(agent, ctx) }));
  choices.sort((a, b) => Number(b.detected) - Number(a.detected));
  const defaults = choices.filter(choice => choice.detected).map(choice => choice.agent);
  out("Choose the coding agents that should use REWA.\n");
  for (const [index, choice] of choices.entries()) {
    out("  " + (index + 1) + ". " + choice.agent.name + " (" + choice.agent.id + ")" + (choice.detected ? " · detected" : "") + "\n");
  }
  const help = defaults.length ? " numbers or names, Enter for detected, q to cancel" : " numbers or names, q to cancel";
  while (true) {
    const response = await prompt.question("Select agents (" + help.trimStart() + ") ");
    if (response === undefined || /^(q|quit|cancel)$/i.test(response.trim())) return;
    if (!response.trim() && defaults.length) return defaults;
    const requested = response.trim().toLowerCase().split(/[\s,]+/).filter(Boolean);
    const selection = requested.map(item => /^\d+$/.test(item)
      ? choices[Number(item) - 1]?.agent
      : choices.find(choice => choice.agent.id === item)?.agent);
    if (selection.length && selection.every((agent): agent is AgentAdapter => agent !== undefined)) return [...new Set(selection)];
    out("Enter a listed number or agent ID. Separate several with commas.\n");
  }
}
