#!/usr/bin/env node
// Windows npm shims pass the target's filename to node. Keep a distinct
// basename so the shared server reports the correct name during initialize.
import { main } from "./main.js";

try {
  const code = await main(process.argv.slice(2));
  if (code !== 0) process.exitCode = code;
} catch (error) {
  process.stderr.write("rewa-mcp: " + (error instanceof Error ? error.message : String(error)) + "\n");
  process.exitCode = 1;
}
