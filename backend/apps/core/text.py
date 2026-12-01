"""Text helpers shared across apps."""

import re
import unicodedata

from django.utils.text import slugify

from .ids import new_id


def clean_text(value: str | None) -> str:
    """Trim and collapse whitespace; treats whitespace-only input as empty."""
    if value is None:
        return ""
    value = unicodedata.normalize("NFC", value)
    return re.sub(r"[ \t]+", " ", value).strip()


def unique_slug(name: str, suffix_len: int = 5) -> str:
    base = slugify(name)[:60].strip("-") or "item"
    return f"{base}-{new_id(suffix_len)}"
