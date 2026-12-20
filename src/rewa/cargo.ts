import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

type CargoFile = { name: string; code: string };

export class CargoError extends Error {
  constructor(
    readonly kind: "unsupported-candidate" | "build-failure" | "toolchain-unavailable" | "invalid-input",
    message: string,
  ) {
    super(message);
    this.name = "CargoError";
  }
}

const maxFileBytes = 128 * 1024;
const maxSourceFiles = 32;
const maxDepth = 8;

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
function crateName(manifest: string): string {
  let section = "";
  let name: string | undefined;
  let library: string | undefined;
  const metadata = new Set(["name", "version", "edition", "rust-version", "description", "license", "repository", "homepage", "documentation"]);
  for (const line of manifest.split(/\r?\n/)) {
    if (/^\s*(?:#.*)?$/.test(line)) continue;
    const table = /^\s*\[(package|lib|dependencies|dev-dependencies|build-dependencies)\]\s*(?:#.*)?$/.exec(line);
    if (table) { section = table[1]; continue; }
    const value = /^\s*([a-z][a-z-]*)\s*=\s*(?:"([^"\\\x00-\x1f]*)"|'([^'\x00-\x1f]*)')\s*(?:#.*)?$/.exec(line);
    if (section === "package") {
      if (/^\s*(?:build|autobins|autoexamples|autotests|autobenches)\s*=\s*false\s*(?:#.*)?$/.test(line)) continue;
      if (value && metadata.has(value[1])) {
        if (value[1] === "name") name = value[2] ?? value[3];
        continue;
      }
    }
    if (section === "lib") {
      if (/^\s*crate-type\s*=\s*\[\s*(?:"rlib"|'rlib')\s*\]\s*(?:#.*)?$/.test(line)) continue;
      const text = value?.[2] ?? value?.[3];
      if (value?.[1] === "path" && text === "src/lib.rs") continue;
      if (value?.[1] === "name" && text && /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(text)) {
        library = text;
        continue;
      }
    }
    unsupported("Use a dependency-free Cargo package with a conventional src/lib.rs and no build script or workspace directives.");
  }
  if (!name || !/^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(name)) unsupported("Cargo.toml needs a valid [package] name.");
  return library ?? name.replaceAll("-", "_");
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

function validateSnapshot(files: CargoFile[]): string {
  if (files.length > maxSourceFiles + 2) unsupported("Supply up to 32 Cargo source files.");
  const byName = new Map<string, string>();
  const spellings = new Map<string, string>();
  for (const { name, code } of files) {
    if (byName.has(name) || Buffer.byteLength(code) > maxFileBytes)
      unsupported("Use unique Cargo input files of up to 128 KiB each.");
    if (name !== "Cargo.toml" && name !== "Cargo.lock") {
      const parts = name.split("/");
      const file = parts.pop()!;
      if (parts.shift() !== "src" || parts.length >= maxDepth || !file.endsWith(".rs") ||
          ![...parts, file.slice(0, -3)].every(validSegment) || name === "src/main.rs" || parts[0] === "bin")
        unsupported("Use a conventional single Cargo library with only Rust modules under src/. Check " + name + ".");
      let prefix = "src";
      for (const part of [...parts, file]) {
        prefix += "/" + part;
        const key = prefix.toLowerCase();
        if (spellings.has(key) && spellings.get(key) !== prefix) unsupported("Cargo input has case-colliding paths.");
        spellings.set(key, prefix);
      }
      if (hasExternalInputs(code))
        unsupported("Cargo review requires self-contained Rust modules without path overrides, includes, environment macros or native linking. Check " + name + ".");
    }
    byName.set(name, code);
  }
  const manifest = byName.get("Cargo.toml");
  if (!manifest || !byName.get("Cargo.lock") || !byName.has("src/lib.rs"))
    unsupported("Supply Cargo.toml, Cargo.lock and src/lib.rs.");
  return crateName(manifest);
}

export function snapshotCargo(dir: string, onRead?: (path: string) => void): CargoFile[] {
  const files: CargoFile[] = [];
  dir = resolve(dir);
  const stat = (name: string) => inspect(() => lstatSync(join(dir, name)), name || "directory");
  const entries = (name: string) => inspect(() => readdirSync(join(dir, name)), name || "directory");
  if (!stat("").isDirectory()) unsupported("Expected a real Cargo candidate directory.");
  const root = entries("");
  const ignored = ["target", "rewa_regression.rs"];
  if (root.filter(name => !ignored.includes(name)).sort().join("\0") !== "Cargo.lock\0Cargo.toml\0src")
    unsupported("Use a Cargo candidate directory containing Cargo.toml, Cargo.lock and src/.");
  if (root.includes("target") && !stat("target").isDirectory())
    unsupported("Expected a regular Cargo target directory.");
  if (root.includes("rewa_regression.rs")) {
    const regression = stat("rewa_regression.rs");
    if (!regression.isFile() || regression.nlink !== 1)
      unsupported("Expected a regular rewa_regression.rs file.");
  }

  function add(name: string, file: ReturnType<typeof stat>) {
    if (!file.isFile() || file.nlink !== 1 || file.size > maxFileBytes || files.length >= maxSourceFiles + 2)
      unsupported("Expected up to 32 Rust source files and regular Cargo inputs up to 128 KiB. Check " + name + ".");
    const path = join(dir, name);
    onRead?.(path);
    const bytes = inspect(() => readFileSync(path), name);
    const code = bytes.toString("utf8");
    if (!Buffer.from(code).equals(bytes)) unsupported("Expected UTF-8 in " + name + ".");
    files.push({ name, code });
  }

  function walk(name: string, depth: number) {
    if (depth > maxDepth || !stat(name).isDirectory()) unsupported("Expected a regular Cargo source directory. Check " + name + ".");
    const children = entries(name);
    if (!children.length || children.length > maxSourceFiles) unsupported("Expected 1 to 32 Rust source files under src/.");
    for (const child of children) {
      const path = name + "/" + child;
      const file = stat(path);
      if (file.isDirectory() && validSegment(child)) walk(path, depth + 1);
      else add(path, file);
    }
  }

  add("Cargo.lock", stat("Cargo.lock"));
  add("Cargo.toml", stat("Cargo.toml"));
  walk("src", 1);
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
    const message = (result.error?.message ?? result.stderr ?? "").trim().slice(0, 1200);
    const missing = checkingVersion || (result.error as NodeJS.ErrnoException | undefined)?.code === "ENOENT" ||
      /no default (?:is )?configured|toolchain .* is not installed|could not execute process `rustc/i.test(message);
    throw new CargoError(missing ? "toolchain-unavailable" : "build-failure", tool + " failed. " + message);
  }
  return result.stdout.trim();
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

export function formatCargoRegression(files: CargoFile[], source: string): string {
  const name = validateSnapshot(files);
  const code = bindPort(source).replace(/^\/\/ rustc [^\r\n]*\r?\n/, "");
  return [
    "// With rewa_regression.rs in the Cargo package root:",
    "// cargo build --frozen --lib",
    "// rustc --edition=2021 --extern port=target/debug/lib" + name + ".rlib rewa_regression.rs -o target/check",
    code,
  ].join("\n");
}

export function buildCargo(cwd: string, files: CargoFile[], driver: string): { binary: string; compileRegression: (source: string) => string } {
  const name = validateSnapshot(files);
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
  const env = toolEnvironment(dir);
  const target = join(dir, "target");
  runTool(dir, "cargo", ["build", "--frozen", "--lib", "--target-dir", target], env);
  const library = join(target, "debug", "lib" + name + ".rlib");
  const executable = process.platform === "win32" ? "check.exe" : "check";
  function compile(source: string) {
    const check = mkdtempSync(join(dir, "harness-"));
    const input = join(check, "main.rs");
    const output = join(check, executable);
    writeFileSync(input, source);
    runTool(dir, "rustc", ["--edition=2021", "--extern", "port=" + library, input, "-o", output], env);
    return output;
  }
  return { binary: compile(driverCode), compileRegression: source => compile(bindPort(source)) };
}
