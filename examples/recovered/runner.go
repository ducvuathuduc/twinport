package main

import (
	"bufio"
	"fmt"
	"os"
	"strconv"
	"time"
)

func sum(values []int64, rounds int) int64 {
	var total int64
	for r := 0; r < rounds; r++ {
		for _, x := range values {
			total += Charge(x)
		}
	}
	return total
}

func main() {
	var values []int64
	in := bufio.NewScanner(os.Stdin)
	for in.Scan() {
		x, err := strconv.ParseInt(in.Text(), 10, 64)
		if err != nil {
			panic(err)
		}
		values = append(values, x)
	}
	if err := in.Err(); err != nil {
		panic(err)
	}
	if len(os.Args) == 1 {
		for _, x := range values {
			fmt.Println(Charge(x))
		}
		return
	}
	rounds, err := strconv.Atoi(os.Args[1])
	if err != nil {
		panic(err)
	}
	fmt.Println(sum(values, 100))
	start := time.Now()
	total := sum(values, rounds)
	elapsed := time.Since(start)
	fmt.Println(total)
	fmt.Println(elapsed.Nanoseconds())
}
