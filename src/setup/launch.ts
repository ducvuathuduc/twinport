import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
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
  const locked: unknown = lock.packages?.["node_modules/rewa-mcp"]?.resolved;
  let spec: string;
  if (typeof locked === "string" && locked.startsWith("file:") && locked.endsWith(".tgz")) {
    spec = resolve(cacheEntry, locked.slice("file:".length));
  } else if (typeof locked === "string" && /^https:\/\/(?:github\.com\/ducvuathuduc\/twinport\/releases\/download\/[^/?#]+\/[^/?#]+\.tgz|registry\.npmjs\.org\/rewa-mcp\/-\/rewa-mcp-[^/?#]+\.tgz)$/i.test(locked)) {
    spec = locked;
  } else {
    throw new Error("cannot identify the cached REWA tarball. Run setup from a persistent install.");
  }
  return { command: process.execPath, args: [join(dirname(npm), "npm-cli.js"), "exec", "--yes", "--ignore-scripts", "--package=" + spec, "--", "rewa-mcp"] };
}
