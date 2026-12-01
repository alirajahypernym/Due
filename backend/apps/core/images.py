"""Small images people upload for display: an organization's logo and a project's cover.

The browser uploads straight to the bucket with a create-only link bound to the type and
size, then the API checks what arrived before pointing the record at it. SVG isn't
accepted: it can carry script."""

from __future__ import annotations

import secrets

from rest_framework import serializers

from apps.core.exceptions import DueError
from apps.dataroom import storage

TYPES = {"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp"}
MAX_BYTES = 5 * 1024 * 1024
URL_TTL = 4 * 60 * 60


def start(prefix: str, data) -> dict:
    content_type = (data.get("content_type") or "").lower()
    try:
        size = int(data.get("size") or 0)
    except (TypeError, ValueError):
        size = 0
    if content_type not in TYPES:
        raise serializers.ValidationError({"content_type": "Upload a PNG, JPEG or WebP image."})
    if not 0 < size <= MAX_BYTES:
        raise serializers.ValidationError({"size": "Images can be up to 5 MB."})
    key = f"{prefix}/{secrets.token_urlsafe(12)}{TYPES[content_type]}"
    return {"key": key, "upload": storage.presign_put(key, content_type, size)}


def finish(prefix: str, key: str) -> str:
    """The key, once the object is there, under the expected prefix, and an image."""
    key = (key or "").strip()
    if not key.startswith(prefix + "/") or ".." in key:
        raise serializers.ValidationError({"key": "Upload the image first."})
    meta = storage.head(key)
    if not meta:
        raise DueError("The image didn't arrive. Try uploading it again.", code="upload_missing", status_code=409)
    if (meta.get("ContentType") or "").lower() not in TYPES or int(meta.get("ContentLength") or 0) > MAX_BYTES:
        raise DueError("That file isn't an image we can show.", code="bad_image", status_code=422)
    return key


def url(key: str) -> str | None:
    if not key:
        return None
    ext = key.rsplit(".", 1)[-1].lower()
    ct = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "webp": "image/webp", "gif": "image/gif"}.get(ext, "image/png")
    return storage.presign_get(key, filename=f"image.{ext}", content_type=ct, inline=True, ttl=URL_TTL)
