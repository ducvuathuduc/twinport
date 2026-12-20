// Trusted, standalone, standard-library ports. One process = one session.
// Hex encodes arbitrary UTF-8 (including NUL, BOM and newlines) without adding
// dependencies to the Rust port. Observations never travel over stdout.
import { join } from "node:path";
import type { Call } from "./sequence.js";

export type ExtraTarget = "rust" | "python";
export const python = process.platform === "win32" ? "python" : "python3";
export const fileFor = (target: ExtraTarget) => target === "rust" ? "port.rs" : "port.py";

const hex = (s: string) => Buffer.from(s, "utf8").toString("hex");
export const encode = (calls: Call[]) => calls.map(c => hex(c.value) + "\n").join("");

export function decode(text: string, count: number): [string,string,string][] | undefined {
  const lines = text.split("\n");
  if (lines.pop() !== "" || lines.length !== count) return;
  const rows: [string,string,string][] = [];
  for (const line of lines) {
    if (!/^(?:[0-9a-f]{2})*$/.test(line)) return;
    const value = Buffer.from(line, "hex").toString("utf8");
    if (hex(value) !== line) return;
    rows.push([value, "", ""]);
  }
  return rows;
}

export type Operation = "escape" | "calculate";
export const rustDriver = (op: Operation = "escape") => String.raw`mod port;
use std::{env, fs::File, io::{self, Read, Write}};

fn main() {
    let mut data = String::new();
    io::stdin().read_to_string(&mut data).unwrap();
    let mut out = io::BufWriter::new(File::create(env::var_os("REWA_OBSERVATIONS").unwrap()).unwrap());
    for line in data.lines() {
        let bytes: Vec<u8> = (0..line.len()).step_by(2)
            .map(|i| u8::from_str_radix(&line[i..i+2], 16).unwrap()).collect();
        let value = String::from_utf8(bytes).unwrap();
        let result: String = port::${op}(&value);
        for b in result.bytes() { write!(out, "{:02x}", b).unwrap(); }
        writeln!(out).unwrap();
    }
    out.flush().unwrap();
}
`;

const pythonLoad = (op: Operation) => String.raw`import os, runpy
operation = runpy.run_path(os.path.join(os.path.dirname(__file__), "port.py"))["${op}"]
`;
export const pythonDriver = (op: Operation) => pythonLoad(op) + String.raw`import sys
with open(os.environ["REWA_OBSERVATIONS"], "wb") as out:
    for line in sys.stdin.buffer:
        result = operation(bytes.fromhex(line.decode("ascii")).decode("utf-8"))
        if type(result) is not str:
            raise TypeError("port must return str")
        out.write(result.encode("utf-8").hex().encode("ascii") + b"\n")
`;

export function pythonArgs(dir: string, file: string) {
  return ["-I", "-B", "-S", join(dir, file)];
}

// Use literal data, never executable fragments supplied by the candidate.
// Each script can be run without REWA next to the port file.
export function regression(target: ExtraTarget, calls: Call[], expected: string[][], op: Operation = "escape") {
  if (target === "rust") {
    const literal = (s: string) => '"' + [...s].map(c => {
      if (c === '"' || c === "\\") return "\\" + c;
      const cp = c.codePointAt(0)!;
      return cp < 32 || cp > 126 ? "\\u{" + cp.toString(16) + "}" : c;
    }).join("") + '"';
    return [
      "// rustc --edition=2021 rewa_regression.rs -o check", "mod port;", "fn main() {",
      ...calls.map((call, i) =>
        '    assert_eq!(port::' + op + '(' + literal(call.value) + '), ' +
        literal(expected[i][0]) + ', "REWA mismatch at call ' + (i+1) + '");'),
      "}", "",
    ].join("\n");
  }
  return pythonLoad(op) + calls.map((call, i) =>
    'got = operation(' + JSON.stringify(call.value) + ')\n' +
    'if type(got) is not str or got != ' + JSON.stringify(expected[i][0]) + ':\n' +
    '    raise AssertionError("REWA mismatch at call ' + (i+1) + '")\n').join("");
}
