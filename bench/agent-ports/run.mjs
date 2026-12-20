// Offline replay of first submissions. Run only these reviewed sources on a trusted host.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { decode, encode, rustDriver } from "../../dist/rewa/escape-targets.js";

const require = createRequire(import.meta.url);
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
function pinned(path, hash) {
  const bytes = readFileSync(path);
  if (sha(bytes) !== hash) throw Error("Input digest mismatch: " + path);
  return bytes;
}
const local = path => new URL(path, import.meta.url);
const first = JSON.parse(pinned(local("agent-plan.json"), "bcf14d2caba8963b73c0d132cdb9b813397c1bcee25168390f32aa8ee9dbec52"));
const extra = JSON.parse(pinned(local("negotiator-plan.json"), "6340100d95cfaf23f523273647a767b927aced9d03244e2a861d8bd708ecea7d"));
const tasks = first.functionNames.map((name, i) => {
  const path = require.resolve(name);
  pinned(path, first.sha256[i]);
  const fn = require(path);
  function oracle(value) {
    if (name !== "range-parser") return fn(value);
    const ranges = fn(100, value, {combine:true});
    return typeof ranges === "number" ? String(ranges) :
      ranges.type + "=" + ranges.map(r => r.start + "-" + r.end).join(",");
  }
  return {name, oracle, examples:first.examples[i], blind:first.blind[i]};
});
const language = require.resolve("negotiator/lib/language");
const accept = require.resolve("negotiator/lib/accept");
const parser = createRequire(accept).resolve("content-type");
[accept, language, parser].forEach((p, i) => pinned(p, extra.sha256[i]));
if (createRequire(language).resolve("content-type") !== parser) throw Error("Parser resolution differs");
const preferred = require(language);
tasks.push({ ...extra, oracle: value => {
  try { return preferred(value, ["en","en-US","fr","fr-CA","vi","zh-Hant"]).join(","); }
  catch { return "!error"; }
}});

const format = JSON.parse(pinned(local("format-plan.json"), "247456ea9df0fb1d7ee5887ec2b76f37a55a2b1533337a4bd342eb7a9afcd403"));
const address = require.resolve("ipaddr.js");
pinned(address, format.sha256);
const { IPv6 } = require(address);
tasks.push({ ...format, oracle: value => {
  try { return IPv6.parse(value).toString(); }
  catch { return "!error"; }
}});

function score(dir, source, task) {
  const exe = join(dir, process.platform === "win32" ? "probe.exe" : "probe");
  const env = { RUSTUP_AUTO_INSTALL:"0" };
  for (const key of ["PATH","HOME","USERPROFILE","SystemRoot","LOCALAPPDATA","APPDATA","TMP","TEMP","RUSTUP_HOME","RUSTUP_TOOLCHAIN","LIB","LIBPATH","INCLUDE","SDKROOT"]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  const options = { cwd:dir, encoding:"utf8", timeout:60000, windowsHide:true, env };
  writeFileSync(join(dir,"port.rs"), source);
  writeFileSync(join(dir,"main.rs"), rustDriver("port"));
  const build = spawnSync("rustc", ["--edition=2021","main.rs","-o",exe], options);
  if (build.status !== 0) return {status:build.error ? "infrastructure" : "build-failure", error:build.error?.message ?? build.stderr.slice(0,300)};
  const result = {};
  for (const group of ["examples","blind"]) {
    const inputs = task[group];
    const expected = inputs.map(task.oracle);
    const input = encode(inputs.map(value => ({value})));
    let previous;
    for (let run = 0; run < 2; run++) {
      const path = join(dir, group + run);
      const r = spawnSync(exe, [], {...options, input, env:{...env, REWA_OBSERVATIONS:path}});
      if (r.error) return {status:"infrastructure", error:r.error.message};
      if (r.status !== 0 || r.stdout || r.stderr) return {status:r.status ? "crash" : "unexpected-output", group};
      const got = decode(readFileSync(path,"utf8"), inputs.length)?.map(row => row[0]);
      if (!got) return {status:"incomplete",group};
      const differences = inputs.flatMap((value,i) => got[i] === expected[i] ? [] : [{value,expected:expected[i],actual:got[i]}]);
      const row = {calls:inputs.length, misses:differences.length, first:differences[0]};
      if (run && previous !== JSON.stringify(got)) return {status:"unstable",group};
      previous = JSON.stringify(got);
      result[group] = row;
    }
  }
  return {status:result.examples.misses || result.blind.misses ? "failed" : "passed", ...result};
}

const frozen = JSON.parse(readFileSync(local("submissions.json"), "utf8"));
for (const task of tasks) {
  for (const attempt of ["a","b"]) {
    const dir = mkdtempSync(join(tmpdir(),"rewa-probe-"));
    try {
      const name = attempt + "/" + task.name + ".rs";
      const source = pinned(local(name), frozen[name]);
      const row = score(dir, source, task);
      console.log(JSON.stringify({attempt,name:task.name,sha256:sha(source),...row}));
      if (row.status !== "passed") process.exitCode = 1;
    } catch (error) {
      console.log(JSON.stringify({attempt,name:task.name,status:"incomplete",reason:error.message}));
      process.exitCode = 1;
    } finally { rmSync(dir, {recursive:true,force:true,maxRetries:3}); }
  }
}
