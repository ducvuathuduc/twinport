import { spawnSync } from "node:child_process";
import { expect, test } from "vitest";

function entry(...args: string[]) {
  return spawnSync(process.execPath, ["--import", "tsx", "src/mcp/rewa-mcp.ts", ...args], {
    encoding: "utf8", timeout: 30000, windowsHide: true,
  });
}

test("the npm-selected entry dispatches explicit REWA commands", () => {
  const result = entry("review", "--help");
  expect(result.stderr).not.toMatch(/unknown option/);
  expect(result.status).toBe(0);
  expect(result.stdout).toContain("rewa review");
  const demo = entry("demo", "--help");
  expect(demo.status).toBe(0);
  expect(demo.stdout).toContain("rewa demo");
});

test("MCP flags still select the stdio server", () => {
  const result = entry("--help");
  expect(result.status).toBe(0);
  expect(result.stderr + result.stdout).toContain("rewa-mcp [--approve]");
});
