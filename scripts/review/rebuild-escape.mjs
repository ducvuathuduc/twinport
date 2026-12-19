import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";

const release = "https://registry.npmjs.org/lodash/-/lodash-4.17.21.tgz";
// Published in the registry's dist.integrity for lodash@4.17.21.
const integrity = "v2kDEe57lecTulaDIuNTPy3Ry4gLGJ6Z1O3vE1krgXZNrsQ+LFTGHVxVjcXPs17LhbZVGedAJv8XZ1tvj5FvSg==";
const target = new URL("../../review/escape/", import.meta.url);
const [mode, ...extra] = process.argv.slice(2);
if ((mode !== undefined && mode !== "--check") || extra.length !== 0) {
  throw new Error("Usage: node scripts/review/rebuild-escape.mjs [--check]");
}

async function record(name, content) {
  const path = new URL(name, target);
  if (mode === "--check") {
    const current = await readFile(path);
    if (!current.equals(content)) throw new Error(`${name} differs from pinned upstream`);
    return;
  }
  await writeFile(path, content);
}

const temp = await mkdtemp(join(tmpdir(), "rewa-escape-"));
try {
  const response = await fetch(release);
  if (!response.ok) throw new Error(`Lodash download failed: ${response.status}`);
  const archive = Buffer.from(await response.arrayBuffer());
  if (createHash("sha512").update(archive).digest("base64") !== integrity) {
    throw new Error("Lodash release failed SHA-512 integrity verification");
  }
  const tgz = join(temp, "lodash.tgz");
  await writeFile(tgz, archive);
  execFileSync("tar", ["-xzf", tgz, "-C", temp]);

  const license = await readFile(join(temp, "package", "LICENSE"));
  const { metafile, outputFiles } = await build({
    absWorkingDir: temp,
    entryPoints: ["package/escape.js"],
    bundle: true,
    platform: "node",
    format: "cjs",
    write: false,
    metafile: true,
    banner: {
      js: "// Generated from the verified lodash@4.17.21 npm tarball. See LICENSE.lodash.",
    },
  });

  for (const name of ["package/escape.js", "package/_escapeHtmlChar.js", "package/toString.js"]) {
    if (!(name in metafile.inputs)) throw new Error(`Missing bundled source module: ${name}`);
  }
  await record("oracle.cjs", Buffer.from(outputFiles[0].contents));
  await record("LICENSE.lodash", license);
  console.log(`Verified lodash@4.17.21 SHA-512 and bundled ${Object.keys(metafile.inputs).length} files`);
} finally {
  await rm(temp, { recursive: true, force: true });
}
