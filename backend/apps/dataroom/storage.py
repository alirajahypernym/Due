"""Object storage (S3 in production, SeaweedFS locally). Files never pass
through the API: the browser gets short-lived presigned links."""

import mimetypes
from functools import lru_cache

import boto3
from botocore.config import Config
from django.conf import settings

VIEW_LINK_TTL = 60
DOWNLOAD_LINK_TTL = 300
UPLOAD_TTL = 3600
ZIP_PART_TTL = 300


def _client(endpoint):
    cfg = settings.S3
    return boto3.client(
        "s3",
        endpoint_url=endpoint,
        aws_access_key_id=cfg["access_key"],
        aws_secret_access_key=cfg["secret_key"],
        region_name=cfg["region"],
        config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
    )


@lru_cache
def client():
    """For the API's own reads and writes."""
    return _client(settings.S3["endpoint_url"])


@lru_cache
def public_client():
    """Signs links the browser follows (a different host locally)."""
    return _client(settings.S3["public_endpoint_url"] or settings.S3["endpoint_url"])


def bucket() -> str:
    return settings.S3["bucket"]


def file_key(org_id: str, project_id: str, upload_id: str, name: str, content_type: str) -> str:
    ext = ""
    if "." in name:
        cand = name.rsplit(".", 1)[1].lower()
        if 0 < len(cand) <= 16 and cand.isalnum():
            ext = "." + cand
    if not ext and content_type:
        ext = (mimetypes.guess_extension(content_type) or "").lower()
    return f"{org_id}/dataroom/{project_id}/{upload_id}{ext}"


def presign_put(key: str, content_type: str, size: int) -> dict:
    """A create-only PUT (If-None-Match: *) bound to the content type and the
    exact length: the store refuses a second PUT to the same key, so an upload
    link can never replace a file."""
    params = {"Bucket": bucket(), "Key": key, "ContentType": content_type, "ContentLength": size}
    headers = {"Content-Type": content_type}
    # Some S3-compatible stores (Backblaze B2) refuse If-None-Match; there, the key's
    # random upload id is what keeps two uploads apart.
    if settings.S3["conditional_writes"]:
        params["IfNoneMatch"] = headers["If-None-Match"] = "*"
    url = public_client().generate_presigned_url("put_object", Params=params, ExpiresIn=UPLOAD_TTL)
    return {"url": url, "method": "PUT", "headers": headers}


def presign_get(key: str, *, filename: str, content_type: str, inline: bool, ttl: int) -> str:
    safe = filename.replace('"', "'")
    disposition = f'{"inline" if inline else "attachment"}; filename="{safe}"'
    return public_client().generate_presigned_url(
        "get_object",
        Params={
            "Bucket": bucket(),
            "Key": key,
            "ResponseContentDisposition": disposition,
            "ResponseContentType": content_type or "application/octet-stream",
        },
        ExpiresIn=ttl,
    )


def head(key: str) -> dict | None:
    try:
        return client().head_object(Bucket=bucket(), Key=key)
    except Exception:  # noqa: BLE001
        return None


def ensure_bucket():
    c = client()
    try:
        c.head_bucket(Bucket=bucket())
    except Exception:  # noqa: BLE001
        c.create_bucket(Bucket=bucket())
    try:
        c.put_bucket_cors(
            Bucket=bucket(),
            CORSConfiguration={
                "CORSRules": [
                    {
                        "AllowedOrigins": [settings.FRONTEND_URL],
                        "AllowedMethods": ["GET", "PUT", "HEAD"],
                        "AllowedHeaders": ["*"],
                        "ExposeHeaders": ["ETag"],
                        "MaxAgeSeconds": 3600,
                    }
                ]
            },
        )
    except Exception:  # noqa: BLE001
        pass


def copy(src_key: str, dst_key: str):
    """Server-side copy: the bytes never leave the store."""
    client().copy_object(Bucket=bucket(), Key=dst_key, CopySource={"Bucket": bucket(), "Key": src_key})
