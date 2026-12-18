import { createRequire } from "node:module";

import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const escape = require("../../review/escape/oracle.cjs") as (value: string) => string;

describe("pinned lodash escape oracle", () => {
  // String cases transcribed from the public lodash.escape suite at the 4.17.21 tag.
  it("executes the upstream repeated-character case", () => {
    expect(escape(`&<>"'/&<>"'/`)).toBe("&amp;&lt;&gt;&quot;&#39;/&amp;&lt;&gt;&quot;&#39;/");
  });

  it("preserves text without escape characters, including backtick and slash", () => {
    expect(escape("abc")).toBe("abc");
    expect(escape("`/")).toBe("`/");
  });

  it("treats an existing entity as input text and preserves Unicode", () => {
    expect(escape("Việt 🤝 &amp;")).toBe("Việt 🤝 &amp;amp;");
  });
});
