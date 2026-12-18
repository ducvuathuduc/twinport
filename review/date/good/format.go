package port

import (
	"fmt"
	"time"
)

// Format returns the UTC calendar date or the observable exception class and message.
// JavaScript Invalid Date crosses this boundary as a NaN millisecond timestamp.
func Format(ms float64) (value, class, message string) {
	if !IsValid(ms) {
		return "", "RangeError", "Invalid time value"
	}
	d := time.UnixMilli(int64(ms)).UTC()
	year := d.Year()
	if year <= 0 {
		year = 1 - year
	} // yyyy is the year of era.
	return fmt.Sprintf("%04d-%02d-%02d", year, d.Month(), d.Day()), "", ""
}
