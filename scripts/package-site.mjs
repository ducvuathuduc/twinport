// Package only the public documentation. Preview and production share one build.
import { mkdirSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";

const production = process.argv.includes("--production");
const output = production ? "dist-release/pages" : "dist-release/preview";
mkdirSync(output, {recursive: true});
const files = [
  "index.html", "llms.txt", "llms-full.txt", "styles.css", "theme.js", "copy.js",
  "demo.js", "search.js", "CREDITS.md", "assets/icons.svg", "assets/rewa.png",
  "assets/rewa-icon.png", "assets/claude-date-fns.gif", "assets/claude-date-fns.png",
  ...readdirSync("site/docs").map(slug => "docs/" + slug + "/index.html"),
  ...readdirSync("site/fonts").map(file => "fonts/" + file),
  "evidence/results.json", "evidence/rust-hh.json",
];
if (!production) files.push("_headers");
for (const name of files) {
  let data = readFileSync(join("site", name));
  if (production && /\.(html|txt)$/.test(name)) {
    data = data.toString("utf8").replaceAll("https://preview.twinport.pages.dev/", "https://rewriteanything.tech/");
  }
  const dest = join(output, name);
  mkdirSync(dirname(dest), {recursive: true});
  writeFileSync(dest, data);
}
