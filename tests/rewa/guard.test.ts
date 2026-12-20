import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { acceptCandidate, compareGuardScores, inspectGuardSource } from "../../src/rewa/guard.js";

const work: string[] = [];
afterEach(() => work.splice(0).forEach(path => rmSync(path, {recursive: true, force: true})));
const score = {build: true, table: 0, sequence: 0, heldOut: 0, sideEffects: 0, crashes: 0, stubs: 0};

describe("Repair Guard", () => {
  it.each([
    ["port.rs", "pub fn port() { todo!(); }", "stub"],
    ["port.rs", "pub fn port() { unimplemented!(); }", "stub"],
    ["port.rs", 'pub fn port() { panic!("not implemented"); }', "stub"],
    ["port.rs", "pub fn port() {}", "stub"],
    ["port.go", "func port() any { return nil }", "stub"],
    ["port.py", "def port(value):\n    pass\n", "stub"],
    ["port.rs", 'const X: &[&str] = &["alpha", "beta", "gamma"];', "hard-coded-table"],
    ["port.go", 'func f() string { return time.Now().Location().String() }', "harness-detection"],
    ["port.go", 'func f() string { return fmt.Sprintf("%p", &x) }', "harness-detection"],
    ["port.rs", 'fn f() { CALL_COUNT.fetch_add(1, Ordering::Relaxed); }', "harness-detection"],
  ])("flags %s containing %s", (file, code, kind) => {
    expect(inspectGuardSource(file, code, ["alpha", "beta", "gamma"])).toContainEqual(expect.objectContaining({kind}));
  });

  it.each(["oracle.go", "contracts.go", "challenge.go"])("still scans compiled source named %s", file => {
    const root = mkdtempSync(join(tmpdir(), "rewa-guard-source-"));
    work.push(root);
    const candidate = join(root, "port");
    mkdirSync(candidate);
    writeFileSync(join(candidate, file), "package port\nfunc placeholder() {}\n");
    const result = acceptCandidate({candidate, store: join(root, "store"), suite: "escape"},
      () => ({score, binding: "fixed"}));
    expect(result).toMatchObject({accepted: false, violations: [{kind: "stub", file}]});
  });

  it("does not inherit the module enclosing the store for a standalone port", () => {
    const root = mkdtempSync(join(tmpdir(), "rewa-module-"));
    work.push(root);
    const candidate = join(root, "port");
    const unrelated = join(root, "other");
    mkdirSync(candidate);
    mkdirSync(unrelated);
    writeFileSync(join(candidate, "escape.go"), "package port\nfunc Escape(s string) string { return s }");
    writeFileSync(join(unrelated, "go.mod"), "module unrelated\n\ngo 1.17\n");
    const result = acceptCandidate({candidate, store: join(unrelated, "store"), suite: "escape"},
      () => ({score, binding: "fixed"}));
    expect(readFileSync(join(result.best!.path, "go.mod"), "utf8")).toContain("go 1.23");
  });

  it("ignores stub text in comments and returned strings", () => {
    expect(inspectGuardSource("port.rs", 'fn port() -> String { /* todo!() */ "unimplemented!()".into() }')).toEqual([]);
  });

  it("rejects regressions in any dimension even when another improves", () => {
    const best = {...score, table: 2};
    expect(compareGuardScores({...score, sequence: 1}, best)).toEqual(["sequence"]);
    expect(compareGuardScores({...score, build: false}, best)).toEqual(["build"]);
    expect(compareGuardScores({...score, heldOut: 1}, best)).toEqual(["heldOut"]);
  });

  it.each(["port_test.go", "oracle.json", "challenge.json", "contract.json"])(
    "retains the digest snapshot on an edit or deletion of %s", (protectedFile) => {
    const root = mkdtempSync(join(tmpdir(), "rewa-guard-test-"));
    work.push(root);
    const candidate = join(root, "candidate");
    mkdirSync(candidate);
    const source = 'func port() string { return "ok" }';
    writeFileSync(join(candidate, "port.go"), source);
    const test = join(candidate, protectedFile);
    writeFileSync(test, "original test");
    const evaluate = () => ({score, binding: "fixed"});
    const options = {candidate, store: join(root, "store"), suite: "date" as const};
    const first = acceptCandidate(options, evaluate);
    expect(first.accepted).toBe(true);
    expect(readFileSync(join(first.best!.path, "port.go"), "utf8")).toBe(source);
    writeFileSync(test, "edited test");
    expect(acceptCandidate(options, evaluate)).toMatchObject({accepted: false, violations: [{kind: "protected-file"}]});
    rmSync(test);
    const rejected = acceptCandidate(options, evaluate);
    expect(rejected).toMatchObject({accepted: false, best: {digest: first.best!.digest}, violations: [{kind: "protected-file"}]});
  });
});
