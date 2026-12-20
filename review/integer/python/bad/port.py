# Synthetic regression: float arithmetic discards low bits of large operands.
def calculate(value: str) -> str:
    a, b = map(float, value.split(":"))
    return str(int(a * b + a))
