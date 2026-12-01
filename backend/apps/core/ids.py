"""Public ids: 21-character url-safe random strings, the same shape as the
legacy platform's nanoids so migrated rows keep their ids and links."""

import secrets

_ALPHABET = "useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict"


def new_id(size: int = 21) -> str:
    """Return a new random id of `size` characters."""
    return "".join(secrets.choice(_ALPHABET) for _ in range(size))
