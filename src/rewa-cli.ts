#!/usr/bin/env node
// REWA entry: the same dispatcher as `twinport` with the REWA commands added.
import { REWA } from "./product.js";
import { runUpstreamCli } from "./rewa/upstream/engine.js";
import { REWA_COMMANDS, runMain } from "./toolkit-cli.js";

if (process.argv[2] === "mcp") {
  const { main } = await import("./mcp/main.js");
  process.exitCode = await main(process.argv.slice(3));
} else {
  const upstream = runUpstreamCli(process.argv.slice(2));
  if (upstream === undefined) runMain(REWA, REWA_COMMANDS);
  else process.exitCode = upstream;
}
