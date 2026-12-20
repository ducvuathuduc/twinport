// Regressions for the CLI findings of the independent examination:
// review --candidate . wrote runs/ into the candidate and broke the next verify,
// and the printed replay command depended on a global `rewa`. Each CLI run uses
// a temporary home, so the ~/.rewa/runs fallback never touches the real profile.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { shellLine } from "../../src/toolkit-cli/commands/review.js";

const ROOT = resolve(__dirname, "..", "..");
const TSX = pathToFileURL(createRequire(join(ROOT, "package.json")).resolve("tsx")).href;
const CLI = join(ROOT, "src", "rewa-cli.ts");
const go = spawnSync("go", ["version"]).status === 0;
const work = mkdtempSync(join(tmpdir(), "rewa cli paths "));
const home = join(work, "home");
mkdirSync(home);
afterAll(() => rmSync(work, { recursive: true, force: true, maxRetries: 3 }));
const env = { ...process.env, HOME: home, USERPROFILE: home };

function cli(cwd: string, ...args: string[]) {
  const r = spawnSync(process.execPath, ["--import", TSX, CLI, "review", ...args, "--json"], { cwd, env, encoding: "utf8" });
  return { status: r.status, json: r.stdout ? JSON.parse(r.stdout) : undefined, stderr: r.stderr };
}
function argv(cwd: string, a: string[]) {
  const r = spawnSync(a[0], a.slice(1).concat("--json"), { cwd, env, encoding: "utf8" });
  return { status: r.status, json: r.stdout ? JSON.parse(r.stdout) : undefined };
}
function manifest(dir: string): string {
  const h = createHash("sha256");
  for (const name of readdirSync(dir, { recursive: true }).map(String).sort()) {
    const p = join(dir, name);
    h.update(name + "\0" + (lstatSync(p).isFile() ? readFileSync(p).toString("hex") : "dir") + "\0");
  }
  return h.digest("hex");
}
// fs.cpSync in Node 22.23.5 on Windows creates a mangled name for non-ASCII
// destinations, so copy file by file.
function copy(name: string, from = "review/escape/good") {
  const dir = join(work, name);
  mkdirSync(dir);
  for (const f of readdirSync(join(ROOT, from))) copyFileSync(join(ROOT, from, f), join(dir, f));
  return dir;
}

it.skipIf(spawnSync("rustc", ["--version"]).status !== 0)("exposes the float suite in the public CLI", () => {
  const result = cli(work, "--suite", "float", "--target", "rust", "--example", "bad", "--sessions", "0",
    "--random-calls", "0", "--input=-0", "--runs-dir", join(work, "float-runs"));
  expect(result).toMatchObject({status:1, json:{suite:"float", witness:{value:"-0"},
    extra:{expected:["-0","",""], actual:["0","",""]}, regressionCheck:"fails on this candidate"}});
}, 60000);

describe.skipIf(!go)("review never changes the candidate it checks", () => {
  it("keeps the candidate byte-identical across review, verify and verify with --candidate .", () => {
    const dir = copy("dot");
    const before = manifest(dir);
    const first = cli(dir, "--suite", "escape", "--candidate", ".");
    expect(first.status).toBe(0);
    expect(first.json).toMatchObject({ decision: "passed", movedRuns: true });
    expect(first.json.runsDir).toBe(join(home, ".rewa", "runs"));
    expect(readdirSync(dir)).toEqual(["escape.go"]);
    const second = argv(work, first.json.replayArgv);
    expect(second).toMatchObject({ status: 0, json: { decision: "passed", verified: true } });
    const third = argv(dir, second.json.replayArgv);
    expect(third).toMatchObject({ status: 0, json: { verified: true } });
    expect(manifest(dir)).toBe(before);
  }, 240000);

  it("replays the explicit full schedule for a stateless candidate", () => {
    const dir = copy("schedule");
    const path = join(dir, "escape.go");
    const source = readFileSync(path, "utf8");
    writeFileSync(path, source.replace(/var htmlEscapes = ([\s\S]+?\r?\n\))/, "func replacer() *strings.Replacer { return $1 }")
      .replace("htmlEscapes.Replace", "replacer().Replace"));
    const args = ["--suite", "escape", "--candidate", dir, "--runs-dir", join(work, "schedule-runs")];
    const short = cli(work, ...args);
    expect(short).toMatchObject({status:0, json:{coverage:{scheduleMode:"short"}}});
    expect(argv(work, short.json.replayArgv)).toMatchObject({status:0,json:{verified:true,coverage:{scheduleMode:"short"}}});
    const full = cli(work, ...args, "--schedule", "full");
    expect(full).toMatchObject({status:0,json:{coverage:{scheduleMode:"full"}}});
    expect(full.json.replayArgv).toContain("--schedule");
    expect(argv(work, full.json.replayArgv)).toMatchObject({status:0,json:{verified:true,coverage:{scheduleMode:"full"}}});
    expect(cli(work, ...args, "--verify", full.json.receipt)).toMatchObject({status:4,json:{failure:{kind:"stale-evidence"}}});
  }, 120000);

  it("refuses --runs-dir equal to or inside the candidate and writes nothing", () => {
    const dir = copy("overlap");
    for (const runs of [".", "results", join(dir, "nested", "runs")]) {
      const r = cli(dir, "--suite", "escape", "--candidate", ".", "--runs-dir", runs);
      expect(r.status).toBe(2);
      expect(r.json).toMatchObject({ decision: "usage", failure: { kind: "output-inside-candidate" } });
    }
    expect(readdirSync(dir)).toEqual(["escape.go"]);
  }, 120000);

  it("explains a leftover runs folder instead of a generic flat-directory error", () => {
    const dir = copy("leftover");
    mkdirSync(join(dir, "runs"));
    const r = cli(work, "--suite", "escape", "--candidate", dir, "--runs-dir", join(work, "out"));
    expect(r.status).toBe(2);
    expect(r.json.reason).toContain("Found directory runs");
  }, 60000);

  it("accepts relative and absolute candidate paths for the same files", () => {
    const dir = copy("rel");
    const runs = join(work, "rel-runs");
    const a = cli(work, "--suite", "escape", "--candidate", relative(work, dir), "--runs-dir", runs);
    const b = cli(ROOT, "--suite", "escape", "--candidate", dir, "--runs-dir", runs);
    expect(a.json.candidateSha256).toBe(b.json.candidateSha256);
    expect([a.status, b.status]).toEqual([0, 0]);
  }, 120000);
});

describe.skipIf(!go)("replay commands run anywhere without a global install", () => {
  const odd = copy("port it's Việt & co");
  const runs = join(work, "runs with space");
  const elsewhere = join(work, "elsewhere");
  mkdirSync(elsewhere);

  it.each([["empty", ""], ["leading dash", "--bogus"], ["quotes", `"x" & 'y'`], ["unicode", "Người 👋"]])(
    "replays %s input from another directory through argv", (_, input) => {
      const r = cli(work, "--suite", "escape", "--candidate", odd, "--runs-dir", runs, "--input=" + input);
      expect(r.status, JSON.stringify(r.json?.reason ?? r.stderr)).toBe(0);
      expect(r.json.extra.input).toBe(input);
      expect(r.json.replayArgv[0]).toBe(process.execPath);
      expect(r.json.replayArgv).toContain("--input=" + input);
      if (process.platform === "win32") expect(Boolean(r.json.replayNote)).toBe(input.includes('"'));
      expect(argv(elsewhere, r.json.replayArgv)).toMatchObject({ status: 0, json: { verified: true, extra: { input } } });
    }, 120000);

  it("replays a negative date timestamp", () => {
    const date = copy("date port", "review/date/good");
    const r = cli(work, "--suite", "date", "--candidate", date, "--runs-dir", runs, "--input=-86400001");
    expect(r).toMatchObject({ status: 0, json: { extra: { expected: ["1969-12-30", "", ""] } } });
    expect(argv(elsewhere, r.json.replayArgv)).toMatchObject({ status: 0, json: { verified: true } });
  }, 120000);

  it.skipIf(process.platform !== "win32")("prints a PowerShell line that runs with spaces, apostrophes and Unicode", () => {
    const r = cli(work, "--suite", "escape", "--candidate", odd, "--runs-dir", runs);
    expect(r.json.replay).toBe(shellLine(r.json.replayArgv, "win32"));
    const ps = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", r.json.replay + " --json"], { cwd: elsewhere, env, encoding: "utf8" });
    expect(ps.status).toBe(0);
    expect(JSON.parse(ps.stdout)).toMatchObject({ verified: true });
  }, 120000);

  it("separates rechecking an invalid receipt from creating new evidence", () => {
    const dir = copy("stale");
    const r = cli(work, "--suite", "escape", "--candidate", dir, "--runs-dir", runs);
    writeFileSync(join(dir, "escape.go"), readFileSync(join(dir, "escape.go"), "utf8") + "\n");
    const stale = argv(elsewhere, r.json.replayArgv);
    expect(stale).toMatchObject({ status: 4, json: { decision: "invalid", failure: { kind: "stale-evidence" } } });
    expect(stale.json.next.verifyAgain.argv).toContain("--verify");
    expect(stale.json.next.newReview.argv).not.toContain("--verify");
    expect(stale.json.next.newReview.meaning).toContain("does not validate the old receipt");
    expect(argv(elsewhere, stale.json.next.newReview.argv)).toMatchObject({ status: 0, json: { decision: "passed", verified: false } });
  }, 180000);
});

describe("shell quoting", () => {
  it("quotes for POSIX sh and PowerShell", () => {
    const a = ["/usr/bin/node", "/opt/a b/rewa-cli.js", "review", "--input=it's"];
    expect(shellLine(a, "linux")).toBe("/usr/bin/node '/opt/a b/rewa-cli.js' review '--input=it'\\''s'");
    expect(shellLine(["C:\\n\\node.exe", "C:\\a b\\x.js", "--input="], "win32")).toBe("& C:\\n\\node.exe 'C:\\a b\\x.js' --input=");
    expect(shellLine(["C:\\node.exe", "--input=it's"], "win32")).toBe("& C:\\node.exe '--input=it''s'");
  });
});
