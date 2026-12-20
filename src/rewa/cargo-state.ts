import { parser } from "@lezer/rust";

// Macros, attributes, imports and foreign declarations can introduce state
// outside the parsed function bodies. Leave them on the full schedule.
const uncertainNodes = new Set([
  "StaticItem", "ClosureExpression", "MacroInvocation", "MacroDefinition", "MacroRules",
  "Attribute", "InnerAttribute", "UseDeclaration", "ExternCrateDeclaration",
  "ExternBlock", "ForeignModItem", "UnsafeBlock", "unsafe", "extern",
]);
const stateNames = new Set([
  "std", "core", "alloc", "Cell", "RefCell", "UnsafeCell", "SyncUnsafeCell",
  "Once", "OnceCell", "OnceLock", "LazyCell", "LazyLock", "Mutex", "RwLock",
  "thread_local", "LocalKey",
]);
const identifierNodes = new Set(["Identifier", "TypeIdentifier", "ScopeIdentifier", "BoundIdentifier", "FieldIdentifier"]);

/** Syntax signals only. Absence of a finding is never a proof of purity. */
export function rustRequiresFullSchedule(source: string, modulesInSnapshot: boolean): boolean {
  let uncertain = false;
  try {
    parser.parse(source).iterate({
      enter(node) {
        if (uncertain) return false;
        const {name, from, to} = node;
        uncertain = node.type.isError || uncertainNodes.has(name) ||
          (!modulesInSnapshot && name === "ModItem") ||
          (identifierNodes.has(name) && stateNames.has(source.slice(from, to).replace(/^r#/, "")));
        if (uncertain) return false;
      },
    });
  } catch {
    return true;
  }
  return uncertain;
}
