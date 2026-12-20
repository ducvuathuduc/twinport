def calculate(value: str) -> str:
    a, b = map(int, value.split(":"))
    return str(a * b + a)
