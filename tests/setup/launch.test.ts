import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { mcpLaunch } from "../../src/setup/launch.js";

test("npm cache setup records a release tarball instead of a temporary binary path", () => {
  const root = mkdtempSync(join(tmpdir(), "rewa-npx-"));
  try {
    const cache = join(root, "_npx", "abc");
    const installed = join(cache, "node_modules", "rewa-mcp");
    const cli = join(root, "npm-cli.js");
    const original = "https://github.com/ducvuathuduc/twinport/releases/download/v1.2.3/rewa-1.2.3.tgz";
    mkdirSync(installed, { recursive: true });
    writeFileSync(cli, "");
    const lock = join(cache, "package-lock.json");
    const write = (url: string) => writeFileSync(lock, JSON.stringify({
      packages: { "node_modules/rewa-mcp": { resolved: url } },
    }));
    write(original);
    const launch = mcpLaunch({ npm_execpath: cli }, installed);
    expect(launch).toEqual({
      command: process.execPath, args: [cli, "exec", "--yes", "--ignore-scripts", "--package=" + original, "--", "rewa-mcp"],
    });
    write("file:../a folder/rewa.tgz");
    expect(mcpLaunch({ npm_execpath: cli }, installed).args).toContain("--package=" + join(root, "_npx", "a folder", "rewa.tgz"));
    write("https://example.com/rewa.tgz?token=private");
    expect(() => mcpLaunch({ npm_execpath: cli }, installed)).toThrow("cannot identify");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("npx rewa-agents setup pins the public package and ignores unrelated cached packages", () => {
  const root = mkdtempSync(join(tmpdir(), "rewa-registry-"));
  try {
    const cache = join(root, "_npx", "abc");
    const installed = join(cache, "node_modules", "rewa-agents");
    const cli = join(root, "npm-cli.js");
    mkdirSync(installed, { recursive: true });
    writeFileSync(cli, "");
    const lock = join(cache, "package-lock.json");
    function write(url: string) {
      writeFileSync(lock, JSON.stringify({packages:{
        "node_modules/rewa-agents": {resolved:url, version:"0.2.0-beta.1"},
        "node_modules/rewa-mcp": {resolved:"https://registry.npmjs.org/rewa-mcp/-/rewa-mcp-0.1.0.tgz"},
      }}));
    }
    write("https://registry.npmjs.org/rewa-agents/-/rewa-agents-0.2.0-beta.1.tgz");
    expect(mcpLaunch({npm_execpath:cli},installed).args).toEqual([
      cli,"exec","--yes","--ignore-scripts","--package=rewa-agents@0.2.0-beta.1","--","rewa-mcp",
    ]);
    write("https://registry.npmjs.org/rewa-agents/-/rewa-agents-0.1.0.tgz");
    expect(() => mcpLaunch({npm_execpath:cli},installed)).toThrow();
    write("https://example.com/rewa-agents/-/rewa-agents-0.2.0-beta.1.tgz");
    expect(() => mcpLaunch({npm_execpath:cli},installed)).toThrow();
  } finally {
    rmSync(root,{recursive:true,force:true});
  }
});
