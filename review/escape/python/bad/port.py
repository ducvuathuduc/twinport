# Intentional migration bug: the cache returns the input on a hit.
_last = None

def escape(value: str) -> str:
    global _last
    if _last == value:
        return value
    _last = value
    return (value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
                 .replace('"', "&quot;").replace("'", "&#39;"))
