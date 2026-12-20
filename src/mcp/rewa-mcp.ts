#!/usr/bin/env node
// Windows npm shims pass the target's filename to node. Keep a distinct
// basename so the shared server reports the correct name during initialize.
import { main } from "./main.js";
import { REWA_COMMANDS } from "../toolkit-cli.js";

try {
  // npx <tarball> picks the bin matching the package name, rewa-mcp.
  const command = process.argv[2];
  if (command && REWA_COMMANDS.some(spec => spec.name.split(" ")[0] === command)) {
    await import("../rewa-cli.js");
  } else {
    const code = await main(process.argv.slice(2));
    if (code !== 0) process.exitCode = code;
  }
} catch (error) {
  process.stderr.write("rewa-mcp: " + (error instanceof Error ? error.message : String(error)) + "\n");
  process.exitCode = 1;
}
