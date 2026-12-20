/**
 * The published npm package carries only what runs: the compiled CLI and MCP
 * server, the runner harnesses, the Catalog templates and the plugin shells.
 * `npm pack --dry-run --json` lists exactly what `npm publish` would upload.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");

function npm(args: string[]): string {
  // shell: true so Windows finds npm.cmd; the arguments are fixed strings.
  const r = spawnSync("npm", args, { cwd: REPO, encoding: "utf8", shell: true, maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`npm ${args.join(" ")} exited ${r.status}: ${r.stderr}`);
  return r.stdout;
}

const comparison = [
  "bench/upstream-compare/rust-hh/gate.json",
  "bench/upstream-compare/rust-hh/candidate/port.rs",
  "bench/upstream-compare/rust-hh/escape.ts",
  "bench/upstream-compare/rust-hh/hh-calls.jsonl",
  "bench/upstream-compare/rust-hh/rewa_regression.rs",
];

let files: string[] = [];

beforeAll(() => {
  // A clean checkout runs the tests before the build; the package lists dist/ only once it exists.
  if (!existsSync(join(REPO, "dist", "toolkit-cli.js"))) npm(["run", "build"]);
  const out = npm(["pack", "--dry-run", "--json", "--ignore-scripts"]);
  const [pack] = JSON.parse(out.slice(out.indexOf("["))) as Array<{ files: Array<{ path: string }> }>;
  files = pack.files.map((f) => f.path.replace(/\\/g, "/"));
}, 180_000);

describe("npm package contents", () => {
  it("includes the entry points, harnesses, templates, plugins, README and LICENSE", () => {
    for (const required of [
      "package.json",
      "README.md",
      "LICENSE",
      "THIRD_PARTY_NOTICES.md",
      "docs/agents.md",
      "docs/upgrade.md",
      "docs/parity-with-upstream.md",
      "bench/upstream-compare/README.md",
      "bench/upstream-compare/results.json",
      ...comparison,
      "dist/toolkit-cli.js",
      "dist/mcp/main.js",
      "dist/mcp/rewa-mcp.js",
      "dist/rewa/project.js",
      "dist/toolkit-cli/commands/project.js",
      "dist/cli.js",
      "harness/node/runner.mjs",
      "harness/python/twinport_scan.py",
      "harness/go/go.mod",
      "try.mjs",
      "skills/rewa-review/SKILL.md",
      "dist/rewa/review.js",
      "dist/rewa/sequence.js",
      "dist/rewa/escape-targets.js",
      "dist/rewa/cargo.js",
      "dist/rewa/cargo-deps.js",
      "review/integer/contract.json",
      "review/integer/oracle.cjs",
      "review/integer/cargo/good/Cargo.lock",
      "review/integer/cargo/bad/src/lib.rs",
      "review/escape/cargo/good/Cargo.toml",
      "review/escape/unicode.json",
      "review/escape/rust/good/port.rs",
      "review/escape/rust/bad/port.rs",
      "review/escape/python/good/port.py",
      "review/escape/python/bad/port.py",
      "review/escape/main.go",
      "review/date/oracle.cjs",
      "examples/recovered/Recovered.cs",
      "examples/second/rewa.contract.json",
    ]) {
      expect(files, required).toContain(required);
    }
    for (const dir of ["templates/skills/", "templates/agents/", "plugins/claude/", "plugins/codex/", "plugins/cursor/"]) {
      expect(files.some((f) => f.startsWith(dir)), dir).toBe(true);
    }
  });

  it("leaves out tests, docs, site, specs, benchmark data and local files", () => {
    expect(files.filter(f => /\.(?:html?|log|zip|exe|pyc)$/i.test(f))).toEqual([]);
    const forbidden = /^(tests|docs|site|\.kiro|bench|src|scripts|demo|vendor|dist-scripts|node_modules)\/|^\.env|\.test\.js$|\.map$/;
    // The README links to a few top-level documents; they ship, the rest of docs/ and bench/ does not.
    const linked = new Set([...comparison, "docs/agents.md", "docs/upgrade.md", "docs/parity-with-upstream.md", "bench/upstream-compare/README.md", "bench/upstream-compare/results.json", "docs/README.md", "docs/project.md", "docs/architecture.md", "docs/roadmap.md", "docs/benchmark-plan.md", "docs/legacy/migration-agent.md", "bench/fixed-candidates/README.md"]);
    expect(files.filter((f) => forbidden.test(f) && !linked.has(f))).toEqual([]);
    expect(files.filter((f) => f.startsWith("bench/paired/") || f.includes("/target/") || f.includes("/.cache/") || f.startsWith("runs/"))).toEqual([]);
  });
});
