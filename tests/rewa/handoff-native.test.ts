import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { handoff } from "../../src/rewa/handoff.js";

const csc = join(process.env.SystemRoot ?? "", "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe");
const fixture = (file: string) => readFileSync(join("examples", "recovered", file), "utf8");
const enabled = process.platform === "win32" && process.env.REWA_TEST_NATIVE_HANDOFF === "1";

it.skipIf(!enabled)("compares a native C# reference, native C# reconstruction and generated Go", () => {
  const cwd = mkdtempSync(join(tmpdir(), "rewa-handoff-native-"));
  const env = { ...process.env, GOENV: "off", GOPROXY: "off", GOSUMDB: "off", GOTOOLCHAIN: "local", GOWORK: "off" };
  const run = (command: string, args: string[], input?: string) => {
    const result = spawnSync(command, args, { cwd, env, input, encoding: "utf8", windowsHide: true, timeout: 30_000 });
    if (result.error || result.status !== 0) throw Error(result.error?.message ?? result.stderr);
    return result.stdout.trim();
  };
  const save = (file: string, value: string) => writeFileSync(join(cwd, file), value);
  const compileCs = (name: string, source: string, type: string) => {
    save(name + ".cs", source);
    save("Runner.cs", fixture("Runner.cs").replaceAll("Rule.Charge", type + ".Charge"));
    run(csc, ["/nologo", "/out:" + name + ".exe", name + ".cs", "Runner.cs"]);
  };
  const compileGo = (name: string, source: string) => {
    save(name + ".go", source);
    run("go", ["build", "-o", name + ".exe", name + ".go", "runner.go"]);
  };
  try {
    const source = fixture("Recovered.cs");
    const evidencePath = process.env.REWA_TEST_EVIDENCE;
    const evidence = evidencePath ? JSON.parse(readFileSync(evidencePath, "utf8").replace(/^\uFEFF/, "")) : undefined;
    const preview = handoff(source, evidence);
    const wrongRecovery = source.replace("* 35", "* 36");
    const units = preview.probes;
    const input = units.join("\n") + "\n";
    save("runner.go", fixture("runner.go"));
    compileCs("reference", fixture("Reference.cs"), "Reference");
    compileCs("reconstruction", source, "Recovered");
    compileCs("wrongRecovery", wrongRecovery, "Recovered");
    compileGo("target", preview.go);
    compileGo("wrongRecoveryTarget", handoff(wrongRecovery).go);
    compileGo("wrongTarget", preview.go.replace(" + 249", " + 0"));
    const execute = (name: string) => {
      const values = run(join(cwd, name + ".exe"), [], input).split(/\r?\n/);
      expect(values).toHaveLength(units.length);
      return values;
    };
    const original = execute("reference");
    const collect = (reconstruction: string[], target: string[]) =>
      units.map((value, index) => ({ units: value, original: original[index], reconstruction: reconstruction[index], target: target[index] }));
    const reconstructed = execute("reconstruction");
    const matched = handoff(source, evidence, collect(reconstructed, execute("target")));
    expect(matched.decision).toBe("matched");
    if (evidencePath) expect(matched.evidenceId).toMatch(/^ev_/);
    const reconstructionError = handoff(wrongRecovery, evidence, collect(execute("wrongRecovery"), execute("wrongRecoveryTarget")));
    expect(reconstructionError.comparisons?.reconstruction.differences).toHaveLength(4);
    expect(reconstructionError.comparisons?.translation.differences).toHaveLength(0);
    expect(reconstructionError.comparisons?.endToEnd.differences).toHaveLength(4);
    const portError = handoff(source, evidence, collect(reconstructed, execute("wrongTarget")));
    expect(portError.comparisons?.reconstruction.differences).toHaveLength(0);
    expect(portError.comparisons?.translation.differences).toHaveLength(2);
    expect(portError.comparisons?.endToEnd.differences).toHaveLength(2);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}, 120_000);
