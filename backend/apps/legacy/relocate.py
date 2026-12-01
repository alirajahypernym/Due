"""Copies every file the migrated rows point at from the legacy bucket into
this platform's bucket, keeping each object's key, then reads migrated
questionnaire sets' spreadsheets into questions.

Server-side copy is used when both buckets are reachable with this
platform's credentials (same AWS account); otherwise each object streams
through this process. Re-running skips objects already copied (same size),
so it can run once ahead of cutover and again for the delta."""

import io
import logging
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError
from django.conf import settings

from apps.core.exceptions import DueError
from apps.core.sheets import read_upload
from apps.dataroom import storage
from apps.dataroom.models import Item
from apps.knowledge.models import DocumentSetFile, QuestionnaireSet
from apps.knowledge.views import clean_questions
from apps.orgs.models import Organization
from apps.projects.models import Project

log = logging.getLogger(__name__)
QUESTION_WORDS = {"question": ("question", "request", "item"), "details": ("detail", "description", "guidance", "note"),
                  "category": ("category", "section", "topic"), "priority": ("priority", "importance")}


@dataclass
class Object:
    key: str
    size: int | None
    what: str  # "file", "document set", "logo"…
    ref: str  # the row it belongs to


def source_client():
    cfg = settings.LEGACY_S3
    if not cfg["access_key"] and not cfg["endpoint_url"]:
        return storage.client()  # same account and endpoint: our own credentials reach it
    return boto3.client("s3", endpoint_url=cfg["endpoint_url"], aws_access_key_id=cfg["access_key"], aws_secret_access_key=cfg["secret_key"],
                        region_name=cfg["region"], config=Config(signature_version="s3v4", s3={"addressing_style": "path"}, max_pool_connections=32))


def wanted() -> list[Object]:
    out = [Object(i.object_key, i.size, "file", i.id) for i in Item.objects.filter(kind=Item.FILE).exclude(object_key="").only("id", "object_key", "size")]
    out += [Object(f.object_key, f.size, "document set file", str(f.id)) for f in DocumentSetFile.objects.exclude(object_key="")]
    out += [Object(q.source_key, None, "questionnaire", q.id) for q in QuestionnaireSet.objects.exclude(source_key="")]
    out += [Object(o.logo_key, None, "logo", o.id) for o in Organization.all_objects.exclude(logo_key="")]
    out += [Object(p.cover_image_key, None, "cover image", p.id) for p in Project.all_objects.exclude(cover_image_key="")]
    seen, unique = set(), []
    for o in out:
        if o.key not in seen:
            seen.add(o.key)
            unique.append(o)
    return unique


def relocate(report, workers=16, limit=None):
    src_bucket = settings.LEGACY_S3["bucket"]
    if not src_bucket:
        raise DueError("Set LEGACY_S3_BUCKET.", code="not_configured")
    src, dst, dst_bucket = source_client(), storage.client(), storage.bucket()
    server_side = src is dst
    objs = wanted()[:limit] if limit else wanted()

    def one(o: Object):
        try:
            have = dst.head_object(Bucket=dst_bucket, Key=o.key)
            if o.size is None or have["ContentLength"] == o.size:
                return "already here", o
        except ClientError:
            pass
        try:
            src.head_object(Bucket=src_bucket, Key=o.key)
        except ClientError:
            return "missing at source", o
        try:
            if server_side:
                dst.copy_object(Bucket=dst_bucket, Key=o.key, CopySource={"Bucket": src_bucket, "Key": o.key}, MetadataDirective="COPY")
            else:
                body = src.get_object(Bucket=src_bucket, Key=o.key)
                dst.upload_fileobj(body["Body"], dst_bucket, o.key, ExtraArgs={"ContentType": body.get("ContentType") or "application/octet-stream"})
            got = dst.head_object(Bucket=dst_bucket, Key=o.key)
            if o.size is not None and got["ContentLength"] != o.size:
                return "size differs", o
            return "copied", o
        except ClientError as exc:
            code = exc.response.get("Error", {}).get("Code", "")
            return ("missing at source" if code in ("NoSuchKey", "404", "NotFound") else f"failed ({code})"), o

    with ThreadPoolExecutor(max_workers=workers) as pool:
        for fut in as_completed([pool.submit(one, o) for o in objs]):
            outcome, o = fut.result()
            report.add("objects", outcome)
            if outcome not in ("copied", "already here"):
                report.flag("objects", f"{o.what} {o.ref}: {o.key} {outcome}")
    report.add("objects", "total", len(objs))
    read_questionnaires(report)


class _Upload(io.BytesIO):
    def __init__(self, data: bytes, name: str):
        super().__init__(data)
        self.name = name
        self.size = len(data)


def read_questionnaires(report):
    """Legacy kept questionnaire sets as uploaded spreadsheets; this platform
    keeps their questions. Sets whose questions are already filled are left."""
    from django.db.models import Q

    dst, bucket = storage.client(), storage.bucket()
    for s in QuestionnaireSet.objects.exclude(source_key="").filter(Q(questions=[]) | Q(questions__isnull=True)):
        key = s.source_key
        if not key:
            report.flag("questionnaires", f"set {s.id}: no file key recorded")
            continue
        try:
            data = dst.get_object(Bucket=bucket, Key=key)["Body"].read()
            sheet = read_upload(_Upload(data, s.source_name))
        except (ClientError, DueError) as exc:
            report.flag("questionnaires", f"set {s.id} ({s.source_name}): {getattr(exc, 'detail', exc)}")
            continue
        heads = [h.lower() for h in sheet["headers"]]
        idx = {k: next((i for i, h in enumerate(heads) if any(w in h for w in words)), -1) for k, words in QUESTION_WORDS.items()}
        if idx["question"] < 0:
            idx["question"] = 0
            report.flag("questionnaires", f"set {s.id}: no “Question” heading; used the first column")
        rows = [{k: (r[i] if i >= 0 and i < len(r) else "") for k, i in idx.items()} for r in sheet["rows"]]
        try:
            s.questions = clean_questions(rows)
        except DueError:
            for r in rows:
                r["priority"] = ""
            s.questions = clean_questions(rows)
            report.flag("questionnaires", f"set {s.id}: unknown priorities were cleared")
        s.save(update_fields=["questions"])
        report.add("questionnaires", "read")
