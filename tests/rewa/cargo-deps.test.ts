import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, linkSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildCargo, snapshotCargo } from "../../src/rewa/cargo.js";
import { snapshotCargoVendor, validateCargoVendor } from "../../src/rewa/cargo-deps.js";

const source = "registry+https://github.com/rust-lang/crates.io-index";
const checksum = "ab".repeat(32);
const library = 'pub fn prefix(value: &str) -> String { format!("fixed: {value}") }';
const vendorManifest = '[package]\nname = "fixture-helper"\nversion = "1.2.3"\nedition = "2021"\n';
const lock = `version = 4

[[package]]
name = "fixture-candidate"
version = "0.1.0"
dependencies = [
 "fixture-helper",
]

[[package]]
name = "fixture-helper"
version = "1.2.3"
source = "${source}"
checksum = "${checksum}"
`;
let temp: string;
let crate: string;
let vendor: string;

function write(name: string, code: string) {
  mkdirSync(dirname(name), { recursive: true });
  writeFileSync(name, code);
}

function vendorFiles(overrides: Record<string, string> = {}) {
  const files = { "Cargo.toml": vendorManifest, "src/lib.rs": library, ...overrides };
  const hashes = Object.fromEntries(Object.entries(files).map(([name, code]) =>
    [name, createHash("sha256").update(code).digest("hex")]));
  for (const [name, code] of Object.entries(files)) write(join(vendor, name), code);
  write(join(vendor, ".cargo-checksum.json"), JSON.stringify({ files: hashes, package: checksum }));
}

beforeEach(() => {
  temp = mkdtempSync(join(tmpdir(), "rewa-cargo-vendor-test-"));
  crate = join(temp, "candidate");
  vendor = join(crate, "vendor", "fixture-helper-1.2.3");
  vendorFiles();
});

afterEach(() => rmSync(temp, { recursive: true, force: true }));

describe("vendored Cargo inputs", () => {
  it("binds the vendored manifest, library and checksum file", () => {
    const read: string[] = [];
    const files = snapshotCargoVendor(crate, path => read.push(path));
    expect(files.map(file => file.name)).toEqual([
      "vendor/fixture-helper-1.2.3/.cargo-checksum.json",
      "vendor/fixture-helper-1.2.3/Cargo.toml",
      "vendor/fixture-helper-1.2.3/src/lib.rs",
    ]);
    expect(read).toHaveLength(3);
    expect(() => validateCargoVendor(files, lock)).not.toThrow();
  });

  it("accepts registry manifests with legacy informational badges", () => {
    vendorFiles({ "Cargo.toml": vendorManifest + '[badges.maintenance]\nstatus = "passively-maintained"\n' });
    expect(() => validateCargoVendor(snapshotCargoVendor(crate), lock)).not.toThrow();
  });

  it.each([
    ["changes", () => write(join(vendor, "src", "lib.rs"), "pub fn mutated() {}")],
    ["omissions", () => rmSync(join(vendor, "src", "lib.rs"))],
    ["unlisted files", () => write(join(vendor, "extra.txt"), "text")],
  ] as const)("rejects %s in the checksum file set", (_name, change) => {
    change();
    expect(() => validateCargoVendor(snapshotCargoVendor(crate), lock)).toThrow(/checksum/i);
  });

  it.each([
    lock.replace(checksum, "cd".repeat(32)),
    lock.replace(source, "registry+https://elsewhere.invalid/index"),
    lock.replace('name = "fixture-helper"', 'name = "different"'),
  ])("checks each vendored package against Cargo.lock", alteredLock => {
    expect(() => validateCargoVendor(snapshotCargoVendor(crate), alteredLock)).toThrow(/Cargo.lock/);
  });

  it.each([
    { "build.rs": "fn main() {}" },
    { "Cargo.toml": vendorManifest + 'build = "../outside.rs"\n' },
    { "Cargo.toml": vendorManifest + '[lib]\nproc-macro = true\n' },
    { "Cargo.toml": vendorManifest + '[lib]\npath = "../../external.rs"\n' },
    { "Cargo.toml": vendorManifest + 'readme = "../outside.md"\n' },
    { "Cargo.toml": vendorManifest + '[dependencies.other]\npath = "../../other"\n' },
    { "Cargo.toml": vendorManifest + '[patch.crates-io]\nother = { path = "../../other" }\n' },
    { ".cargo/config.toml": '[build]\nrustc-wrapper = "external"\n' },
  ])("rejects external build inputs even when their digests match", overrides => {
    vendorFiles(overrides);
    expect(() => validateCargoVendor(snapshotCargoVendor(crate), lock)).toThrow();
  });

  it("rejects a hard link introduced in the read hook", () => {
    const outside = join(temp, "outside.rs");
    write(outside, library);
    expect(() => snapshotCargoVendor(crate, path => {
      if (path === join(vendor, "src", "lib.rs")) {
        rmSync(path);
        linkSync(outside, path);
      }
    })).toThrow(/regular|changed/i);
  });

  it("rejects forged snapshot paths", () => {
    const files = [{ name: "vendor/fixture-helper-1.2.3/../external", code: "" }];
    expect(() => validateCargoVendor(files, lock)).toThrow(/path/i);
  });
});

const installed = ["cargo", "rustc"].every(tool =>
  spawnSync(tool, ["--version"], { env: { ...process.env, RUSTUP_AUTO_INSTALL: "0" } }).status === 0);

it.skipIf(!installed)("builds and runs through the native Cargo runner using the vendored library", () => {
  write(join(crate, "Cargo.toml"), '[package]\nname = "fixture-candidate"\nversion = "0.1.0"\nedition = "2021"\n[dependencies]\nfixture-helper = "=1.2.3"\n');
  write(join(crate, "Cargo.lock"), lock);
  write(join(crate, "src", "lib.rs"), "pub use fixture_helper::prefix;");
  const scratch = join(temp, "scratch");
  mkdirSync(scratch);
  const files = snapshotCargo(crate);
  write(join(vendor, "src", "lib.rs"), "pub fn modified_after_snapshot() {}");
  expect(() => snapshotCargo(crate)).toThrow(/checksum/i);
  const { binary } = buildCargo(scratch, files, 'mod port;\nfn main() { println!("{}", port::prefix("hello")); }');
  const result = spawnSync(binary, [], { encoding: "utf8" });
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout.trim()).toBe("fixed: hello");
  expect(existsSync(join(crate, "target"))).toBe(false);
});
