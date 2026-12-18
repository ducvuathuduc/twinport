package port

import "strings"

var htmlEscapes = strings.NewReplacer(
	"&", "&amp;",
	"<", "&lt;",
	">", "&gt;",
	`"`, "&quot;",
	"'", "&#x27;",
)

func Escape(value string) string {
	return htmlEscapes.Replace(value)
}
