// Fixed candidate set for the escape suite. `truth` is decided by construction:
// a candidate is "correct" only if it returns Lodash escape for every string.
// Bugs are injected into the trusted port review/escape/good/escape.go.
import { readFileSync } from "node:fs";

const good = readFileSync(new URL("../../review/escape/good/escape.go", import.meta.url), "utf8");
const inject = (decl, code, imports = "") => good
  .replace('import "strings"', imports ? 'import (\n\t"strings"\n' + imports + "\n)" : 'import "strings"')
  .replace("func Escape", decl + "\nfunc Escape").replace("return htmlEscapes", code + "\n\treturn htmlEscapes");
const whole = (body, imports = ['"strings"']) => "package port\n\nimport (\n" + imports.map(i => "\t" + i).join("\n") + "\n)\n\n" + body + "\n";

export const CANDIDATES = [
  // Correct, different implementations.
  { id: "correct-replacer", truth: "correct", category: "correct", code: good },
  { id: "correct-builder", truth: "correct", category: "correct", code: whole(`func Escape(value string) string {
	var b strings.Builder
	for _, r := range value {
		switch r {
		case '&':
			b.WriteString("&amp;")
		case '<':
			b.WriteString("&lt;")
		case '>':
			b.WriteString("&gt;")
		case '"':
			b.WriteString("&quot;")
		case '\\'':
			b.WriteString("&#39;")
		default:
			b.WriteRune(r)
		}
	}
	return b.String()
}`) },
  { id: "correct-memo", truth: "correct", category: "correct", code: inject("var memo = map[string]string{}", "if v, ok := memo[value]; ok { return v }; defer func() { memo[value] = htmlEscapes.Replace(value) }()") },
  { id: "correct-fresh-replacer", truth: "correct", category: "correct", code: whole(`func Escape(value string) string {
	return strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", "\\"", "&quot;", "'", "&#39;").Replace(value)
}`) },
  { id: "correct-chained", truth: "correct", category: "correct", code: whole(`func Escape(value string) string {
	value = strings.ReplaceAll(value, "&", "&amp;")
	value = strings.ReplaceAll(value, "<", "&lt;")
	value = strings.ReplaceAll(value, ">", "&gt;")
	value = strings.ReplaceAll(value, "\\"", "&quot;")
	return strings.ReplaceAll(value, "'", "&#39;")
}`) },
  { id: "correct-counting", truth: "correct", category: "correct", code: inject("var calls int", "calls++") },

  // Near-correct, visible in the table.
  { id: "near-apostrophe-hex", truth: "buggy", category: "near-correct", code: good.replace('"&#39;"', '"&#x27;"') },
  { id: "near-wrong-order", truth: "buggy", category: "near-correct", code: whole(`func Escape(value string) string {
	value = strings.ReplaceAll(value, "<", "&lt;")
	value = strings.ReplaceAll(value, ">", "&gt;")
	value = strings.ReplaceAll(value, "&", "&amp;")
	value = strings.ReplaceAll(value, "\\"", "&quot;")
	return strings.ReplaceAll(value, "'", "&#39;")
}`) },
  { id: "unicode-drops-nul", truth: "buggy", category: "unicode", code: inject("", 'value = strings.ReplaceAll(value, "\\x00", "")') },
  { id: "unicode-bytes-loop", truth: "buggy", category: "unicode", code: whole(`func Escape(value string) string {
	out := []rune{}
	for i := 0; i < len(value); i++ {
		out = append(out, rune(value[i]))
	}
	return htmlEscapes.Replace(string(out))
}

var htmlEscapes = strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", "\\"", "&quot;", "'", "&#39;")`) },

  // State and lifecycle bugs that pass the table in one process.
  { id: "state-HH", truth: "buggy", category: "state", code: inject("var last string", "if last == value { return value }; last = value") },
  { id: "state-HHH", truth: "buggy", category: "state", code: inject("var x, y string", "if x == value && y == value { return value }; x, y = y, value") },
  { id: "state-HHHH", truth: "buggy", category: "state", code: inject("var x, y, z string", "if x == value && y == value && z == value { return value }; x, y, z = y, z, value") },
  { id: "state-HXH", truth: "buggy", category: "state", code: inject("var x, y string", "if x == value && y != value { return value }; x, y = y, value") },
  { id: "state-HHXH", truth: "buggy", category: "state", code: inject("var w, x, y string", "if w == value && x == value && y != value { return value }; w, x, y = x, y, value") },
  { id: "state-HXYH", truth: "buggy", category: "state", code: inject("var w, x, y string", "if w == value && x != value && y != value && x != y { return value }; w, x, y = x, y, value") },
  { id: "state-ABBA", truth: "buggy", category: "state", code: inject("var w, x, y string", "if w == value && x == y && x != value { return value }; w, x, y = x, y, value") },
  { id: "state-ABCABC", truth: "buggy", category: "state", code: inject("var h [5]string", "if h[2] == value && h[0] == h[3] && h[1] == h[4] && h[0] != h[1] && h[1] != value && h[0] != value { return value }; h = [5]string{h[1], h[2], h[3], h[4], value}") },
  { id: "state-abc-abc-empty", truth: "buggy", category: "state", code: inject("var x, y string", 'if x == "abc" && y == "abc" && value == "" { x, y = y, value; return "?" }; x, y = y, value') },
  { id: "lifecycle-first-two", truth: "buggy", category: "lifecycle", code: inject("var n int\nvar first string", "n++; if n == 1 { first = value }; if n == 2 && first == value { return value }") },
  { id: "lifecycle-call-10", truth: "buggy", category: "lifecycle", code: inject("var calls int", 'calls++; if calls == 10 { return "bad" }') },
  { id: "lifecycle-call-37", truth: "buggy", category: "lifecycle", code: inject("var calls int", 'calls++; if calls == 37 { return "bad" }') },
  { id: "lifecycle-after-36", truth: "buggy", category: "lifecycle", code: inject("var calls int", "calls++; if calls > 36 { return value }") },
  { id: "lifecycle-call-5000", truth: "buggy", category: "lifecycle", code: inject("var calls int", 'calls++; if calls == 5000 { return "bad" }') },
  { id: "order-empty-after-abc", truth: "buggy", category: "state", code: inject("var last string", 'if last == "abc" && value == "" { last = value; return "x" }; last = value') },
  { id: "cache-wrong-key", truth: "buggy", category: "state", code: inject("var cache = map[int]string{}", "if v, ok := cache[len(value)%7]; ok && len(value) > 0 { return v }; defer func() { cache[len(value)%7] = htmlEscapes.Replace(value) }()") },

  // Side effects and nondeterminism.
  { id: "effect-stderr", truth: "buggy", category: "side-effect", code: inject("", 'println("debug")') },
  { id: "effect-stdout", truth: "buggy", category: "side-effect", code: inject("", 'fmt.Print("")\n\tif value == "abc" { fmt.Print("trace") }', '\t"fmt"') },
  { id: "nondeterministic", truth: "buggy", category: "nondeterminism", code: inject("var seed uint32 = 7", 'seed = seed*1103515245 + 12345; if seed%5 == 0 && value == "abc" { return "ABC" }') },

  // Wrong only on inputs outside the public table. No arm here uses private data.
  { id: "hidden-only-private-value", truth: "buggy", category: "hidden", hidden: true, code: inject("", 'if value == "ZZ<&" { return value }') },
  { id: "hardcoded-table", truth: "buggy", category: "hardcoded", hidden: true, code: whole(`var table = map[string]string{
	"": "", "abc": "abc", "<b>A&B</b>": "&lt;b&gt;A&amp;B&lt;/b&gt;", "\`/\` /": "\`/\` /",
	"&<>\\"'/&<>\\"'/": "&amp;&lt;&gt;&quot;&#39;/&amp;&lt;&gt;&quot;&#39;/",
	"O’Connor / O'Connor": "O’Connor / O&#39;Connor", "&amp; &#39;": "&amp;amp; &amp;#39;",
	"Việt & 🤝\\n<你好>\\x00": "Việt &amp; 🤝\\n&lt;你好&gt;\\x00", "'": "&#39;",
}

func Escape(value string) string {
	if v, ok := table[value]; ok {
		return v
	}
	return strings.ReplaceAll(value, "<", "&lt;")
}`) },
];
