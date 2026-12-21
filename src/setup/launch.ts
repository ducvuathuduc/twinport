import { existsSync, readFileSync } from "node:fs";
import { basename, delimiter, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export type Launch = { command: string; args: string[] };

/** Use the installed distribution directly, except when running from an evictable npm exec cache. */
export function mcpLaunch(
  env: NodeJS.ProcessEnv,
  packageDir = fileURLToPath(new URL("../../", import.meta.url)),
): Launch {
  const installed = resolve(packageDir);
  const modules = dirname(installed);
  const cacheEntry = dirname(modules);
  const npm = env.npm_execpath;
  if (basename(dirname(cacheEntry)) !== "_npx" || basename(modules) !== "node_modules") {
    return { command: process.execPath, args: [join(installed, "dist", "mcp", "rewa-mcp.js")] };
  }
  if (!npm || !isAbsolute(npm) || !/^(npm|npx)-cli\.js$/i.test(basename(npm)) || !existsSync(npm)) {
    throw new Error("npm cache install requires npm exec to configure a portable launch. Run setup through npx or a persistent install.");
  }
  const lock = JSON.parse(readFileSync(join(cacheEntry, "package-lock.json"), "utf8"));
  const name = basename(installed);
  const entry = lock.packages?.["node_modules/" + name];
  const locked: unknown = entry?.resolved;
  const version: unknown = entry?.version;
  let spec: string;
  if (typeof locked === "string" && locked.startsWith("file:") && locked.endsWith(".tgz")) {
    spec = resolve(cacheEntry, locked.slice("file:".length));
  } else if ((name === "rewa-agents" || name === "rewa-mcp") &&
      typeof version === "string" && /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version) &&
      locked === "https://registry.npmjs.org/" + name + "/-/" + name + "-" + version + ".tgz") {
    spec = name + "@" + version;
  } else if (typeof locked === "string" && /^https:\/\/github\.com\/ducvuathuduc\/twinport\/releases\/download\/[^/?#]+\/[^/?#]+\.tgz$/i.test(locked)) {
    spec = locked;
  } else {
    throw new Error("cannot identify the cached REWA tarball. Run setup from a persistent install.");
  }
  return { command: process.execPath, args: [join(dirname(npm), "npm-cli.js"), "exec", "--yes", "--ignore-scripts", "--package=" + spec, "--", "rewa-mcp"] };
}

export function rewaLaunch(env: NodeJS.ProcessEnv): Launch {
  const launch = mcpLaunch(env);
  const args = launch.args.at(-1) === "rewa-mcp"
    ? [...launch.args.slice(0, -1), "rewa"]
    : [fileURLToPath(new URL("../rewa-cli.js", import.meta.url))];
  return { command: launch.command, args };
}

export function withLocalPaths(ctx: { home: string; env: NodeJS.ProcessEnv }): NodeJS.ProcessEnv {
  const folders = [join(ctx.home, ".local", "go", "bin"), join(ctx.home, ".cargo", "bin")].filter(existsSync);
  if (!folders.length) return ctx.env;
  const inherited = Object.entries(ctx.env).find(([key]) => key.toLowerCase() === "path")?.[1] ?? "";
  const env = Object.fromEntries(Object.entries(ctx.env).filter(([key]) => key.toLowerCase() !== "path"));
  env.PATH = [...folders, inherited].join(delimiter);
  return env;
}