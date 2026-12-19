package port

func Sum(nums []float64) float64 {
	var result float64
	for _, num := range nums {
		result += num
	}
	return result
}
