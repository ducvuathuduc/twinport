import { createHash } from "node:crypto";
import type { Stats } from "node:fs";
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { join } from "node:path";

type VendorFile = { name: string; code: string };
const maxFiles = 2048;
const maxFileSize = 1024 * 1024;
const maxBytes = 16 * 1024 * 1024;
const registry = "registry+https://github.com/rust-lang/crates.io-index";
const sha256 = /^[0-9a-f]{64}$/;
const packageName = /^[a-zA-Z_][a-zA-Z0-9_-]*$/;
const version = /^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?(?:\+[a-zA-Z0-9.-]+)?$/;

function invalid(message: string): never {
  throw new Error(message);
}

function vendorPath(name: string): string[] {
  const parts = name.split("/");
  if (parts[0] !== "vendor" || parts.length > 15 || parts.some(part =>
    !/^[a-zA-Z0-9_.+-]+$/.test(part) || part.endsWith(".") ||
    /^(?:(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)|(?:\.cargo|\.git|rust-toolchain(?:\.toml)?)$)/i.test(part)
  )) invalid("Invalid vendored Cargo path " + name + ".");
  return parts;
}

export function snapshotCargoVendor(dir: string, onRead?: (path: string) => void): VendorFile[] {
  const files: VendorFile[] = [];
  const base = realpathSync(dir);
  let bytes = 0;
  let entries = 0;

  function stablePath(path: string) {
    if (realpathSync(path) !== path) invalid("Expected a regular vendored Cargo path.");
  }

  function walk(name: string, root = false) {
    vendorPath(name);
    const path = join(base, name);
    let stat: Stats;
    try {
      stat = lstatSync(path);
    } catch (error) {
      if (root && (error as NodeJS.ErrnoException).code === "ENOENT") return;
      throw error;
    }
    if (++entries > maxFiles) invalid("Too many vendored Cargo entries.");
    if (stat.isDirectory()) {
      stablePath(path);
      const children = readdirSync(path).sort();
      if (!children.length && name.split("/").length < 3)
        invalid("Expected files in vendored Cargo directory " + name + ".");
      for (const child of children) walk(name + "/" + child);
      stablePath(path);
      if (readdirSync(path).sort().join("\0") !== children.join("\0"))
        invalid("Vendored Cargo directory changed while being captured.");
      return;
    }
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > maxFileSize || bytes + stat.size > maxBytes)
      invalid("Expected regular vendored Cargo files within size limits. Check " + name + ".");
    onRead?.(join(dir, name));
    stablePath(path);
    const flags = constants.O_RDONLY | (process.platform === "win32" ? 0 : constants.O_NOFOLLOW);
    const fd = openSync(path, flags);
    try {
      function sameFile() {
        const current = fstatSync(fd);
        return current.isFile() && current.nlink === 1 && current.ino === stat.ino &&
          current.dev === stat.dev && current.size === stat.size &&
          current.mtimeMs === stat.mtimeMs && current.ctimeMs === stat.ctimeMs;
      }
      if (!sameFile()) invalid("Vendored Cargo file changed while being captured.");
      const data = readFileSync(fd);
      if (!sameFile() || data.byteLength !== stat.size)
        invalid("Vendored Cargo file changed while being captured.");
      const code = data.toString("utf8");
      if (!Buffer.from(code).equals(data)) invalid("Expected UTF-8 in vendored Cargo file " + name + ".");
      bytes += data.byteLength;
      files.push({ name, code });
    } finally {
      closeSync(fd);
    }
  }

  walk("vendor", true);
  return files;
}

// Read only Cargo's generated lock syntax and the manifest forms supported by
// this runner. Reject unknown syntax before passing a manifest to Cargo.
const basicString = /"(?:[^"\\\x00-\x1f]|\\(?:["\\btnfr]|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}))*"/.source;
const literalString = /'[^'\x00-\x1f]*'/.source;
const stringValue = "(?:" + basicString + "|" + literalString + ")";
const quoted = new RegExp("^" + stringValue + "$");
const arrayStart = /^\[\s*(?:#.*)?$/;
const arrayEnd = /^\s*\]\s*(?:#.*)?$/;
const listItem = new RegExp("^\\s*" + stringValue + "\\s*,?\\s*(?:#.*)?$");
const listValue = "\\[\\s*(?:" + stringValue + "(?:\\s*,\\s*" + stringValue + ")*(?:\\s*,)?\\s*)?\\]";
const assignment = new RegExp("^\\s*([a-zA-Z0-9_-]+)\\s*=\\s*(" +
  stringValue + "|" + listValue + "|true|false|[34])\\s*(?:#.*)?$");
const arrayAssignment = /^\s*([a-zA-Z0-9_-]+)\s*=\s*(\[.*)$/;

type Table = { name: string; values: Map<string, string> };

function manifestTables(code: string, label: string, tableName: RegExp): Table[] {
  const tables: Table[] = [];
  let table: Table = { name: "", values: new Map() };
  tables.push(table);
  let array = false;
  for (const line of code.split(/\r?\n/)) {
    if (/^\s*(?:#.*)?$/.test(line)) continue;
    if (array) {
      if (arrayEnd.test(line)) array = false;
      else if (!listItem.test(line)) invalid("Unsupported string list in " + label + ".");
      continue;
    }
    const header = tableName.exec(line);
    if (header) {
      table = { name: header[1], values: new Map() };
      tables.push(table);
      continue;
    }
    const value = assignment.exec(line);
    const multiline = arrayAssignment.exec(line);
    const key = value?.[1] ?? multiline?.[1];
    if (!key || table.values.has(key) || (!value && (!multiline || !arrayStart.test(multiline[2]))))
      invalid("Unsupported syntax in " + label + ".");
    array = !value;
    table.values.set(key, value?.[2] ?? "[]");
  }
  if (array) invalid("Unterminated string list in " + label + ".");
  return tables;
}

function simpleString(value: string | undefined): string {
  return value && quoted.test(value) && !value.includes("\\") ? value.slice(1, -1) : "";
}

function lockPackages(lock: string): Map<string, string> {
  const [top, ...packages] = manifestTables(lock, "Cargo.lock", /^\s*\[\[(package)\]\]\s*(?:#.*)?$/);
  if (top.values.size !== 1 || !/^[34]$/.test(top.values.get("version") ?? "") || !packages.length)
    invalid("Use Cargo.lock version 3 or 4 for vendored Cargo inputs.");
  const locked = new Map<string, string>();
  for (const { values } of packages) {
    const name = simpleString(values.get("name"));
    const release = simpleString(values.get("version"));
    if (!packageName.test(name) || !version.test(release) ||
        [...values.keys()].some(key => !["name", "version", "source", "checksum", "dependencies"].includes(key)) ||
        (values.has("dependencies") && !values.get("dependencies")!.startsWith("[")))
      invalid("Unsupported package entry in Cargo.lock.");
    if (!values.has("source") && !values.has("checksum")) continue;
    const checksum = simpleString(values.get("checksum"));
    const id = name + "@" + release;
    if (simpleString(values.get("source")) !== registry || !sha256.test(checksum) || locked.has(id))
      invalid("Expected a unique crates.io source and package checksum in Cargo.lock for " + id + ".");
    locked.set(id, checksum);
  }
  return locked;
}

function vendorPackage(manifest: string, label: string): string {
  const tables = manifestTables(manifest, label,
    /^\s*\[(package|lib|features|dependencies(?:\.[a-zA-Z0-9_-]+)?|badges\.[a-zA-Z0-9_-]+)\]\s*(?:#.*)?$/);
  const metadata = new Set(["name", "version", "edition", "rust-version", "description", "license",
    "repository", "homepage", "documentation", "authors", "keywords", "categories", "exclude", "include"]);
  const disabled = new Set(["build", "autolib", "autobins", "autoexamples", "autotests", "autobenches", "publish"]);
  const seen = new Set<string>();
  let id = "";
  for (const { name, values } of tables) {
    if (seen.has(name) || (!name && values.size)) invalid("Unsupported tables in " + label + ".");
    seen.add(name);
    if (name === "package") {
      const pkgName = simpleString(values.get("name"));
      const release = simpleString(values.get("version"));
      if (!packageName.test(pkgName) || !version.test(release))
        invalid("Expected a crate name and version in " + label + ".");
      id = pkgName + "@" + release;
    }
    for (const [key, value] of values) {
      const string = simpleString(value);
      if (name === "package" && (metadata.has(key) || (disabled.has(key) && value === "false"))) continue;
      if (name === "package" && (key === "readme" || key === "license-file") && (value === "false" || string)) {
        if (string) vendorPath("vendor/metadata/" + string);
        continue;
      }
      if (name === "lib" && ((key === "path" && string === "src/lib.rs") ||
          (key === "name" && /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(string)) ||
          (["test", "doctest", "bench", "doc", "harness"].includes(key) && /^(?:true|false)$/.test(value)) ||
          (key === "crate-type" && /^\[\s*(?:"rlib"|'rlib')\s*,?\s*\]$/.test(value)))) continue;
      if (name === "features" && value.startsWith("[")) continue;
      if (name.startsWith("badges.") && quoted.test(value)) continue;
      if (name === "dependencies" && string) continue;
      if (name.startsWith("dependencies.") &&
          ((["version", "package"].includes(key) && string) ||
           (["optional", "default-features"].includes(key) && /^(?:true|false)$/.test(value)) ||
           (key === "features" && value.startsWith("[")))) continue;
      invalid("Unsupported vendored Cargo manifest entry " + key + " in " + label + ".");
    }
  }
  if (!id) invalid("Missing [package] in " + label + ".");
  return id;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function vendorChecksums(code: string | undefined, label: string) {
  let metadata: unknown;
  try {
    metadata = JSON.parse(code ?? "");
  } catch {
    invalid("Missing or invalid checksum metadata in " + label + ".");
  }
  if (!record(metadata) || Object.keys(metadata).length !== 2 || !record(metadata.files) ||
      typeof metadata.package !== "string" || !sha256.test(metadata.package))
    invalid("Invalid vendored Cargo checksum metadata in " + label + ".");
  return { files: metadata.files, package: metadata.package };
}

export function validateCargoVendor(files: VendorFile[], lock: string,
  hasExternalInputs?: (code: string) => boolean): void {
  const locked = lockPackages(lock);
  const spellings = new Map<string, string>();
  const packages = new Map<string, Map<string, string>>();
  let bytes = 0;
  if (files.length > maxFiles) invalid("Too many vendored Cargo files.");
  for (const { name, code } of files) {
    const parts = vendorPath(name);
    if (parts.length < 3) invalid("Expected a package directory in each vendor path.");
    let path = "";
    for (const segment of parts) {
      path += "/" + segment;
      const folded = path.toLowerCase();
      if (spellings.has(folded) && spellings.get(folded) !== path)
        invalid("Vendored Cargo path has a case collision.");
      spellings.set(folded, path);
    }
    const size = Buffer.byteLength(code);
    bytes += size;
    if (size > maxFileSize || bytes > maxBytes) invalid("Vendored Cargo files exceed size limits.");
    const [, pkg, ...inner] = parts;
    const key = inner.join("/");
    const contents = packages.get(pkg) ?? new Map<string, string>();
    if (contents.has(key)) invalid("Duplicate vendored Cargo path.");
    contents.set(key, code);
    packages.set(pkg, contents);
  }
  for (const [directory, contents] of packages) {
    const label = "vendor/" + directory;
    const checksums = vendorChecksums(contents.get(".cargo-checksum.json"), label);
    if (Object.keys(checksums.files).length !== contents.size - 1)
      invalid("Vendored Cargo checksum file set differs in " + label + ".");
    const manifest = contents.get("Cargo.toml");
    if (!manifest || !contents.has("src/lib.rs")) invalid("Expected Cargo.toml and src/lib.rs in " + label + ".");
    const id = vendorPackage(manifest, label + "/Cargo.toml");
    if (locked.get(id) !== checksums.package) invalid("Vendored package checksum does not match Cargo.lock for " + id + ".");
    locked.delete(id);
    for (const [name, code] of contents) {
      if (name === ".cargo-checksum.json") continue;
      if (!Object.hasOwn(checksums.files, name) || checksums.files[name] !== createHash("sha256").update(code).digest("hex"))
        invalid("Vendored Cargo checksum mismatch for " + label + "/" + name + ".");
      if (/^build\.rs$/i.test(name)) invalid("Vendored Cargo build scripts are unsupported.");
      if (/\.rs$/i.test(name) && hasExternalInputs?.(code))
        invalid("Unsupported external Rust source inputs in " + label + "/" + name + ".");
    }
  }
  if (locked.size) invalid("Vendor directory must contain every crates.io package in Cargo.lock.");
}
