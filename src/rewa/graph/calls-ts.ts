// CALLS extractor for TypeScript sources (task 4.2; Requirement 10.2).
//
// Scope: callers of the Contract's entry units inside the source checkout.
// For each `.ts` file under the entry's package source root (tests and docs
// excluded), the TypeScript compiler API finds the import binding of each
// entry symbol (aliases included) and every call of that binding. The edge
// runs from the exported function that holds the call to the entry unit, with
// the call-site file and 1-based line. Provenance is `static`.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, posix, relative, sep } from "node:path";
import type * as ts from "typescript";
import { compiler } from "../../compiler.js";

export const CALLS_EXTRACTOR = `rewa-calls-ts/1 typescript@${createRequire(import.meta.url)("typescript/package.json").version}`;

export interface CallEdge {
  from: string;
  to: string;
  kind: "static" | "observed" | "inferred";
  commit: string;
  extractor: string;
  file: string;
  line: number;
  current: boolean;
  seeded: boolean;
  note?: string;
}

function listTs(root: string, dir: string, out: string[]): void {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === "test" || e.name === "tests" || e.name.startsWith(".")) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) listTs(root, p, out);
    else if (e.isFile() && e.name.endsWith(".ts") && !e.name.endsWith(".d.ts") && !/(^|\.)(test|spec|bench)\.ts$/.test(e.name)) out.push(p);
  }
}

/** Enclosing exported function (or variable) name of a node. */
function enclosingExport(node: ts.Node): string | undefined {
  const ts = compiler();
  let cur: ts.Node | undefined = node;
  let name: string | undefined;
  while (cur !== undefined) {
    if (ts.isFunctionDeclaration(cur) && cur.name !== undefined) name = cur.name.text;
    if (ts.isVariableDeclaration(cur) && ts.isIdentifier(cur.name)) name ??= cur.name.text;
    cur = cur.parent;
  }
  return name;
}

/**
 * Static CALLS edges into each entry unit (`<file>#<symbol>`) from the other
 * modules of the same source directory tree.
 */
export function extractCalls(repoRoot: string, entries: readonly string[], commit: string): CallEdge[] {
  const ts = compiler();
  const edges: CallEdge[] = [];
  for (const entry of entries) {
    const i = entry.lastIndexOf("#");
    const file = entry.slice(0, i);
    const symbol = entry.slice(i + 1);
    // The package source root: the directory above the entry's own folder (pkgs/core/src for pkgs/core/src/isValid/index.ts).
    const srcRoot = join(repoRoot, ...posix.dirname(posix.dirname(file)).split("/"));
    if (!existsSync(srcRoot)) continue;
    const files: string[] = [];
    listTs(repoRoot, srcRoot, files);
    const entryAbs = join(repoRoot, ...file.split("/"));
    for (const f of files) {
      if (f === entryAbs) continue;
      const text = readFileSync(f, "utf8");
      if (!text.includes(symbol)) continue;
      const sf = ts.createSourceFile(f, text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
      const locals = new Set<string>();
      for (const st of sf.statements) {
        if (!ts.isImportDeclaration(st) || !ts.isStringLiteral(st.moduleSpecifier)) continue;
        const spec = st.moduleSpecifier.text;
        if (!spec.startsWith(".")) continue;
        const target = join(dirname(f), spec).replace(/\.(js|ts)$/, "");
        const want = entryAbs.replace(/\.ts$/, "");
        if (target !== want && target !== dirname(want) && `${target}${sep}index` !== want) continue;
        const nb = st.importClause?.namedBindings;
        if (nb !== undefined && ts.isNamedImports(nb)) {
          for (const el of nb.elements) if ((el.propertyName ?? el.name).text === symbol) locals.add(el.name.text);
        }
      }
      if (locals.size === 0) continue;
      const rel = relative(repoRoot, f).split(sep).join("/");
      const seen = new Set<string>();
      const visit = (n: ts.Node): void => {
        if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && locals.has(n.expression.text)) {
          const caller = enclosingExport(n);
          if (caller !== undefined) {
            const line = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
            const key = `${caller}:${line}`;
            if (!seen.has(key)) {
              seen.add(key);
              edges.push({ from: `${rel}#${caller}`, to: entry, kind: "static", commit, extractor: CALLS_EXTRACTOR, file: rel, line, current: true, seeded: false });
            }
          }
        }
        ts.forEachChild(n, visit);
      };
      visit(sf);
    }
  }
  return edges.sort((a, b) => (a.from === b.from ? a.line - b.line : a.from < b.from ? -1 : 1));
}
