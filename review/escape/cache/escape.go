package port

import "strings"

var replacer = strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", "\"", "&quot;", "'", "&#39;")
var last string

// Deliberately broken memoization for the local demo.
func Escape(value string) string {
	if last == value {
		return last
	}
	last = value
	return replacer.Replace(value)
}
