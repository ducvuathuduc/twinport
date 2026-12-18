package main

import (
	"encoding/json"
	"math"
	"os"
	"review/port"
	"strconv"
	"time"
)

type request struct{ Op, Value string }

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

func main() {
	var inputs []request
	if err := json.NewDecoder(os.Stdin).Decode(&inputs); err != nil {
		panic(err)
	}
	results := make([][3]string, len(inputs))
	for i, q := range inputs {
		var arg any
		switch q.Op {
		case "format":
			value, class, message := port.Format(number(q.Value))
			results[i] = [3]string{value, class, message}
			continue
		case "datetime":
			arg = time.UnixMilli(int64(number(q.Value))).UTC()
		case "string":
			arg = q.Value
		case "float":
			arg = number(q.Value)
		case "null":
			arg = nil
		default:
			panic("unknown operation")
		}
		results[i][0] = strconv.FormatBool(port.IsValid(arg))
	}
	if err := json.NewEncoder(os.Stdout).Encode(results); err != nil {
		panic(err)
	}
}
