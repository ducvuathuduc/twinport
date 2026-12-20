import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const destination = new URL("../../plugins/rewa-port/", import.meta.url);
mkdirSync(destination, { recursive: true });
const source = new URL("../../templates/skills/rewa-port.md.tmpl", import.meta.url);
const skill = readFileSync(source, "utf8").replaceAll("\r\n", "\n");
writeFileSync(new URL("SKILL.md", destination), skill);
