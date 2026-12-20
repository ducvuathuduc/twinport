import { createHash, randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

import { isDeepStrictEqual } from "node:util";
import { entry, installEntry, uninstallEntry, type Format, type Settings } from "./config.js";

export interface SetupContext {
  cwd: string;
  home: string;
  platform: NodeJS.Platform;
  env: NodeJS.ProcessEnv;
}

type Definition =
  | { kind: "config"; path: string[]; format: Format; value: Settings }
  | { kind: "text"; text: string; standalone?: boolean; label?: string };

export type Target = Definition & { file: string; id: string; projectRoot?: string };
type Undo = { offset: number; length: number };
type RecordFile = {
  version: 1;
  before?: string;
  after: string;
  target: Target;
  undo?: Undo;
};

const digest = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");
const hash = (value: string | undefined) => value === undefined ? undefined : digest(value);
const code = (error: unknown) => (error as NodeJS.ErrnoException).code;

function verifyProjectPath(target: Target) {
  if (!target.projectRoot) return;
  const project = realpathSync(target.projectRoot);
  let parent = dirname(target.file);
  while (true) {
    try {
      const actual = realpathSync(parent);
      const child = relative(project, actual);
      if (isAbsolute(child) || child === ".." || child.startsWith(".." + sep)) {
        throw new Error("project config directory resolves outside the project");
      }
      return;
    } catch (error) {
      if (code(error) !== "ENOENT" || parent === dirname(parent)) throw error;
      parent = dirname(parent);
    }
  }
}

function read(file: string): string | undefined {
  try {
    const stat = lstatSync(file);
    if (!stat.isFile() || stat.nlink !== 1) throw new Error("expected a regular config file");
    if (stat.size > 4 * 1024 * 1024) throw new Error("config exceeds 4 MiB");
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(readFileSync(file));
  } catch (error) {
    if (code(error) === "ENOENT") return undefined;
    throw error;
  }
}

function atomicWrite(file: string, contents: string, prior: string | undefined) {
  mkdirSync(dirname(file), { recursive: true });
  const temporary = file + ".rewa-" + randomUUID();
  const mode = prior === undefined ? 0o600 : (lstatSync(file).mode & 0o777);
  try {
    writeFileSync(temporary, contents, { flag: "wx", mode });
    if (read(file) !== prior) throw new Error("config changed during setup");
    renameSync(temporary, file);
  } finally {
    try { unlinkSync(temporary); } catch (error) { if (code(error) !== "ENOENT") throw error; }
  }
}

function insertSpan(before: string, after: string): Undo | undefined {
  let offset = 0;
  while (offset < before.length && before[offset] === after[offset]) offset++;
  const length = after.length - before.length;
  if (length > 0 && after.slice(0, offset) + after.slice(offset + length) === before) {
    return { offset, length };
  }
}

function splitBom(raw: string): [bom: string, body: string] {
  return raw.startsWith("\ufeff") ? ["\ufeff", raw.slice(1)] : ["", raw];
}

function update(target: Target, existing: string | undefined) {
  const raw = existing ?? "";
  if (target.kind === "text") {
    if (target.standalone && existing !== undefined) throw new Error("generated file already exists");
    if (raw.includes(target.text)) throw new Error("existing REWA instructions are not managed by setup");
    return raw + (raw && !raw.endsWith("\n") ? "\n\n" : raw ? "\n" : "") + target.text;
  }
  const [bom, body] = splitBom(raw);
  if (entry(target.format, body, target.path) !== undefined) throw new Error("the requested configuration entry already exists");
  return bom + installEntry(target.format, body, target.path, target.value);
}

function matches(target: Target, raw: string) {
  if (target.kind === "text") return target.standalone ? raw === target.text : raw.includes(target.text);
  return isDeepStrictEqual(entry(target.format, splitBom(raw)[1], target.path), target.value);
}

function removeEntry(record: RecordFile, raw: string): string | undefined {
  const { target, undo } = record;
  if (digest(raw) === record.after) {
    if (record.before === undefined) return undefined;
    if (undo) {
      const restored = raw.slice(0, undo.offset) + raw.slice(undo.offset + undo.length);
      if (digest(restored) === record.before) return restored;
    }
  }
  if (target.kind === "text") {
    if (raw.indexOf(target.text) !== raw.lastIndexOf(target.text)) throw new Error("duplicate REWA instructions");
    return raw.replace(target.text, "");
  }
  const [bom, body] = splitBom(raw);
  const result = uninstallEntry(target.format, body, target.path, target.value);
  if (entry(target.format, result, target.path) !== undefined) throw new Error("could not verify uninstall");
  return bom + result;
}

function describe(target: Target) {
  return target.kind === "config"
    ? target.path.join(" -> ") + " = " + JSON.stringify(target.value)
    : target.label ?? "rewa-port instructions";
}

function ownedName(state: string, target: Target): string {
  const file = resolve(target.file);
  return join(state, digest(process.platform === "win32" ? file.toLowerCase() : file) + ".json");
}

function parseRecord(contents: string): RecordFile {
  const record = JSON.parse(contents) as RecordFile;
  if (record.version !== 1 || typeof record.target?.file !== "string" || typeof record.after !== "string") {
    throw new Error("invalid setup state");
  }
  return record;
}

type Result = { lines: string[]; failed: boolean };
type Options = { context: SetupContext; dryRun: boolean; uninstall: boolean; agent: string; targets: Target[] };

function install(options: Options, state: string): Result {
  const result: Result = { lines: [], failed: false };
  for (const target of options.targets) {
    try {
      verifyProjectPath(target);
      const metadataFile = ownedName(state, target);
      const metadata = read(metadataFile);
      const existing = read(target.file);
      const prior = metadata === undefined ? undefined : parseRecord(metadata);
      if (prior) {
        if (!isDeepStrictEqual(prior.target, target)) throw new Error("setup already owns a different entry at this path; uninstall it first");
        if (existing !== undefined && matches(target, existing)) {
          result.lines.push("  " + target.id + " unchanged " + target.file);
          continue;
        }
        if (hash(existing) !== prior.before) throw new Error("managed configuration was edited");
      }
      const updated = update(target, existing);
      result.lines.push("--- " + target.file, "+++ " + target.file, "+ " + describe(target));
      if (!options.dryRun) {
        if (!prior) {
          const next: RecordFile = { version: 1, target, before: hash(existing), after: digest(updated), undo: insertSpan(existing ?? "", updated) };
          atomicWrite(metadataFile, JSON.stringify(next) + "\n", metadata);
        }
        atomicWrite(target.file, updated, existing);
      }
    } catch {
      // Some parsers include the source line and possible credentials in errors.
      result.lines.push("! " + target.id + " could not add " + target.file + "; check for an existing server, malformed config, or permissions.");
      result.failed = true;
    }
  }
  return result;
}

function remove(options: Options, state: string): Result {
  const result: Result = { lines: [], failed: false };
  let records: string[];
  try { records = readdirSync(state).filter(name => /^[a-f0-9]{64}\.json$/.test(name)); }
  catch (error) {
    if (code(error) === "ENOENT") return result;
    throw error;
  }
  for (const name of records) {
    const metadataFile = join(state, name);
    let label = metadataFile;
    try {
      const record = parseRecord(read(metadataFile) ?? "");
      const target = record.target;
      if (options.agent !== "all" && options.agent !== target.id) continue;
      if (ownedName(state, target) !== metadataFile) throw new Error("setup state path mismatch");
      label = target.file;
      verifyProjectPath(target);
      const current = read(target.file);
      if (current !== undefined && hash(current) !== record.before) {
        if (!matches(target, current)) throw new Error("managed entry was edited");
        const restored = removeEntry(record, current);
        result.lines.push("--- " + target.file, "+++ " + target.file, "- " + describe(target));
        if (!options.dryRun) {
          if (restored === undefined) {
            if (read(target.file) !== current) throw new Error("config changed during uninstall");
            unlinkSync(target.file);
          } else atomicWrite(target.file, restored, current);
        }
      }
      if (!options.dryRun) unlinkSync(metadataFile);
    } catch {
      result.lines.push("! could not remove managed entry from " + label + "; check for edits or permissions.");
      result.failed = true;
    }
  }
  return result;
}

export function setup(options: Options): Result {
  const state = join(options.context.home, ".rewa", "setup-v1");
  const action = () => options.uninstall ? remove(options, state) : install(options, state);
  if (options.dryRun) return action();
  if (options.uninstall && !readdirIfPresent(state)) return { lines: [], failed: false };
  mkdirSync(state, { mode: 0o700, recursive: true });
  const lock = join(state, ".lock");
  try { mkdirSync(lock); }
  catch (error) {
    if (code(error) === "EEXIST") throw new Error("another REWA setup may be running; check " + lock);
    throw error;
  }
  try { return action(); }
  finally {
    rmdirSync(lock);
    // Only remove empty REWA setup state. Leave any other user files alone.
    try { rmdirSync(state); } catch (error) { if (code(error) !== "ENOTEMPTY" && code(error) !== "EEXIST") throw error; }
  }
}

function readdirIfPresent(path: string) {
  try { return readdirSync(path).length > 0; }
  catch (error) {
    if (code(error) === "ENOENT") return false;
    throw error;
  }
}
