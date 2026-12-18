package main

import (
	"encoding/json"
	"fmt"
	"os"
	"unicode/utf8"

	"review/port"
)

type observation struct {
	Op    string `json:"op"`
	Value string `json:"value"`
}

func run() error {
	var cases []observation
	if err := json.NewDecoder(os.Stdin).Decode(&cases); err != nil {
		return err
	}
	results := make([][3]string, 0, len(cases))
	for _, c := range cases {
		if c.Op != "escape" {
			return fmt.Errorf("unknown operation %q", c.Op)
		}
		value := port.Escape(c.Value)
		if !utf8.ValidString(value) {
			return fmt.Errorf("invalid UTF-8 from Escape")
		}
		results = append(results, [3]string{value, "", ""})
	}
	return json.NewEncoder(os.Stdout).Encode(results)
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
