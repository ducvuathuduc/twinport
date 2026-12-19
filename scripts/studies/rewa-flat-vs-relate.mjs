// Task 4.3: run `graph next --caller format` on the Relate and flat backends and
// print one line per backend (answer bytes, canonical items bytes, sha256, wall ms).
// Exits 1 on any difference.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const CLI = join(ROOT, "dist", "rewa-cli.js");

if (!existsSync(CLI)) {
  console.error(`missing ${CLI}; run npm run build first`);
  process.exit(1);
}

let canonicalJson;
try {
  ({ canonicalJson } = await import(pathToFileURL(join(ROOT, "dist", "rewa", "canonical.js")).href));
} catch (e) {
  console.error(`cannot load ${join(ROOT, "dist", "rewa", "canonical.js")}; run npm run build first: ${e.message}`);
  process.exit(1);
}

const sha256 = (text) => createHash("sha256").update(text, "utf8").digest("hex");

function ask(backend) {
  const t0 = Date.now();
  const r = spawnSync(
    process.execPath,
    [CLI, "graph", "next", "--caller", "format", "--backend", backend, "--json"],
    { cwd: ROOT, encoding: "utf8", timeout: 120_000 },
  );
  const ms = Date.now() - t0;
  if (r.error !== undefined) {
    console.error(`backend ${backend}: ${r.error.message}`);
    process.exit(1);
  }
  if (r.status !== 0) {
    console.error(`backend ${backend}: exit ${r.status}: ${r.stderr.trim()}`);
    process.exit(1);
  }
  let answer;
  try {
    answer = JSON.parse(r.stdout);
  } catch (e) {
    console.error(`backend ${backend}: stdout is not one JSON document: ${e.message}`);
    process.exit(1);
  }
  if (answer.backend !== backend) {
    console.error(`backend ${backend}: the CLI answered from ${answer.backend}${answer.note === undefined ? "" : ` (${answer.note})`}`);
    process.exit(1);
  }
  const items = canonicalJson(answer.items);
  console.log(
    `${backend}  json ${Buffer.byteLength(r.stdout, "utf8")} B  items ${Buffer.byteLength(items, "utf8")} B  sha256 ${sha256(items)}  ${ms} ms`,
  );
  return { items, passed: JSON.stringify(answer.passed), callerGap: JSON.stringify(answer.callerGap) };
}

const relate = ask("relate");
const flat = ask("flat");
let ok = true;
for (const key of ["items", "passed", "callerGap"]) {
  if (relate[key] !== flat[key]) {
    console.error(`difference in ${key}`);
    ok = false;
  }
}
process.exit(ok ? 0 : 1);
