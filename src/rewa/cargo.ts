import { spawnSync } from "node:child_process";
import { closeSync, constants, existsSync, fstatSync, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, posix, relative, resolve, sep } from "node:path";
import { snapshotCargoVendor, validateCargoVendor } from "./cargo-deps.js";

type CargoFile = { name: string; code: string };

interface CompilerSpan {
  file: string;
  lineStart: number;
  lineEnd: number;
  columnStart: number;
  columnEnd: number;
  primary: boolean;
  replacement?: string;
  applicability?: string;
}

export interface CompilerDiagnostic {
  level: string;
  message: string;
  code?: string;
  spans: CompilerSpan[];
  children: Omit<CompilerDiagnostic, "children">[];
}

export class CargoError extends Error {
  constructor(
    readonly kind: "unsupported-candidate" | "build-failure" | "toolchain-unavailable" | "invalid-input",
    message: string,
    readonly diagnostics?: CompilerDiagnostic[],
  ) {
    super(message);
    this.name = "CargoError";
  }
}

const maxFileBytes = 128 * 1024;
const maxSourceFiles = 32;
const maxWorkspacePackages = 16;
const maxDepth = 8;
const vendorConfig = [
  "[source.crates-io]",
  'replace-with = "rewa-vendor"',
  "[source.rewa-vendor]",
  'directory = "vendor"',
].join("\n") + "\n";

function unsupported(message: string): never {
  throw new CargoError("unsupported-candidate", message);
}

function inspect<T>(action: () => T, name: string): T {
  try { return action(); }
  catch { return unsupported("Cannot read Cargo candidate entry " + name + "."); }
}

function validSegment(name: string): boolean {
  return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name) && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name);
}

// Accept a small manifest subset before invoking Cargo. Anything outside it can
// add inputs that the library review does not snapshot.
interface Manifest {
  packageName?: string;
  library?: string;
  members?: string[];
  pathDeps: string[];
  registryDeps: boolean;
}

const bareName = /^[a-zA-Z_][a-zA-Z0-9_-]*$/;
const quoted = String.raw`(?:"([^"\\\x00-\x1f]*)"|'([^'\x00-\x1f]*)')`;
const assignment = String.raw`([a-zA-Z_][a-zA-Z0-9_-]*)\s*=\s*`;
const stringList = String.raw`\[\s*(?:${quoted}(?:\s*,\s*${quoted})*\s*,?)?\s*\]`;
const setting = new RegExp("^" + assignment + quoted + "$");
const memberList = new RegExp("^" + stringList + "$");
const feature = new RegExp("^" + assignment + stringList + "$");
const memberName = (name: string) =>
  bareName.test(name) && validSegment(name.replaceAll("-", "_"));

function explicitMember(path: string): boolean {
  const parts = path.split("/");
  return parts.length < maxDepth && parts.every(memberName) &&
    !["target", "src", "vendor"].includes(parts[0]) &&
    !parts.slice(1).includes("src");
}

function inlineDependency(text: string): Map<string, string> | undefined {
  const pair = new RegExp(String.raw`\s*${assignment}(${quoted}|${stringList}|true|false)\s*(,|$)`, "y");
  const properties = new Map<string, string>();
  for (let offset = 0; offset < text.length;) {
    pair.lastIndex = offset;
    const match = pair.exec(text);
    if (!match || properties.has(match[1])) return undefined;
    properties.set(match[1], match[2]);
    offset = pair.lastIndex;
  }
  return properties;
}

function readManifest(manifest: string): Manifest {
  let section = "";
  let library: string | undefined;
  let packageName: string | undefined;
  let members: string[] | undefined;
  let dependencyTable = false;
  let registryDeps = false;
  const pathDeps: string[] = [];
  const metadata = new Set(["name", "version", "edition", "rust-version", "description", "license", "repository", "homepage", "documentation"]);
  const lines = manifest.split(/\r?\n/).map(line =>
    line.replace(/("[^"\\]*"|'[^']*')|#.*$/g, "$1").trim(),
  ).filter(Boolean);
  function reject(): never {
    return unsupported("Use explicit workspace members and conventional src/lib.rs packages. Cargo build scripts, target overrides, and unsupported dependency declarations are refused.");
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const table = /^\[(workspace|package|lib|features|dependencies|dev-dependencies|build-dependencies)\]$/.exec(line);
    if (table) {
      section = table[1];
      if (section === "workspace") members = [];
      if (section.endsWith("dependencies")) dependencyTable = true;
      continue;
    }
    const value = setting.exec(line);
    const text = value?.[2] ?? value?.[3];
    if (section === "workspace") {
      if (value?.[1] === "resolver" && /^[123]$/.test(text!)) continue;
      const list = /^members\s*=\s*(\[.*)$/.exec(line);
      if (!list) reject();
      let array = list[1];
      while (!array.includes("]") && i + 1 < lines.length) array += " " + lines[++i];
      if (!memberList.test(array)) reject();
      members = Array.from(array.matchAll(new RegExp(quoted, "g")), match => match[1] ?? match[2]);
      if (!members.every(explicitMember) || new Set(members).size !== members.length)
        unsupported("Supply unique, explicit workspace member paths relative to the workspace root.");
      continue;
    }
    if (section === "package") {
      if (/^(?:build|autobins|autoexamples|autotests|autobenches)\s*=\s*false$/.test(line)) continue;
      if (value && metadata.has(value[1])) {
        if (value[1] === "name") packageName = text;
        continue;
      }
    }
    if (section === "lib") {
      if (/^crate-type\s*=\s*\[\s*(?:"rlib"|'rlib')\s*\]$/.test(line)) continue;
      if (value?.[1] === "path" && text === "src/lib.rs") continue;
      if (value?.[1] === "name" && text && /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(text)) {
        library = text;
        continue;
      }
    }
    if (section === "dependencies") {
      if (value && text) { registryDeps = true; continue; }
      const declaration = /^[a-zA-Z_][a-zA-Z0-9_-]*\s*=\s*\{(.+)\}$/.exec(line);
      const properties = declaration && inlineDependency(declaration[1].trim());
      if (!properties?.size) reject();
      for (const [key, property] of properties) {
        if (["path", "package", "version"].includes(key) && /^["']/.test(property)) continue;
        if (["optional", "default-features"].includes(key) && /^(?:true|false)$/.test(property)) continue;
        if (key === "features" && memberList.test(property)) continue;
        reject();
      }
      const path = properties.get("path")?.slice(1, -1);
      if (path !== undefined) pathDeps.push(path);
      else if (properties.has("version")) registryDeps = true;
      else reject();
      continue;
    }
    if (section === "features" && feature.test(line)) continue;
    reject();
  }
  if (packageName !== undefined && !bareName.test(packageName)) unsupported("Cargo.toml needs a valid [package] name.");
  if (!packageName && (!members?.length || library || dependencyTable))
    unsupported("Cargo.toml needs a [package] name or an explicit virtual workspace member list.");
  return { packageName, library: library ?? packageName?.replaceAll("-", "_"), members, pathDeps, registryDeps };
}

// Rust attributes and macro names are tokens, so comments and string content
// must not be mistaken for directives. Rust block comments can nest.
function hasExternalInputs(code: string): boolean {
  const tokens: string[] = [];
  const token = /(?:br|cr|r)(#*)"|b?"(?:\\[\s\S]|[^"\\])*"|b?'(?:\\(?:u\{[0-9a-fA-F_]+\}|x[0-9a-fA-F]{2}|[\s\S])|[^'\\\r\n])'|\/\*|\/\/[^\r\n]*|\s+|(?:r#)?[a-zA-Z_][a-zA-Z0-9_]*|./gs;
  let blockDepth = 0;
  for (let offset = 0; offset < code.length;) {
    if (blockDepth) {
      const next = code.slice(offset, offset + 2);
      if (next === "/*") { blockDepth++; offset += 2; }
      else if (next === "*/") { blockDepth--; offset += 2; }
      else offset++;
      continue;
    }
    token.lastIndex = offset;
    const match = token.exec(code)!;
    offset = token.lastIndex;
    if (match[1] !== undefined) {
      const end = code.indexOf('"' + match[1], offset);
      if (end < 0) break; // Cargo will reject the unterminated literal.
      offset = end + 1 + match[1].length;
    }
    if (match[0] === "/*") blockDepth = 1;
    else if (!/^(?:\s|\/\/)/.test(match[0])) tokens.push(match[0].replace(/^r#/, ""));
  }
  let attributeDepth = 0;
  let importStatement = false;
  let importsFromToolchain = false;
  return tokens.some((word, i) => {
    if (word === "[" && (attributeDepth || tokens[i - 1] === "#" ||
        (tokens[i - 1] === "!" && tokens[i - 2] === "#"))) attributeDepth++;
    if (word === "]" && attributeDepth) attributeDepth--;
    if (word === "use") importStatement = true;
    if (word === ";") { importStatement = false; importsFromToolchain = false; }
    if (importStatement && /^(?:core|std)$/.test(word)) importsFromToolchain = true;
    if (attributeDepth > 0 && /^(?:path|link|crate_name|crate_type)$/.test(word)) return true;
    const next = tokens[i + 1];
    if (/^(?:include|include_str|include_bytes|asm|global_asm|naked_asm)$/.test(word))
      return next === "!" || importsFromToolchain;
    // std::env is also a module. Only an invocation or a renamed toolchain
    // import can hide use of its same-named environment macro.
    return /^(?:env|option_env)$/.test(word) && (next === "!" || (next === "as" && importsFromToolchain));
  });
}

const below = (dir: string, file: string) => dir ? dir + "/" + file : file;

function workspacePaths(root: Manifest): string[] {
  const paths = [...(root.packageName ? [""] : []), ...(root.members ?? [])];
  if (!paths.length || paths.length > maxWorkspacePackages)
    unsupported("Supply 1 to 16 Cargo packages in the workspace.");
  return paths;
}

function isSource(path: string): boolean {
  const parts = path.split("/");
  const file = parts.pop()!;
  return parts.shift() === "src" && parts.length < maxDepth && file.endsWith(".rs") &&
    [...parts, file.slice(0, -3)].every(validSegment) && path !== "src/main.rs" && parts[0] !== "bin";
}

function validateSnapshot(files: CargoFile[]) {
  const byName = new Map<string, string>();
  const spellings = new Map<string, string>();
  for (const { name, code } of files) {
    if (byName.has(name) || (!name.startsWith("vendor/") && Buffer.byteLength(code) > maxFileBytes))
      unsupported("Use unique Cargo input files of up to 128 KiB each, excluding vendored files.");
    let prefix = "";
    for (const part of name.split("/")) {
      prefix = below(prefix, part);
      const key = prefix.toLowerCase();
      if (spellings.has(key) && spellings.get(key) !== prefix) unsupported("Cargo input has case-colliding paths.");
      spellings.set(key, prefix);
    }
    byName.set(name, code);
  }
  const manifest = byName.get("Cargo.toml"), lock = byName.get("Cargo.lock");
  if (!manifest || !lock) unsupported("Supply a workspace or package Cargo.toml and its root Cargo.lock.");
  const root = readManifest(manifest);
  const paths = workspacePaths(root);
  const packages = new Map<string, { packageName: string; library: string }>();
  const manifestNames = new Set(["Cargo.toml", "Cargo.lock"]);
  let registryDeps = false;
  let pathDeps = false;
  for (const path of paths) {
    const manifestName = below(path, "Cargo.toml");
    const member = path ? readManifest(byName.get(manifestName) ?? "") : root;
    if ((path && member.members !== undefined) || !member.packageName || !member.library ||
        !byName.has(below(path, "src/lib.rs")))
      unsupported("Each Cargo member needs a package manifest and a conventional src/lib.rs. Check " + manifestName + ".");
    if (packages.has(member.packageName))
      unsupported("Cargo package names must be unique within the candidate.");
    packages.set(member.packageName, { packageName: member.packageName, library: member.library });
    manifestNames.add(manifestName);
    for (const dep of member.pathDeps) {
      const parts = dep.split("/");
      const target = posix.normalize(posix.join(path, dep)).replace(/\/$/, "");
      if (!dep || parts.some(part => part !== "." && part !== ".." && !memberName(part)) ||
          !paths.includes(target === "." ? "" : target))
        unsupported("Cargo path dependency must refer to a package in the candidate snapshot. Check " + manifestName + ".");
    }
    registryDeps ||= member.registryDeps;
    pathDeps ||= member.pathDeps.length > 0;
  }
  let sources = 0;
  const vendor: CargoFile[] = [];
  for (const file of files) {
    if (manifestNames.has(file.name)) continue;
    if (file.name.startsWith("vendor/")) { vendor.push(file); continue; }
    if (!paths.some(path => file.name.startsWith(below(path, "src/")) &&
        isSource(file.name.slice(path ? path.length + 1 : 0))))
      unsupported("Use conventional Cargo library source trees. Check " + file.name + ".");
    if (++sources > maxSourceFiles) unsupported("Supply up to 32 Cargo source files.");
    if (hasExternalInputs(file.code))
      unsupported("Cargo review requires self-contained Rust modules without path overrides, includes, environment macros or native linking. Check " + file.name + ".");
  }
  if (registryDeps && !vendor.length) unsupported("External Cargo dependencies require a checksum-pinned vendor directory.");
  if (vendor.length) {
    try { validateCargoVendor(vendor, lock, hasExternalInputs); }
    catch (error) { unsupported((error as Error).message); }
  }
  return { packages, workspace: root.members !== undefined, vendored: vendor.length > 0, hasDependencies: pathDeps || registryDeps };
}

export function snapshotCargo(dir: string, onRead?: (path: string) => void): CargoFile[] {
  const files: CargoFile[] = [];
  dir = resolve(dir);
  const stat = (name: string) => inspect(() => lstatSync(join(dir, name)), name || "directory");
  const entries = (name: string) => inspect(() => readdirSync(join(dir, name)), name || "directory");
  if (!stat("").isDirectory()) unsupported("Expected a real Cargo candidate directory.");
  const canonical = inspect(() => realpathSync(dir), "directory");

  function add(name: string, file: ReturnType<typeof stat>) {
    if (!file.isFile() || file.nlink !== 1 || file.size > maxFileBytes || files.length >= maxSourceFiles + maxWorkspacePackages + 2)
      unsupported("Expected regular Cargo inputs up to 128 KiB. Check " + name + ".");
    const path = join(dir, name);
    onRead?.(path);
    const bytes = inspect(() => {
      if (realpathSync(path) !== join(canonical, name)) throw new Error("Cargo path changed");
      const flags = constants.O_RDONLY | (process.platform === "win32" ? 0 : constants.O_NOFOLLOW);
      const fd = openSync(path, flags);
      try {
        const unchanged = () => {
          const now = fstatSync(fd);
          return now.isFile() && now.nlink === 1 && now.dev === file.dev && now.ino === file.ino &&
            now.size === file.size && now.ctimeMs === file.ctimeMs && now.mtimeMs === file.mtimeMs;
        };
        if (!unchanged()) throw new Error("Cargo file changed");
        const content = readFileSync(fd);
        if (!unchanged() || content.byteLength !== file.size) throw new Error("Cargo file changed");
        return content;
      } finally {
        closeSync(fd);
      }
    }, name);
    const code = bytes.toString("utf8");
    if (!Buffer.from(code).equals(bytes)) unsupported("Expected UTF-8 in " + name + ".");
    files.push({ name, code });
    return code;
  }

  const root = readManifest(add("Cargo.toml", stat("Cargo.toml")));
  const paths = workspacePaths(root);
  const sources = paths.map(path => below(path, "src"));
  const manifests = paths.map(path => below(path, "Cargo.toml"));
  const boundaries = new Set(["", ...paths]);
  function walk(name: string, depth: number) {
    if (depth > 2 * maxDepth || !stat(name).isDirectory())
      unsupported("Expected a regular Cargo source or member directory. Check " + name + ".");
    const children = entries(name);
    if (!children.length || children.length > maxSourceFiles + maxWorkspacePackages)
      unsupported("Expected a bounded Cargo source or member directory.");
    const source = sources.find(path => name === path || name.startsWith(path + "/"));
    for (const child of children) {
      const path = below(name, child);
      if (!name && child === "vendor") continue; // Captured and bounded separately.
      const file = stat(path);
      if (boundaries.has(name) && child === "target" && file.isDirectory()) continue;
      if (boundaries.has(name) && child === "rewa_regression.rs" && file.isFile() && file.nlink === 1) continue;
      if (!name && child === "Cargo.toml") continue; // Captured before walking the members.
      if (path === "Cargo.lock" || manifests.includes(path) || (source && isSource("src" + path.slice(source.length))))
        add(path, file);
      else if (sources.includes(path) || paths.some(member => member === path || member.startsWith(path + "/")) ||
          (source && validSegment(child) && child !== "bin"))
        walk(path, depth + 1);
      else unsupported("Unexpected Cargo candidate entry " + path + ".");
    }
  }
  walk("", 0);
  let hookError: unknown;
  try {
    files.push(...snapshotCargoVendor(dir, path => {
      try { onRead?.(path); }
      catch (error) { hookError = error; throw error; }
    }));
  } catch (error) {
    if (hookError === error) throw error;
    unsupported((error as Error).message);
  }
  validateSnapshot(files);
  return files.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
}

function toolEnvironment(dir: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { CARGO_HOME: join(dir, "cargo-home"), RUSTUP_AUTO_INSTALL: "0", LANG: "C", TZ: "UTC" };
  for (const key of ["PATH", "HOME", "USERPROFILE", "SystemRoot", "LOCALAPPDATA", "APPDATA",
    "TEMP", "TMP", "TMPDIR", "RUSTUP_HOME", "RUSTUP_TOOLCHAIN", "LIB", "LIBPATH", "INCLUDE", "SDKROOT", "DEVELOPER_DIR"]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  return env;
}

function runTool(dir: string, tool: "cargo" | "rustc", args: string[], env: NodeJS.ProcessEnv, checkingVersion = false) {
  const result = spawnSync(tool, args, { cwd: dir, env, encoding: "utf8", timeout: 30000, killSignal: "SIGKILL", windowsHide: true });
  if (result.status !== 0) {
    const reported = tool === "cargo" && args.includes("--message-format=json")
      ? (result.stdout ?? "").split(/\r?\n/).map(buildMessage)
        .filter(msg => msg?.reason === "compiler-message").flatMap(msg => msg?.message ? [msg.message] : [])
      : [];
    const diagnostics = reported.filter(msg => msg.level === "error" || msg.level === "error: internal compiler error")
      .slice(0, 20).map(msg => ({
        ...reportDiagnostic(dir, msg),
        children: Array.isArray(msg.children) ? msg.children.slice(0, 8).map(child => reportDiagnostic(dir, child)) : [],
      }));
    const rendered = reported.map(msg => msg.rendered ?? "").join("\n");
    const message = (result.error?.message ?? (rendered || result.stderr) ?? "").trim().slice(0, 1200);
    const missing = checkingVersion || (result.error as NodeJS.ErrnoException | undefined)?.code === "ENOENT" ||
      /no default (?:is )?configured|toolchain .* is not installed|could not execute process `rustc/i.test(message);
    throw new CargoError(missing ? "toolchain-unavailable" : "build-failure", tool + " failed. " + message,
      diagnostics.length ? diagnostics : undefined);
  }
  return result.stdout.trim();
}

interface RustDiagnostic {
  rendered?: string;
  level: string;
  message: string;
  code?: { code?: string } | null;
  children?: RustDiagnostic[];
  spans?: {
    file_name: string; line_start: number; line_end: number; column_start: number; column_end: number;
    is_primary: boolean; suggested_replacement?: string | null; suggestion_applicability?: string | null;
  }[];
}

function reportDiagnostic(dir: string, msg: RustDiagnostic): Omit<CompilerDiagnostic, "children"> {
  const spans = Array.isArray(msg.spans) ? msg.spans.slice(0, 16).flatMap(span => {
    if (typeof span.file_name !== "string") return [];
    const path = relative(dir, resolve(dir, span.file_name));
    if (path === ".." || path.startsWith(".." + sep) || isAbsolute(path)) return [];
    return [{
      file: path.split(sep).join("/"),
      lineStart: span.line_start, lineEnd: span.line_end,
      columnStart: span.column_start, columnEnd: span.column_end,
      primary: span.is_primary,
      replacement: span.suggested_replacement?.slice(0, 1000),
      applicability: span.suggestion_applicability ?? undefined,
    }];
  }) : [];
  return { level: msg.level, message: msg.message.slice(0, 1200), code: msg.code?.code, spans };
}

function buildMessage(line: string): { reason?: string; filenames?: string[]; message?: RustDiagnostic } | undefined {
  if (!line.startsWith("{")) return undefined;
  try { return JSON.parse(line); }
  catch { return undefined; }
}

export function cargoVersion(): string {
  const dir = mkdtempSync(join(tmpdir(), "rewa-cargo-version-"));
  try {
    const env = toolEnvironment(dir);
    return runTool(dir, "cargo", ["--version"], env, true) + "\n" + runTool(dir, "rustc", ["-vV"], env, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function bindPort(source: string): string {
  const declaration = /^((?:\/\/[^\r\n]*\r?\n)*)[ \t]*(?:mod port;|extern crate port;)/;
  if (!declaration.test(source)) throw new CargoError("invalid-input", "Expected a Rust harness beginning with mod port;.");
  return source.replace(declaration, "$1extern crate port;");
}

function selectLibrary(files: CargoFile[], member?: string) {
  const snapshot = validateSnapshot(files);
  const selected = member === undefined && snapshot.packages.size === 1
    ? snapshot.packages.values().next().value
    : snapshot.packages.get(member ?? "");
  if (!selected) throw new CargoError("invalid-input", "Choose a Cargo workspace package by name: " + [...snapshot.packages.keys()].sort().join(", ") + ".");
  return { ...snapshot, ...selected };
}

function cargoBuildArgs(packageName: string, workspace: boolean) {
  return ["build", "--frozen", "--lib", ...(workspace ? ["--package", packageName] : [])];
}

/** Reproducer binary name. `rustc -o` keeps the name as written, so Windows needs the explicit .exe for the emitted `-o` to match the command that runs it. */
const REGRESSION_EXECUTABLE = process.platform === "win32" ? "check.exe" : "check";

export function formatCargoRegression(files: CargoFile[], source: string, member?: string): string {
  const selected = selectLibrary(files, member);
  const code = bindPort(source).replace(/^\/\/ rustc [^\r\n]*\r?\n/, "");
  return [
    "// With rewa_regression.rs in the Cargo project root:",
    ...(selected.vendored ? ["// Create target/ and save these four lines without comment markers as target/rewa-vendor.toml:",
      ...vendorConfig.trimEnd().split("\n").map(line => "// " + line)] : []),
    "// cargo " + cargoBuildArgs(selected.packageName, selected.workspace).join(" ") +
      (selected.vendored ? " --config target/rewa-vendor.toml" : "") + " --target-dir target" +
      (selected.hasDependencies ? " --message-format=json" : ""),
    ...(selected.hasDependencies ? [
      "// For each directory containing a .rlib filename reported in a compiler-artifact message, add -L dependency=<directory> to rustc.",
    ] : []),
    "// rustc --edition=2021 --extern port=target/debug/lib" + selected.library + ".rlib rewa_regression.rs -o target/" + REGRESSION_EXECUTABLE,
    code,
  ].join("\n");
}

export function buildCargo(cwd: string, files: CargoFile[], driver: string, member?: string): { binary: string; adaptiveEligible: boolean; compileRegression: (source: string) => string } {
  const selected = selectLibrary(files, member);
  const driverCode = bindPort(driver);
  const dir = mkdtempSync(join(realpathSync(cwd), "cargo-"));
  for (let ancestor = dirname(dir); ; ancestor = dirname(ancestor)) {
    if ([".cargo/config", ".cargo/config.toml", "Cargo.toml", "rust-toolchain", "rust-toolchain.toml"]
      .some(file => existsSync(join(ancestor, file))))
      throw new CargoError("invalid-input", "Cargo scratch directory is under an existing Cargo configuration or package.");
    if (dirname(ancestor) === ancestor) break;
  }
  for (const file of files) {
    const path = join(dir, file.name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, file.code, { flag: "wx" });
  }
  if (selected.vendored) {
    mkdirSync(join(dir, ".cargo"));
    writeFileSync(join(dir, ".cargo", "config.toml"), vendorConfig, { flag: "wx" });
  }
  const env = toolEnvironment(dir);
  const target = join(dir, "target");
  const report = runTool(dir, "cargo", [...cargoBuildArgs(selected.packageName, selected.workspace),
    "--target-dir", target, "--message-format=json"], env);
  const library = join(target, "debug", "lib" + selected.library + ".rlib");
  // Cargo owns its intermediate artifact layout. Read its reported files
  // instead of assuming the legacy target/debug/deps directory exists.
  const dependencies = new Set(report.split(/\r?\n/).map(buildMessage)
    .filter(message => message?.reason === "compiler-artifact").flatMap(message => message?.filenames ?? [])
    .filter(filename => filename.endsWith(".rlib")).map(dirname));
  const executable = REGRESSION_EXECUTABLE;
  function compile(source: string) {
    const check = mkdtempSync(join(dir, "harness-"));
    const input = join(check, "main.rs");
    const output = join(check, executable);
    writeFileSync(input, source);
    runTool(dir, "rustc", ["--edition=2021", ...[...dependencies].flatMap(path => ["-L", "dependency=" + path]),
      "--extern", "port=" + library, input, "-o", output], env);
    return output;
  }
  return { binary: compile(driverCode), adaptiveEligible: !selected.workspace && !selected.hasDependencies && !selected.vendored,
    compileRegression: source => compile(bindPort(source)) };
}
