#!/usr/bin/env node
// REWA entry: the same dispatcher as `twinport` with the REWA commands added.
import { REWA } from "./product.js";
import { REWA_COMMANDS, runMain } from "./toolkit-cli.js";
import { demoCommand, doctorCommand, setupCommand } from "./setup/commands.js";

if (process.argv[2] === "mcp") {
  const { main } = await import("./mcp/main.js");
  process.exitCode = await main(process.argv.slice(3));
} else {
  runMain(REWA, [demoCommand, doctorCommand, setupCommand, ...REWA_COMMANDS]);
}
