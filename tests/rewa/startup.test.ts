import { spawnSync } from "node:child_process";
import { expect, test } from "vitest";

test("agent discovery does not eagerly load the TypeScript compiler", () => {
  const probe = `
    import { createRequire } from "node:module";
    await import("./src/toolkit-cli.ts");
    await import("./src/mcp/server.ts");
    const req = createRequire(import.meta.url);
    console.log(Boolean(req.cache[req.resolve("typescript")]));
  `;
  const result = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", probe], { encoding: "utf8" });
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout.trim()).toBe("false");
});
