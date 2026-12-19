// One-command local review. The portable folder needs only Node and Go.
import { existsSync } from "node:fs";
import { delimiter, dirname, join, resolve } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = dirname(fileURLToPath(import.meta.url));
const engine = join(root, "dist", "rewa", "review.js");
const args = process.argv.slice(2);
if (args[0] === "--help") {
  console.log("REWA · Rewrite Anything\nnode try.mjs    Run the sample and verify its repair\nnode try.mjs --setup    Preview agent setup without changing it\nnode try.mjs --charge [UNITS] [--bench]    Windows C# fixture\nnode try.mjs date|escape PORT [INPUT] [--verify RECEIPT]    Review trusted Go files as JSON");
  process.exit(0);
}
if (args[0] === "--setup") {
  const server = join(root,"dist","mcp","main.js");
  console.log("REWA · Rewrite Anything | setup preview only");
  console.log("Node",process.version,"| compiled review",existsSync(engine) ? "present" : "missing");
  console.log("Skill",join(root,"skills","rewa-review","SKILL.md"));
  if (!existsSync(server)) console.log("Portable CLI only. MCP requires the built source checkout and its dependencies.");
  else {
    console.log("Local MCP configuration for a trusted project. No changes made.");
    console.log(JSON.stringify({mcpServers:{rewa:{command:process.execPath,args:[server]}}},null,2));
    console.log("handoff previews code. review requires Go on PATH and explicit server startup with --approve.");
  }
  process.exit(0);
}
if (!existsSync(engine)) {
  console.error("Missing compiled review engine. Use the portable folder or build this checkout first.");
  process.exit(3);
}
if (spawnSync("go", ["version"], {env:{...process.env,GOTOOLCHAIN:"local",GOPROXY:"off"},windowsHide:true, timeout:5000}).status !== 0) {
  const bin = join(homedir(), ".local", "go", "bin");
  if (!existsSync(join(bin, process.platform === "win32" ? "go.exe" : "go"))) {
    console.error("Go 1.23+ is required on PATH. No review ran.");
    process.exit(3);
  }
  process.env.PATH = bin + delimiter + process.env.PATH;
}
const { review } = await import("./dist/rewa/review.js");
// Inside an installed package, keep receipts out of node_modules.
const runsDir = root.split(/[\\/]/).includes("node_modules") ? join(homedir(), ".rewa", "runs") : join(root, "runs");
if (args[0] === "--charge") {
  process.argv.splice(2,1);
  await import("./examples/recovered/run.mjs");
} else if (args.length) {
  let verify;
  if (args.length >= 4 && args.at(-2) === "--verify") {
    verify = args.pop();
    args.pop();
  }
  const [suite,candidate,input] = args;
  if (!["date","escape"].includes(suite) || !candidate || args.length > 3 || input === "--verify") {
    console.error("Use node try.mjs --help");
    process.exit(2);
  }
  const result = review({suite,candidate:resolve(candidate),input,verify:verify && resolve(verify),runsDir});
  console.log(JSON.stringify(result));
  process.exitCode = result.exitCode;
} else {
  const run = (name,verify) => review({suite:"escape", candidate:join(root,"review","escape",name), runsDir,verify});
  const bad = run("cache");
  if (!bad.regression || !bad.sequence?.confirmed || !bad.sequence.isolatedMatches || bad.failures || bad.exitCode !== 1) {
    console.error(bad.reason ?? "Could not reproduce the repeated-call sample.");
    process.exit(3);
  }
  console.log("REWA · Rewrite Anything   |   Lodash escape → Go\n");
  console.log("The original table matched all " + bad.checked + " rows. Calling the port twice exposed the bug.");
  console.log("Calls      " + bad.sequence.calls.map(c => JSON.stringify(c.value)).join(" → "));
  console.log("Expected   " + JSON.stringify(bad.sequence.expected[0]));
  console.log("Actual     " + JSON.stringify(bad.sequence.actual[0]));
  console.log("Go test    " + bad.regression + "   (" + bad.regressionCheck + ")");
  console.log("           Copy it into the Go package, then run: go test -count=1 -run '^TestREWASequence$' .");
  console.log("Schedule   " + bad.coverage.freshProcesses + " fresh processes, a warm stream of " + bad.coverage.warmCalls + " calls run twice, seed " + bad.coverage.seed);
  console.log("\nChecking the bundled repair with the faulty cache removed…");
  const good = run("good");
  if (good.exitCode !== 0) {
    console.error(good.reason ?? "Repair differs from the pinned source.");
    process.exit(good.exitCode);
  }
  const verified = run("good", good.receipt);
  if (verified.exitCode !== 0 || !verified.verified) {
    console.error(verified.reason ?? "Recheck failed.");
    process.exit(verified.exitCode || 3);
  }
  console.log("Verified   " + verified.checked + " table rows and " + verified.sequenceChecked + " ordered calls matched.");
  console.log("Receipt    " + verified.receipt);
  console.log("Scope      Only these string inputs and this caller. No project-wide approval.");
}
