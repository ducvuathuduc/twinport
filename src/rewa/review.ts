import { spawnSync } from "node:child_process";
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalDigest, canonicalJson, sha256Hex } from "./canonical.js";

const root = fileURLToPath(new URL("../../review/", import.meta.url));
const assets = ["contract.json", "oracle.cjs", "main.go"];
// Review source, inputs and runner changes before accepting a new digest.
const pins = {
  date: [
    "6a4deaa1f381bd3db41d7b9a03a821a995f01abe6b1545832b8ebe4b5415519b",
    "c7a41b5b7f8295c5d990de13ebd4833fd030600879bbf9462f74972da968985f",
    "6be01c23a8cc301ca47ad50e93e5789ed0d67568b349aada90ebbaa30c0edaf2",
  ],
  escape: [
    "6ffab0a86d668ef85d21d29d9b4d7d58b0feeb501a5442c9fcee3f89d676f166",
    "daf355fbddc1b9bc55b5e443a61734f4ff9b126b17962ad8176a3b3f73782fcf",
    "62c3f773920847f3ee4789258ca022cbf1321ea107ece7240598b014c3967b8c",
  ],
};
export type Suite = keyof typeof pins;
export interface ReviewOptions { suite: Suite; candidate: string; input?: string; challenge?: string; verify?: string; runsDir: string }
interface Sample { op: string; value: string; group?: string }
type Outcome = [string, string, string];

function loadSuite(suite: Suite) {
  if (suite !== "date" && suite !== "escape") throw Error("Choose date or escape.");
  const bytes = assets.map((name, i) => {
    const contents = readFileSync(join(root, suite, name));
    if (sha256Hex(contents) !== pins[suite][i]) throw Error("Untrusted " + name + ". Restore the pinned package.");
    return contents;
  });
  const contract: { cases: Sample[]; caller: string; source: string } = JSON.parse(bytes[0].toString());
  return { contract, runner: bytes[2], oracle: bytes[1] };
}

function snapshot(dir: string) {
  if (!lstatSync(dir).isDirectory()) throw Error("Expected a real candidate directory.");
  const files = readdirSync(dir).sort();
  if (!files.length || files.length > 32) throw Error("Supply 1 to 32 Go source files.");
  return files.map(name => {
    const path = join(dir, name);
    const stat = lstatSync(path);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > 131072 ||
        !/^[a-zA-Z][a-zA-Z0-9_]*\.go$/.test(name) || name.endsWith("_test.go"))
      throw Error("Use a flat directory of production .go files only. Check " + name);
    const bytes = readFileSync(path);
    const code = bytes.toString();
    if (!Buffer.from(code).equals(bytes) || /\/\/go:|\/\/line |\/\*line |\/\/\s*\+build/.test(code))
      throw Error("Unsupported directives or encoding in " + name);
    return { name, code };
  });
}

// Disposable copy, no shell, credential environment, module downloads or user Go
// configuration. The subprocess still has OS permissions of the current user.
function execute(cwd: string, command: string, args: string[], input = "", timeout = 10000) {
  const env: NodeJS.ProcessEnv = {
    TZ: "UTC", LANG: "C", CGO_ENABLED: "0", GOPROXY: "off", GOENV: "off", GOWORK: "off",
    GOTOOLCHAIN: "local", GOMAXPROCS: "2", GOSUMDB: "off",
  };
  for (const key of ["PATH","HOME","USERPROFILE","SystemRoot","LOCALAPPDATA","TEMP","TMP","TMPDIR","GOCACHE","GOROOT"])
    if (process.env[key]) env[key] = process.env[key];
  const r = spawnSync(command, args, { cwd, env, input, timeout, killSignal: "SIGKILL",
    windowsHide: true, encoding: "utf8", maxBuffer: 1024 * 1024 });
  if (r.error || r.status !== 0) {
    const detail = r.error?.message ?? r.stderr.slice(0, 500);
    throw Error((command === "go" ? "Go " + args[0] : "Runner") + " failed. " + detail);
  }
  return r.stdout;
}

function observations(text: string, count: number): Outcome[] {
  const rows = JSON.parse(text);
  if (!Array.isArray(rows) || rows.length !== count || !count ||
      !rows.every(row => Array.isArray(row) && row.length === 3 && row.every(x => typeof x === "string")))
    throw Error("Incomplete observations. Each case needs a return value, error class and message.");
  return rows;
}

// Reviewer-controlled cases are additive. A file can never remove a required row.
function challenges(file: string, suite: Suite): Sample[] {
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.size > 65536) throw Error("Expected a small JSON file of reviewer inputs.");
  const data = JSON.parse(new TextDecoder("utf-8", {fatal:true}).decode(readFileSync(file)).replace(/^\uFEFF/, ""));
  if (!Array.isArray(data) || !data.length || data.length > 256) throw Error("Supply 1 to 256 extra inputs.");
  return data.map((row, i) => {
    const { op, value } = row ?? {};
    const valid = typeof value === "string" && value.length <= 1024 && !/[\uD800-\uDFFF]/u.test(value) && Object.keys(row).length === 2 &&
      (suite === "escape" ? op === "escape" :
        op === "string" || (op === "format" && value === "invalid") ||
        (op === "float" && ["nan","inf","-inf"].includes(value)) ||
        (["format","datetime","float"].includes(op) &&
          /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/.test(value) && Number.isFinite(+value) &&
          (op !== "datetime" || (Number.isSafeInteger(+value) && Math.abs(+value) <= 8640000000000000))));
    if (!valid) throw Error("Unsupported reviewer input at row " + (i+1) + ". See review/README.md.");
    return {op, value, group:"reviewer"};
  });
}

function run(o: ReviewOptions, cwd: string) {
  const { suite, input, verify } = o;
  const { contract, runner, oracle } = loadSuite(suite);
  const cases = [...contract.cases];
  if (suite === "escape") cases.push({op:"escape", value:"'", group:"single character"});
  const privateRows = o.challenge === undefined ? [] : challenges(o.challenge, suite);
  cases.push(...privateRows);
  if (input !== undefined) {
    if (input.length > 1024 || /[\uD800-\uDFFF]/u.test(input) || (suite === "date" && input !== "invalid" &&
        (!/^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/.test(input) || !Number.isFinite(+input))))
      throw Error("Use a finite millisecond timestamp or invalid for date, or up to 1024 characters for escape.");
    cases.push({ op: suite === "date" ? "format" : "escape", value: input, group: "extra" });
  }
  const files = snapshot(o.candidate);
  const go = execute(cwd,"go",["version"]).trim();
  const binding = {
    schema: "rewa.review-receipt/3", suite, source: contract.source, pins: pins[suite], candidate: canonicalDigest(files),
    cases: canonicalDigest(cases), policy: "exact return, class and message; UTC; table and AABA twice",
    toolchain: { node: process.version, go, engine: sha256Hex(readFileSync(fileURLToPath(import.meta.url))) },
  };
  let previous: unknown;
  if (verify !== undefined) {
    try {
      if (!lstatSync(verify).isFile() || lstatSync(verify).size > 65536) throw Error();
      previous = JSON.parse(readFileSync(verify,"utf8"));
      if (canonicalJson((previous as {binding:unknown}).binding) !== canonicalJson(binding)) throw Error();
    } catch {
      return {decision:"invalid", exitCode:4, reason:"Receipt missing or stale. Check candidate, suite, input and toolchain, then run review again."};
    }
  }
  mkdirSync(join(cwd,"port"));
  for (const file of files) writeFileSync(join(cwd,"port",file.name),file.code);
  writeFileSync(join(cwd,"main.go"), runner);
  writeFileSync(join(cwd,"go.mod"),"module review\n\ngo 1.23\n");
  const info = JSON.parse(execute(cwd,"go",["list","-json","./port"],"",30000));
  const imports: string[] = info.Imports ?? [];
  if (info.Name !== "port" || info.GoFiles?.length !== files.length ||
      imports.some(x => !["time","math","fmt","strings","strconv"].includes(x)))
    throw Error("Only package port with time, math, fmt, strings and strconv imports is supported. Remove external calls and platform-specific files.");
  const binary = join(cwd, process.platform === "win32" ? "port.exe" : "port-bin");
  execute(cwd,"go",["build","-o",binary,"."],"",120000);
  // Keep the original table intact. Probe adjacent repeats and interrupted repeats
  // in a separate process, only for the two pure public callers.
  const seeds = cases.filter(c => (c.op === "escape" || c.op === "format") && c.group !== "reviewer");
  const probes = seeds.flatMap((a,i) => [a,a,seeds[(i+1)%seeds.length],a]);
  const payload = (rows: Sample[]) => JSON.stringify(rows.map(({op,value}) => ({op,value})));
  writeFileSync(join(cwd,"oracle.cjs"),oracle);
  const oracleFor = (rows: Sample[]) =>
    observations(execute(cwd,process.execPath,["-e",driver],payload(rows)),rows.length);
  const expected = oracleFor(cases);
  const ordered = oracleFor(probes);
  rmSync(join(cwd,"oracle.cjs"));
  const replay = (rows: Sample[]) => observations(execute(cwd,binary,[],payload(rows)),rows.length);
  const actual = replay(cases);
  const repeat = replay(cases);
  const first = replay(probes);
  const second = replay(probes);
  const stable = canonicalJson(actual) === canonicalJson(repeat) && canonicalJson(first) === canonicalJson(second);
  const misses = ordered.flatMap((want,i) => {
    const got = [first[i],second[i]].find(row => canonicalJson(row) !== canonicalJson(want));
    return got ? [{i, want, got}] : [];
  });
  const sequence = misses.length && stable ? isolate(probes, misses[0], replay) : undefined;
  const differences = cases.flatMap((sample,i) => {
    const mismatch = [actual[i],repeat[i]].find(x => canonicalJson(expected[i]) !== canonicalJson(x));
    return mismatch ? [{...sample,expected:expected[i],actual:mismatch}] : [];
  });
  if (canonicalDigest(snapshot(o.candidate)) !== binding.candidate) throw Error("Candidate changed during the run.");
  loadSuite(suite);
  if (o.challenge && canonicalDigest(challenges(o.challenge,suite)) !== canonicalDigest(privateRows)) throw Error("Reviewer inputs changed during review.");
  const decision = differences.length || misses.length ? "failed" : "passed";
  const record = {binding,decision,observations:canonicalDigest({expected,actual,repeat,probes,ordered,first,second,sequence})};
  if (verify !== undefined && canonicalJson(previous) !== canonicalJson(record))
    return {decision:"invalid", exitCode:4, reason:"Receipt disagrees with fresh observations. Review again."};
  const dir = resolve(o.runsDir);
  mkdirSync(dir,{recursive:true});
  const runDir = mkdtempSync(join(dir,"review-"));
  const receipt = join(runDir,"receipt.json");
  const regression = sequence?.isolatedMatches ? join(runDir,"order_test.go") : undefined;
  if (regression && sequence) writeFileSync(regression, regressionTest(suite,sequence.calls,sequence.expected),{flag:"wx"});
  writeFileSync(receipt,canonicalJson(record)+"\n",{flag:"wx"});
  const witness = differences.sort((a,b) => a.value.length - b.value.length)[0];
  return {
    decision, exitCode:decision === "passed" ? 0 : 1, verified:verify !== undefined,
    suite, caller:contract.caller, source:contract.source, candidateSha256:binding.candidate,
    checked:cases.length, reviewerCases:privateRows.length, failures:differences.length, stable, witness,
    sequenceChecked:probes.length, sequenceFailures:misses.length, sequence, regression,
    extra:input === undefined ? undefined : {input, expected:expected.at(-1),actual:actual.at(-1)},
    receipt, scope:"Only the listed inputs and caller, no whole-project approval.",
  };
}

// A suffix is useful only if it reproduces the same wrong tuple in fresh processes.
// Bound the search. Never claim the last input alone explains a longer failure.
function isolate(rows: Sample[], miss: {i:number; want:Outcome; got:Outcome}, replay: (rows:Sample[]) => Outcome[]) {
  const {i, want, got} = miss;
  let isolatedMatches = false;
  for (const size of new Set([1,2,3,i+1])) {
    if (size > i+1) continue;
    const calls = rows.slice(i+1-size,i+1).map(({op,value}) => ({op,value}));
    let observed: Outcome;
    try {
      observed = replay(calls).at(-1)!;
      if (canonicalJson(replay(calls).at(-1)) !== canonicalJson(observed)) return undefined;
    } catch {
      // Optional reduction must never erase an observed failure in the full run.
      return undefined;
    }
    if (size === 1) isolatedMatches = canonicalJson(observed) === canonicalJson(want);
    if (canonicalJson(observed) !== canonicalJson(got)) continue;
    return {calls, expected:want, actual:got, isolatedMatches};
  }
  return undefined;
}

function regressionTest(suite: Suite, calls: Sample[], expected: Outcome) {
  // Emit data as string literals only. Replay against package port in a fresh test process.
  const date = suite === "date";
  const values = calls.map(c => JSON.stringify(date && c.value === "invalid" ? "NaN" : c.value));
  return [
    "package port", "", 'import "testing"', ...(date ? ['import "strconv"'] : []), "",
    "func TestREWAOrder(t *testing.T) {",
    "\tvar got [3]string",
    "\tfor _, input := range []string{" + values.join(", ") + "} {",
    ...(date ? [
      "\t\tms, err := strconv.ParseFloat(input, 64)",
      "\t\tif err != nil { t.Fatal(err) }",
      "\t\tgot[0], got[1], got[2] = Format(ms)",
    ] : ["\t\tgot[0] = Escape(input)"]),
    "\t}",
    "\twant := [3]string{" + expected.map(x => JSON.stringify(x)).join(", ") + "}",
    '\tif got != want { t.Fatalf("final call got %q, want %q", got, want) }',
    "}", "",
  ].join("\n");
}

export function review(o: ReviewOptions) {
  let tmp;
  try {
    tmp = mkdtempSync(join(tmpdir(),"rewa-"));
    return run(o,tmp);
  } catch(e) {
    return {decision:"incomplete",exitCode:3,reason:(e as Error).message};
  } finally {
    if (tmp) rmSync(tmp,{recursive:true,force:true,maxRetries:3});
  }
}

const driver = String.raw`
const source = require("./oracle.cjs");
const cases = JSON.parse(require("node:fs").readFileSync(0,"utf8"));
const rows = cases.map(({op,value}) => {
  if (op === "escape") return [source(value),"",""];
  const ms = value === "inf" ? Infinity : value === "-inf" ? -Infinity : Number(value);
  if (op === "format") {
    try { return [source.format(new Date(ms),"yyyy-MM-dd"),"",""]; }
    catch (e) { return ["",e.name,e.message]; }
  }
  const arg = op === "string" ? value : op === "null" ? null : op === "datetime" ? new Date(ms) : ms;
  return [String(source.isValid(arg)),"",""];
});
process.stdout.write(JSON.stringify(rows));
`;
