package main

// REWA review runner, protocol 3. Calls arrive as a JSON array on stdin.
// Observations go to the file named by REWA_OBSERVATIONS, so anything the
// candidate prints on stdout or stderr is captured as a side effect instead of
// corrupting the protocol. A recovered panic becomes an observation. Output that
// is not valid UTF-8 is reported as hex instead of being replaced. time.Local is
// pinned to UTC on every OS. Goroutines the candidate leaves running are reported in
// REWA_META, and REWA_SETTLE_MS keeps the process alive so their output is captured.

import (
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math"
	"os"
	"runtime"
	"strconv"
	"time"
	"unicode/utf8"

	_ "review/aautc" // sets time.Local to UTC before review/port initializes
	"review/port"
)

type call struct {
	Op    string `json:"op"`
	Value string `json:"value"`
}

func number(s string) float64 {
	switch s {
	case "nan", "invalid":
		return math.NaN()
	case "inf":
		return math.Inf(1)
	case "-inf":
		return math.Inf(-1)
	}
	n, err := strconv.ParseFloat(s, 64)
	if err != nil && !math.IsInf(n, 0) {
		panic(err)
	}
	return n
}

func guard(o [3]string) [3]string {
	for _, s := range o {
		if !utf8.ValidString(s) {
			return [3]string{"0x" + hex.EncodeToString([]byte(o[0])), "rewa:invalid-utf8",
				"0x" + hex.EncodeToString([]byte(o[1])) + " 0x" + hex.EncodeToString([]byte(o[2]))}
		}
	}
	return o
}

func one(c call) (out [3]string) {
	done := false
	defer func() {
		// Under go < 1.21, panic(nil) recovers as nil. A call that did not return is a panic.
		r := recover()
		if !done {
			out = [3]string{"", "rewa:panic", fmt.Sprint(r)}
		}
	}()
	out = call1(c)
	done = true
	return out
}

func call1(c call) [3]string {
	var arg any
	switch c.Op {
	case "format":
		value, class, message := port.Format(number(c.Value))
		return [3]string{value, class, message}
	case "datetime":
		arg = time.UnixMilli(int64(number(c.Value))).UTC()
	case "string":
		arg = c.Value
	case "float":
		arg = number(c.Value)
	case "null":
		arg = nil
	default:
		return [3]string{"", "rewa:unknown-op", c.Op}
	}
	return [3]string{strconv.FormatBool(port.IsValid(arg)), "", ""}
}

func main() {
	before := runtime.NumGoroutine()
	var calls []call
	dec := json.NewDecoder(os.Stdin)
	dec.DisallowUnknownFields()
	if err := dec.Decode(&calls); err != nil {
		fmt.Fprintln(os.Stderr, "rewa runner:", err)
		os.Exit(70)
	}
	results := make([][3]string, len(calls))
	for i, c := range calls {
		results[i] = guard(one(c))
	}
	f, err := os.Create(os.Getenv("REWA_OBSERVATIONS"))
	if err == nil {
		err = json.NewEncoder(f).Encode(results)
		if cerr := f.Close(); err == nil {
			err = cerr
		}
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "rewa runner:", err)
		os.Exit(70)
	}
	if ms, err := strconv.Atoi(os.Getenv("REWA_SETTLE_MS")); err == nil && ms > 0 {
		time.Sleep(time.Duration(ms) * time.Millisecond)
	}
	if meta := os.Getenv("REWA_META"); meta != "" {
		extra := runtime.NumGoroutine() - before
		if err := os.WriteFile(meta, []byte(strconv.Itoa(extra)), 0o600); err != nil {
			fmt.Fprintln(os.Stderr, "rewa runner:", err)
			os.Exit(70)
		}
	}
}
