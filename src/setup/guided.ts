import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";
import { createInterface } from "node:readline/promises";
import type { AgentAdapter } from "./catalog.js";
import type { SetupContext } from "./installer.js";

export interface SetupPrompt {
  question(message: string): Promise<string | undefined>;
  close(): void;
}

// Monochrome version of the RW mark for UTF-8 terminals.
export const setupMark = [
  "███████████▄",
  "██   ▌ ▌   █▌   REWA",
  "███████████▀    Rewrite Anything",
  "██ ▀█▄█▄█▀",
  "██  ▀▀ ▀▀",
].join("\n");

export const firstTask = "Use REWA to port [file] to [language] and check that it behaves the same.";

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
  const show = (count: number) => {
    for (const [index, choice] of choices.slice(0, count).entries()) {
      out("  " + (index + 1) + ". " + choice.agent.name + " (" + choice.agent.id + ")" + (choice.detected ? " · detected" : "") + "\n");
    }
  };
  out("\n" + setupMark + "\n\n");
  out("Choose the agents that should use REWA.\n");
  let expanded = defaults.length === 0 || defaults.length === choices.length;
  show(expanded ? choices.length : defaults.length);
  while (true) {
    const options = ["numbers or IDs"];
    if (defaults.length) options.push("Enter for detected");
    if (!expanded) options.push("more for all");
    options.push("q to cancel");
    const response = await prompt.question("Select agents (" + options.join(", ") + ") ");
    if (response === undefined || /^(q|quit|cancel)$/i.test(response.trim())) return;
    if (response.trim().toLowerCase() === "more") {
      expanded = true;
      show(choices.length);
      continue;
    }
    if (!response.trim() && defaults.length) return defaults;
    const requested = response.trim().toLowerCase().split(/[\s,]+/).filter(Boolean);
    const selection = requested.map(item => /^\d+$/.test(item)
      ? choices[Number(item) - 1]?.agent
      : choices.find(choice => choice.agent.id === item)?.agent);
    if (selection.length && selection.every((agent): agent is AgentAdapter => agent !== undefined)) return [...new Set(selection)];
    out("Enter a listed number or agent ID. Separate several with commas.\n");
  }
}
