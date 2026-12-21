import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, cpSync, existsSync, linkSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildCargo, cargoVersion, formatCargoRegression, snapshotCargo } from "../../src/rewa/cargo.js";
import { review } from "../../src/rewa/review.js";

const manifest = '[package]\nname = "demo-port"\nversion = "0.1.0"\nedition = "2021"\n';
const lockfile = 'version = 3\n\n[[package]]\nname = "demo-port"\nversion = "0.1.0"\n';
const driver = 'mod port;\nfn main() { println!("{}", port::escape("hello")); }\n';
const workspaceManifest = '[workspace]\nresolver = "2"\nmembers = [\n  "crates/port", # the entry point\n  "crates/helper",\n]\n';
const workspaceLock = 'version = 3\n\n[[package]]\nname = "helper"\nversion = "0.1.0"\n\n[[package]]\nname = "port"\nversion = "0.1.0"\ndependencies = ["helper"]\n';
const localDependency = '[dependencies]\nhelper = { path = "../helper" }\n';
let temp: string;
let candidate: string;
let scratch: string;

beforeEach(() => {
  temp = mkdtempSync(join(tmpdir(), "rewa-cargo-test-"));
  candidate = join(temp, "candidate");
  scratch = join(temp, "scratch");
  mkdirSync(join(candidate, "src", "nested"), { recursive: true });
  mkdirSync(scratch);
  writeFileSync(join(candidate, "Cargo.toml"), manifest);
  writeFileSync(join(candidate, "Cargo.lock"), lockfile);
  writeFileSync(join(candidate, "src", "lib.rs"), "mod nested; pub use nested::escape;");
  writeFileSync(join(candidate, "src", "nested", "mod.rs"), 'pub fn escape(x: &str) -> String { format!("nested: {x}") }');
});

afterEach(() => rmSync(temp, { recursive: true, force: true }));

function workspace(dependency = localDependency, rootManifest = workspaceManifest) {
  const path = join(temp, "workspace");
  writeWorkspacePackage("port", 'pub fn escape(value: &str) -> String { helper::decorate(value) }', dependency);
  writeWorkspacePackage("helper", 'pub fn decorate(value: &str) -> String { format!("workspace: {value}") }');
  writeFileSync(join(path, "Cargo.toml"), rootManifest);
  writeFileSync(join(path, "Cargo.lock"), workspaceLock);
  return path;

  function writeWorkspacePackage(name: string, source: string, extra = "") {
    const crate = join(path, "crates", name);
    mkdirSync(join(crate, "src"), { recursive: true });
    writeFileSync(join(crate, "Cargo.toml"), manifest.replace("demo-port", name) + extra);
    writeFileSync(join(crate, "src", "lib.rs"), source);
  }
}

describe("Cargo snapshot", () => {
  it("binds the manifest, lockfile and nested modules in sorted order", () => {
    const read: string[] = [];
    expect(snapshotCargo(candidate, path => read.push(path)).map(file => file.name)).toEqual([
      "Cargo.lock", "Cargo.toml", "src/lib.rs", "src/nested/mod.rs",
    ]);
    expect(read.sort()).toEqual([
      join(candidate, "Cargo.lock"), join(candidate, "Cargo.toml"),
      join(candidate, "src", "lib.rs"), join(candidate, "src", "nested", "mod.rs"),
    ]);
  });

  it.each([
    '\n[dependencies]\nlocal = { path = "../outside" }',
    '\n[dependencies]\nexternal = "1.0"',
    '\n[workspace]\nmembers = ["../outside"]',
    '\nbuild = "outside.rs"',
    '\n[lib]\npath = "../outside.rs"',
    '\n[lib]\nproc-macro = true',
    '\n[target."cfg(unix)".dependencies]\nexternal = "1"',
  ])("refuses Cargo directives that can add unpinned inputs", unsafe => {
    writeFileSync(join(candidate, "Cargo.toml"), manifest + unsafe);
    expect(() => snapshotCargo(candidate)).toThrow(expect.objectContaining({ kind: "unsupported-candidate" }));
  });

  it("refuses build.rs and missing locks", () => {
    const build = join(candidate, "build.rs");
    writeFileSync(build, "fn main() {}");
    expect(() => snapshotCargo(candidate)).toThrow(expect.objectContaining({ kind: "unsupported-candidate" }));
    rmSync(build);
    rmSync(join(candidate, "Cargo.lock"));
    expect(() => snapshotCargo(candidate)).toThrow(expect.objectContaining({ kind: "unsupported-candidate" }));
  });

  it("refuses a hard link to a file outside the input and source path overrides", () => {
    const outside = join(temp, "outside.rs");
    writeFileSync(outside, "");
    const linked = join(candidate, "src", "outside.rs");
    linkSync(outside, linked);
    expect(() => snapshotCargo(candidate)).toThrow(expect.objectContaining({ kind: "unsupported-candidate" }));
    rmSync(linked);
    writeFileSync(join(candidate, "src", "lib.rs"), '#[cfg_attr(all(), path /* outer /* nested */ comment */ = "../outside.rs")] mod outside;');
    expect(() => snapshotCargo(candidate)).toThrow(expect.objectContaining({ kind: "unsupported-candidate" }));
  });

  it("accepts ordinary path and env identifiers, strings and comments", () => {
    const code = 'pub fn escape(path: &str) -> String { let env = r#"#[path] include! env!"#; /* path */ format!("{path} {env}") }';
    writeFileSync(join(candidate, "src", "lib.rs"), code);
    expect(snapshotCargo(candidate)).toContainEqual({ name: "src/lib.rs", code });
  });

  it("accepts module and helper identifiers shared by Rust built-in macros", () => {
    const code = "mod include; fn asm(value: &str) -> String { include::include(value) } pub use include::include as escape;";
    writeFileSync(join(candidate, "src", "lib.rs"), code);
    writeFileSync(join(candidate, "src", "include.rs"), "pub fn include(value: &str) -> String { value.to_owned() }");
    expect(snapshotCargo(candidate)).toContainEqual({ name: "src/lib.rs", code });
  });

  it.each([
    'include /* Rust permits comments before the macro delimiter */ !("../outside.rs");',
    'const TEXT: &str = include_str!("../outside.txt");',
    'use std::include_bytes as read; static DATA: &[u8] = read!("../outside.txt");',
    'std::arch::global_asm!(".incbin \\"outside.bin\\"");',
    'const HOME: &str = env!("HOME");',
  ])("refuses source, assembler and environment macros", unsafe => {
    writeFileSync(join(candidate, "src", "lib.rs"), unsafe);
    expect(() => snapshotCargo(candidate)).toThrow(expect.objectContaining({ kind: "unsupported-candidate" }));
  });

  it("refuses linked source directories before reading their files", () => {
    const outside = join(temp, "outside");
    mkdirSync(outside);
    symlinkSync(outside, join(candidate, "src", "outside"), process.platform === "win32" ? "junction" : "dir");
    expect(() => snapshotCargo(candidate)).toThrow(expect.objectContaining({ kind: "unsupported-candidate" }));
  });

  it("omits local build output and the root-level standalone reproducer", () => {
    const inputs = snapshotCargo(candidate);
    mkdirSync(join(candidate, "target"));
    writeFileSync(join(candidate, "target", "cache"), "artifact");
    writeFileSync(join(candidate, "rewa_regression.rs"), driver);
    expect(snapshotCargo(candidate)).toEqual(inputs);
  });

  it("refuses fabricated snapshots that can write outside scratch", () => {
    const files = [...snapshotCargo(candidate), { name: "../escape.rs", code: "" }];
    expect(() => buildCargo(scratch, files, driver)).toThrow(expect.objectContaining({ kind: "unsupported-candidate" }));
    expect(existsSync(join(temp, "escape.rs"))).toBe(false);
  });

  it("binds every workspace member and the root lock", () => {
    expect(snapshotCargo(workspace()).map(file => file.name)).toEqual([
      "Cargo.lock", "Cargo.toml", "crates/helper/Cargo.toml", "crates/helper/src/lib.rs",
      "crates/port/Cargo.toml", "crates/port/src/lib.rs",
    ]);
  });

  it.each(['../../outside', '../../../outside', 'C:/outside', '../unknown'])("refuses unresolved or escaping path dependency %s", path => {
    expect(() => snapshotCargo(workspace(localDependency.replace("../helper", path)))).toThrow(
      expect.objectContaining({ kind: "unsupported-candidate" }),
    );
  });

  it.each(["crates/*", "../outside"])("refuses non-explicit or escaping workspace member %s", path => {
    expect(() => snapshotCargo(workspace(localDependency, workspaceManifest.replace("crates/helper", path)))).toThrow(
      expect.objectContaining({ kind: "unsupported-candidate" }),
    );
  });

  it("refuses config and build scripts in workspace members", () => {
    const port = workspace();
    const member = join(port, "crates", "helper");
    const script = join(member, "build.rs");
    writeFileSync(script, "fn main() {}");
    expect(() => snapshotCargo(port)).toThrow(expect.objectContaining({ kind: "unsupported-candidate" }));
    rmSync(script);
    mkdirSync(join(member, ".cargo"));
    writeFileSync(join(member, ".cargo", "config.toml"), '[build]\nrustc-wrapper = "wrapper"');
    expect(() => snapshotCargo(port)).toThrow(expect.objectContaining({ kind: "unsupported-candidate" }));
  });

  it("requires a selected member in a workspace with multiple packages", () => {
    const files = snapshotCargo(workspace());
    for (const member of [undefined, "missing"]) {
      expect(() => buildCargo(scratch, files, driver, member)).toThrow(expect.objectContaining({ kind: "invalid-input" }));
    }
  });
});

const installed = ["cargo", "rustc"].every(tool =>
  spawnSync(tool, ["--version"], { env: { ...process.env, RUSTUP_AUTO_INSTALL: "0" } }).status === 0);

describe.skipIf(!installed)("offline Cargo compilation", () => {
  it("returns source locations and diagnostic codes for the selected Cargo package", () => {
    const path = workspace();
    writeFileSync(join(path, "crates", "helper", "src", "lib.rs"),
      'pub fn decorate(value: &str) -> String { let _text = "Hải Phòng 😀"; value }');
    expect(review({target: "cargo", suite: "escape", member: "port", candidate: path, runsDir: join(temp, "runs")}))
      .toMatchObject({decision: "incomplete", exitCode: 3, failure: {kind: "build-failure", diagnostics: [
        {code: "E0308", level: "error", message: "mismatched types", spans: expect.arrayContaining([
          expect.objectContaining({file: "crates/helper/src/lib.rs", lineStart: 1, primary: true}),
        ])},
      ]}});
  }, 30000);
  it("runs a selected member by linking its in-workspace path dependency", () => {
    const port = workspace();
    const files = snapshotCargo(port);
    const { binary, compileRegression } = buildCargo(scratch, files, driver, "port");
    expect(spawnSync(binary, [], { encoding: "utf8" }).stdout.trim()).toBe("workspace: hello");
    const source = 'mod port;\nfn main() { assert_eq!(port::escape("a"), "workspace: a"); }';
    const regression = formatCargoRegression(files, source, "port");
    expect(regression).toContain("--package port");
    expect(regression).toContain("--message-format=json");
    expect(spawnSync(compileRegression(regression)).status).toBe(0);
    expect(snapshotCargo(port)).toEqual(files);
    expect(existsSync(join(port, "target"))).toBe(false);
  });

  it("replays a workspace reproducer with an offline registry source replacement", () => {
    const port = workspace(localDependency + 'fixture_dep = { version = "=1.2.3", default-features = false, features = ["prefix"] }\n');
    const dep = join(port, "vendor", "fixture_dep-1.2.3");
    const checksum = "62".repeat(32);
    const contents = {
      "Cargo.toml": manifest.replace("demo-port", "fixture_dep").replace("0.1.0", "1.2.3") + "[features]\nprefix = []\n",
      "src/lib.rs": '#[cfg(feature = "prefix")] pub fn prefix() -> &\'static str { "vendored" }',
    };
    mkdirSync(join(dep, "src"), { recursive: true });
    for (const [name, code] of Object.entries(contents)) writeFileSync(join(dep, name), code);
    writeFileSync(join(dep, ".cargo-checksum.json"), JSON.stringify({ package: checksum, files: Object.fromEntries(
      Object.entries(contents).map(([name, code]) => [name, createHash("sha256").update(code).digest("hex")]),
    ) }));
    writeFileSync(join(port, "Cargo.lock"), workspaceLock.replace('["helper"]', '["fixture_dep", "helper"]') + [
      "", "[[package]]", 'name = "fixture_dep"', 'version = "1.2.3"',
      'source = "registry+https://github.com/rust-lang/crates.io-index"', 'checksum = "' + checksum + '"', "",
    ].join("\n"));
    writeFileSync(join(port, "crates", "port", "src", "lib.rs"),
      'pub fn escape(value: &str) -> String { format!("{} {}", fixture_dep::prefix(), helper::decorate(value)) }');
    const files = snapshotCargo(port);
    const actual = buildCargo(scratch, files, driver, "port");
    expect(spawnSync(actual.binary, [], { encoding: "utf8" }).stdout.trim()).toBe("vendored workspace: hello");
    const source = 'mod port;\nfn main() { assert_eq!(port::escape("a"), "vendored workspace: a"); }';
    const regression = formatCargoRegression(files, source, "port");
    expect(spawnSync(actual.compileRegression(regression)).status).toBe(0);

    const lines = regression.split("\n");
    const configIndex = lines.indexOf("// [source.crates-io]");
    const target = join(port, "target");
    mkdirSync(target);
    writeFileSync(join(target, "rewa-vendor.toml"), lines.slice(configIndex, configIndex + 4).map(line => line.slice(3)).join("\n"));
    writeFileSync(join(port, "rewa_regression.rs"), regression);
    const cargoArgs = lines.find(line => line.startsWith("// cargo build "))!.slice(9).split(" ");
    const local = spawnSync("cargo", cargoArgs, { cwd: port, encoding: "utf8" });
    expect(local.status, local.stderr).toBe(0);
    const rlibs = local.stdout.split(/\r?\n/).filter(line => line.startsWith("{")).flatMap(line => {
      const message = JSON.parse(line);
      return message.reason === "compiler-artifact" ? message.filenames as string[] : [];
    }).filter(filename => filename.endsWith(".rlib"));
    const rustcArgs = lines.find(line => line.startsWith("// rustc "))!.slice(9).split(" ");
    const executable = process.platform === "win32" ? "check.exe" : "check";
    const search = [...new Set(rlibs.map(dirname))].flatMap(dir => ["-L", "dependency=" + dir]);
    const native = spawnSync("rustc", [...rustcArgs, ...search], { cwd: port, encoding: "utf8" });
    expect(native.status, native.stderr).toBe(0);
    // The emitted -o name must be the binary the documented command runs.
    expect(rustcArgs.slice(-2)).toEqual(["-o", "target/" + executable]);
    expect(spawnSync(join(target, executable)).status).toBe(0);
    expect(snapshotCargo(port)).toEqual(files);
  });

  it("uses the library export from the driver and the reproducer without writing to the candidate", () => {
    const files = snapshotCargo(candidate);
    const { binary, compileRegression } = buildCargo(scratch, files, driver);
    const run = spawnSync(binary, [], { encoding: "utf8" });
    expect(run.stderr).toBe("");
    expect(run.status).toBe(0);
    expect(run.stdout.trim()).toBe("nested: hello");
    const regression = formatCargoRegression(files, '// rustc standalone\nmod port;\nfn main() { assert_eq!(port::escape("bye"), "nested: bye"); }');
    expect(regression).toContain("port=target/debug/libdemo_port.rlib");
    expect(spawnSync(compileRegression(regression)).status).toBe(0);
    expect(snapshotCargo(candidate)).toEqual(files);
    expect(existsSync(join(candidate, "target"))).toBe(false);
    expect(cargoVersion()).toMatch(/cargo [\s\S]+rustc [\s\S]+host:/);
  });

  it("fails closed when Cargo would update the lockfile", () => {
    writeFileSync(join(candidate, "Cargo.toml"), manifest.replace("0.1.0", "0.2.0"));
    const files = snapshotCargo(candidate);
    expect(() => buildCargo(scratch, files, driver)).toThrow(expect.objectContaining({ kind: "build-failure" }));
    expect(snapshotCargo(candidate)).toEqual(files);
  });

  it("replays the caller receipt after a native build and a copied reproducer", () => {
    const port = join(temp, "integer-port");
    cpSync("review/integer/cargo/bad", port, { recursive: true });
    const settings = {
      suite: "integer" as const, target: "cargo" as const, candidate: port,
      runsDir: join(temp, "runs"), sessions: 0, randomCalls: 0,
    };
    const first = review(settings);
    expect(first).toMatchObject({ decision: "failed", regression: expect.any(String) });
    copyFileSync(first.regression!, join(port, "rewa_regression.rs"));
    const localBuild = spawnSync("cargo", ["build", "--frozen", "--lib", "--target-dir", join(port, "target")], {
      cwd: port, encoding: "utf8",
    });
    expect(localBuild.status, localBuild.stderr).toBe(0);
    expect(review({ ...settings, verify: first.receipt })).toMatchObject({
      decision: "failed", verified: true, candidateSha256: first.candidateSha256,
    });
  });
});
