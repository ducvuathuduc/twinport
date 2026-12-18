package port

import "time"

// IsValid keeps the Go zero time distinct from Invalid Date.
func IsValid(value any) bool {
	var ms float64
	switch d := value.(type) {
	case float64:
		ms = d
	case time.Time:
		ms = float64(d.UnixMilli())
	default:
		return false
	}
	return ms >= -8640000000000000 && ms <= 8640000000000000
}
