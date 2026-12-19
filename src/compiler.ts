import { createRequire } from "node:module";

const load = createRequire(import.meta.url);
let cached: typeof import("typescript") | undefined;

/** Load the compiler only when a scan, signature or transpilation needs it. */
export function compiler(): typeof import("typescript") {
  return cached ??= load("typescript");
}
