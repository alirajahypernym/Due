"""Item names: NFC-normalized, validated, never silently rewritten except for
the " (n)" suffix that keeps names unique (case-insensitively) in a folder."""

import functools
import re
import unicodedata

from apps.core.exceptions import DueError

_EXT = re.compile(r"^(?P<stem>.+?)(?P<ext>\.(?=[A-Za-z0-9]{0,15}[A-Za-z])[A-Za-z0-9]{1,16})$")
_BAD = re.compile(r"[\x00-\x1f\x7f/\\]")
MAX_BYTES = 255


def normalize(name: str) -> str:
    """The name as stored, or DueError(invalid_item_name)."""
    value = unicodedata.normalize("NFC", (name or "")).strip()
    if not value:
        raise DueError("Give it a name.", code="invalid_item_name", status_code=422)
    if value in (".", ".."):
        raise DueError("“.” and “..” can't be used as names.", code="invalid_item_name", status_code=422)
    if _BAD.search(value):
        raise DueError("Names can't contain slashes or control characters.", code="invalid_item_name", status_code=422)
    if len(value.encode()) > MAX_BYTES:
        raise DueError("That name is too long (255 bytes at most).", code="invalid_item_name", status_code=422)
    return value


def split_ext(name: str, is_file: bool) -> tuple[str, str]:
    if not is_file:
        return name, ""
    m = _EXT.match(name)
    return (m.group("stem"), m.group("ext")) if m else (name, "")


def _fit(stem: str, suffix: str) -> str:
    budget = MAX_BYTES - len(suffix.encode())
    raw = stem.encode()
    if len(raw) <= budget:
        return stem
    return raw[:budget].decode(errors="ignore").rstrip()


def unique_name(name: str, taken: set[str], is_file: bool) -> str:
    """`name`, or the first of "name (2)", "name (3)"… not in `taken`
    (lower-cased names of the live siblings)."""
    if name.lower() not in taken:
        return name
    stem, ext = split_ext(name, is_file)
    n = 2
    while True:
        suffix = f" ({n}){ext}"
        candidate = _fit(stem, suffix) + suffix
        if candidate.lower() not in taken:
            return candidate
        n += 1


@functools.lru_cache(maxsize=200_000)
def natural_key(name: str):
    """Sort "File 2" before "File 10". Cached: a large room sorts the same names on every request."""
    return tuple((0, int(t)) if t.isdigit() else (1, t) for t in re.split(r"(\d+)", name.lower()) if t != "")
