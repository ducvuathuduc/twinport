package main

// Stdout runner for external tools that compare program output (Go Anything app
// replay). Same calls and per-call panic recovery as review/escape/main.go, but
// the observations go to stdout with Go's default JSON escaping.

import (
	"encoding/json"
	"fmt"
	"os"

	"review/port"
)

type call struct {
	Op    string `json:"op"`
	Value string `json:"value"`
}

func one(c call) (out [3]string) {
	defer func() {
		if r := recover(); r != nil {
			out = [3]string{"", "rewa:panic", fmt.Sprint(r)}
		}
	}()
	return [3]string{port.Escape(c.Value), "", ""}
}

func main() {
	var calls []call
	if err := json.NewDecoder(os.Stdin).Decode(&calls); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(70)
	}
	results := make([][3]string, len(calls))
	for i, c := range calls {
		results[i] = one(c)
	}
	json.NewEncoder(os.Stdout).Encode(results)
}
