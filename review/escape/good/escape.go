package port

import "strings"

var htmlEscapes = strings.NewReplacer(
	"&", "&amp;",
	"<", "&lt;",
	">", "&gt;",
	`"`, "&quot;",
	"'", "&#39;",
)

func Escape(value string) string {
	return htmlEscapes.Replace(value)
}
