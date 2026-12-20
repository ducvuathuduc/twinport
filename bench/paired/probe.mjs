import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";

import { decode, encode, rustDriver } from "../../dist/rewa/escape-targets.js";
import { ddmin, planSequences } from "../../dist/rewa/sequence.js";

const maxBytes = 1024 * 1024;
const maxSourceBytes = 32 * 1024;

export function oracle(task, value) {
  if (!/^[A-Za-z_$][\w$]*$/.test(task.fn)) throw new Error("Invalid oracle function name");
  if (typeof value !== "string") throw new TypeError("Oracle input must be a string");
  // Only vendored, pinned JavaScript enters the oracle. The context gets no
  // host functions, modules, process state, or candidate code.
  const context = Object.assign(Object.create(null), { rewaBenchmarkInput: value });
  return runInNewContext(
    `"use strict";\n${task.source}\n;String(${task.fn}(rewaBenchmarkInput))`,
    context,
    { timeout: 250, contextCodeGeneration: { strings: false, wasm: false } },
  );
}

const pureStd = new Set([
  "array", "borrow", "cell", "char", "cmp", "collections", "convert",
  "default", "f32", "f64", "fmt", "hash", "iter", "marker", "mem",
  "num", "ops", "option", "rc", "result", "slice", "str", "string", "sync", "vec",
]);
const pureMacros = new Set([
  "assert", "assert_eq", "assert_ne", "debug_assert", "debug_assert_eq",
  "debug_assert_ne", "format", "format_args", "matches", "panic",
  "todo", "unimplemented", "unreachable", "vec", "write", "writeln",
]);
const allowedAttribute = /^#\[(?:derive\((?:Clone|Copy|Debug|Default|Eq|Hash|Ord|PartialEq|PartialOrd)(?:,(?:Clone|Copy|Debug|Default|Eq|Hash|Ord|PartialEq|PartialOrd))*,?\)|allow\(dead_code\))\]$/;

function refusal(code) {
  if (typeof code !== "string" || Buffer.byteLength(code) > maxSourceBytes) {
    return "Candidate is missing or exceeds the source size limit.";
  }
  // Tokenize literals and comments before checking syntax. This policy accepts
  // only a subset of Rust. It is not a general-purpose isolation boundary.
  const tokens = [];
  const triviaOrToken = /\s+|\/\/[^\r\n]*|(?:br|cr|r)(#*)"[\s\S]*?"\1|"(?:[^"\\]|\\[\s\S])*"|'(?:[^'\\\r\n]|\\(?:u\{[\da-fA-F_]+\}|x[\da-fA-F]{2}|[^\r\n]))'|[a-zA-Z_][a-zA-Z_0-9]*|::|[\x21-\x7e]/gy;
  let at = 0;
  while (at < code.length) {
    if (code.startsWith("/*", at)) {
      let depth = 1;
      at += 2;
      while (depth && at < code.length) {
        if (code.startsWith("/*", at)) { depth++; at += 2; }
        else if (code.startsWith("*/", at)) { depth--; at += 2; }
        else at++;
      }
      if (depth) return "Unterminated Rust block comment.";
      continue;
    }
    triviaOrToken.lastIndex = at;
    const match = triviaOrToken.exec(code);
    if (!match) return "Unsupported Rust token outside a literal.";
    const token = match[0];
    at = triviaOrToken.lastIndex;
    if (/^\s|^\/\/|^"|^'.|^(?:br|cr|r)#*"/s.test(token)) continue;
    tokens.push(token);
  }
  for (const [index, token] of tokens.entries()) {
    if (token === "#") {
      const end = tokens.indexOf("]", index);
      if (end > index && allowedAttribute.test(tokens.slice(index, end + 1).join(""))) continue;
    }
    if (["#", "unsafe", "extern", "macro_rules", "macro", "super", "crate", "core", "alloc"].includes(token)) {
      return `Unsupported Rust construct: ${token}.`;
    }
    if (token === "std" && (tokens[index + 1] !== "::" || !pureStd.has(tokens[index + 2]))) {
      return "Only approved pure standard library modules are available.";
    }
    if (tokens[index + 1] === "!" && /^[A-Za-z_]/.test(token)
      && /^[([{]$/.test(tokens[index + 2] ?? "") && !pureMacros.has(token)) {
      return `Unsupported Rust macro: ${token}!.`;
    }
  }
  return undefined;
}

function environment(root, compiler) {
  const names = ["SystemRoot", "WINDIR"];
  if (compiler) names.push("PATH", "RUSTUP_HOME", "CARGO_HOME", "RUSTUP_TOOLCHAIN");
  const allowed = Object.fromEntries(names
    .filter((name) => process.env[name] !== undefined)
    .map((name) => [name, process.env[name]]));
  return { ...allowed, HOME: root, USERPROFILE: root, TEMP: root, TMP: root, TMPDIR: root, TZ: "UTC" };
}

export function probe(task, code, inputs, options = {}) {
  let calls = 0;
  let misses = 0;
  let first;
  let witness;
  const outcome = (status, detail) => ({
    status, calls, misses,
    ...(first && { first }),
    ...(witness && { witness }),
    ...(detail && { detail }),
  });
  const blocked = refusal(code);
  if (blocked) return outcome("refused", blocked);
  if (!Array.isArray(inputs) || !inputs.length || inputs.length > 128
    || inputs.some((value) => typeof value !== "string" || !value.isWellFormed() || Buffer.byteLength(value) > 4096)) {
    return outcome("incomplete", "Expected 1–128 well-formed Unicode strings of up to 4096 UTF-8 bytes.");
  }
  let expected;
  try {
    expected = new Map([...new Set(inputs)].map((value) => [value, oracle(task, value)]));
  } catch (error) {
    return outcome("incomplete", `JavaScript oracle failed: ${error.message.slice(0, 200)}`);
  }

  let cwd;
  try {
    cwd = mkdtempSync(join(tmpdir(), "rewa-paired-"));
    writeFileSync(join(cwd, "main.rs"), rustDriver("port"));
    writeFileSync(join(cwd, "port.rs"), code);
    const binary = join(cwd, process.platform === "win32" ? "candidate.exe" : "candidate");
    const build = spawnSync("rustc", ["--edition=2021", "main.rs", "-o", binary], {
      cwd, env: environment(cwd, true), encoding: "utf8", shell: false,
      timeout: 20000, maxBuffer: maxBytes, windowsHide: true,
    });
    if (build.error) return outcome("incomplete", `Rust compiler unavailable or interrupted: ${build.error.code}`);
    if (build.status !== 0) {
      const diagnostic = build.stderr?.match(/^error(?:\[E\d+\])?: [^\r\n]*/m)?.[0] ?? "Rust compilation failed.";
      return outcome("build-failure", diagnostic.replace(/['"`]([^'"`]*[/\\][^'"`]*)['"`]/g, "<path>").slice(0, 400));
    }

    const file = join(cwd, "observations.hex");
    const run = (batch) => {
      rmSync(file, { force: true });
      const result = spawnSync(binary, [], {
        cwd, env: { ...environment(cwd, false), REWA_OBSERVATIONS: file },
        input: encode(batch), encoding: "utf8", shell: false,
        timeout: 2500, maxBuffer: maxBytes, windowsHide: true,
      });
      if (result.error) return { issue: "incomplete", detail: `Rust execution interrupted: ${result.error.code}` };
      if (result.status !== 0) return { issue: "crash", detail: `Rust exit: ${result.status ?? result.signal}` };
      if (result.stdout || result.stderr) return { issue: "crash", detail: "Rust emitted an unexpected stdout or stderr observation." };
      const observations = statSync(file, { throwIfNoEntry: false });
      if (!observations?.isFile() || observations.size > maxBytes) {
        return { issue: "incomplete", detail: "Rust observations missing or too large." };
      }
      const rows = decode(readFileSync(file, "utf8"), batch.length);
      return rows ? { rows } : { issue: "incomplete", detail: "Invalid Rust observation protocol." };
    };

    const table = inputs.map((value) => ({ op: "port", value }));
    const batches = [table];
    if (options.rewa) {
      const plan = planSequences(table, table.length, [], {
        seed: options.seed ?? 42,
        budget: Math.max(256, table.length * 24),
        sessions: Math.max(12, table.length),
        randomCalls: 128,
      });
      batches.push(...plan.anchors, ...plan.short, [...plan.anchors.flat(), ...plan.random]);
    }
    let firstPrefix;
    for (const batch of batches) {
      const { issue, detail, rows } = run(batch);
      if (issue) return outcome(issue, detail);
      calls += batch.length;
      for (const [index, { value: input }] of batch.entries()) {
        const want = expected.get(input);
        const actual = rows[index][0];
        if (actual === want) continue;
        misses++;
        if (!first) {
          first = { input, expected: want, actual };
          firstPrefix = batch.slice(0, index);
        }
      }
    }
    if (options.rewa && first) {
      const tail = { op: "port", value: first.input };
      const reproduces = (prefix) => {
        const { rows } = run([...prefix, tail]);
        return rows?.at(-1)?.[0] === first.actual;
      };
      if (!reproduces(firstPrefix)) return outcome("failed", "The first mismatch did not replay.");
      const reduced = ddmin(firstPrefix, reproduces, 12);
      witness = [...reduced.items, tail].map(({ value }) => value);
    }
    return outcome(misses ? "failed" : "passed");
  } catch (error) {
    return outcome("incomplete", `Probe failed: ${error.code ?? error.name}`);
  } finally {
    if (cwd) rmSync(cwd, { recursive: true, force: true });
  }
}
