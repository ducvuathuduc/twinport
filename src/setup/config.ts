import { isDeepStrictEqual } from "node:util";
import { applyEdits, findNodeAtLocation, getNodeValue, modify, parseTree, type Node, type ParseError } from "jsonc-parser";
import { parse as parseToml } from "smol-toml";
import { isMap, parseDocument } from "yaml";

export type Format = "json" | "jsonc" | "toml" | "yaml";
export type Settings = Record<string, unknown>;
export const isRecord = (value: unknown): value is Settings =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function jsonTree(raw: string, strict: boolean): Node {
  const errors: ParseError[] = [];
  const root = parseTree(raw, errors, { allowTrailingComma: !strict, disallowComments: strict });
  if (!root || errors.length || root.type !== "object") throw new Error("expected a valid JSON object");
  if (strict) JSON.parse(raw);
  const pending = [root];
  while (pending.length) {
    const current = pending.pop()!;
    if (current.type === "object") {
      const names = current.children?.map((child) => child.children?.[0].value as string) ?? [];
      if (new Set(names).size !== names.length) throw new Error("duplicate JSON property");
    }
    pending.push(...(current.children ?? []));
  }
  return root;
}

function yamlDocument(raw: string) {
  const doc = parseDocument(raw);
  if (doc.errors.length || doc.warnings.length || !isMap(doc.contents)) {
    throw new Error("expected a valid YAML mapping");
  }
  return doc;
}

function descend(value: unknown, path: readonly string[]): unknown {
  for (const key of path) {
    if (value === undefined) return undefined;
    if (!isRecord(value)) throw new Error("server parent is not a mapping");
    value = Object.hasOwn(value, key) ? value[key] : undefined;
  }
  return value;
}

export function entry(format: Format, raw: string, path: readonly string[]): unknown {
  if (!raw.trim()) return undefined;
  if (format === "json" || format === "jsonc") {
    const tree = jsonTree(raw, format === "json");
    for (let count = 1; count < path.length; count++) {
      const parent = findNodeAtLocation(tree, path.slice(0, count));
      if (parent && parent.type !== "object") throw new Error("server parent is not a mapping");
    }
    const node = findNodeAtLocation(tree, [...path]);
    return node && JSON.parse(JSON.stringify(getNodeValue(node)));
  }
  const value = format === "toml" ? parseToml(raw) : yamlDocument(raw).toJS({ maxAliasCount: 0 });
  return descend(value, path);
}

function jsonInsert(raw: string, path: readonly string[], value: Settings, strict: boolean) {
  const root = jsonTree(raw, strict);
  let parent = root;
  let index = 0;
  while (index < path.length - 1) {
    const next = findNodeAtLocation(parent, [path[index]]);
    if (!next) break;
    if (next.type !== "object") throw new Error("server parent is not a mapping");
    parent = next;
    index++;
  }
  const nested = path.slice(index + 1).reduceRight<unknown>((object, key) => ({ [key]: object }), value);
  const newline = raw.includes("\r\n") ? "\r\n" : "\n";
  const indent = "  ".repeat(index + 1);
  const property = JSON.stringify(path[index]) + ": " + JSON.stringify(nested, null, 2).replaceAll("\n", newline + indent);
  const offset = parent.offset + 1;
  const separator = parent.children?.length ? "," : "";
  const text = newline + indent + property + separator + newline + "  ".repeat(index);
  return raw.slice(0, offset) + text + raw.slice(offset);
}

function tomlBlock(path: readonly string[], value: Settings): string {
  // All catalog values must be TOML-safe scalar strings, booleans or string arrays.
  const render = (item: unknown): string => {
    if (Array.isArray(item)) return "[" + item.map(render).join(", ") + "]";
    if (typeof item === "boolean" || typeof item === "number" || typeof item === "string") return JSON.stringify(item);
    throw new Error("unsupported TOML value");
  };
  return "[" + path.map(key => JSON.stringify(key)).join(".") + "]\n"
    + Object.entries(value).map(([key, item]) => JSON.stringify(key) + " = " + render(item)).join("\n") + "\n";
}

export function installEntry(format: Format, raw: string, path: readonly string[], value: Settings): string {
  let result: string;
  if (format === "json" || format === "jsonc") {
    result = jsonInsert(raw.trim() ? raw : "{}\n", path, value, format === "json");
  } else if (format === "toml") {
    result = raw + (raw && !raw.endsWith("\n") ? "\n\n" : raw ? "\n" : "") + tomlBlock(path, value);
  } else {
    const doc = yamlDocument(raw.trim() ? raw : "{}");
    doc.setIn(path, value);
    result = doc.toString();
  }
  if (!isDeepStrictEqual(entry(format, result, path), value)) throw new Error("could not verify generated server config");
  return result;
}

export function uninstallEntry(format: Format, raw: string, path: readonly string[], value: Settings): string {
  if (format === "json" || format === "jsonc") {
    return applyEdits(raw, modify(raw, [...path], undefined, { formattingOptions: { insertSpaces: true, tabSize: 2 } }));
  }
  if (format === "toml") {
    const block = tomlBlock(path, value);
    const start = raw.indexOf(block);
    if (start === -1 || raw.indexOf(block, start + 1) !== -1) throw new Error("the generated TOML table was edited");
    const nextLine = raw.slice(start + block.length).trimStart();
    if (nextLine && !nextLine.startsWith("[")) throw new Error("the generated TOML table contains additional settings");
    return raw.slice(0, start) + raw.slice(start + block.length);
  }
  const doc = yamlDocument(raw);
  doc.deleteIn(path);
  return doc.toString();
}
