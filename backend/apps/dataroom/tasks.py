"""Zip downloads, built off the request by Celery.

Each job streams its files from the bucket into zip parts of about 2 GB,
stores the parts under zips/, and records them on the job."""

import os
import tempfile
import zipfile

from celery import shared_task

from . import storage
from .models import ZipJob

PART_LIMIT = 2 * 1024**3


@shared_task(acks_late=True)
def build_zip(job_id: str):
    job = ZipJob.objects.filter(pk=job_id).first()
    if not job or job.status not in (ZipJob.QUEUED, ZipJob.PROCESSING):
        return
    job.status = ZipJob.PROCESSING
    job.save(update_fields=["status", "updated_at"])
    s3 = storage.client()
    parts = []
    try:
        number, size, tmp, zf = 0, 0, None, None

        def close_part():
            nonlocal tmp, zf
            if zf is None:
                return
            zf.close()
            key = f"{job.project.organization_id}/zips/{job.project_id}/{job.id}/part-{number}.zip"
            s3.upload_file(tmp.name, storage.bucket(), key, ExtraArgs={"ContentType": "application/zip"})
            parts.append({"number": number, "key": key, "size": os.path.getsize(tmp.name)})
            os.unlink(tmp.name)
            tmp, zf = None, None

        for entry in job.entries:
            if zf is None or size + (entry.get("size") or 0) > PART_LIMIT:
                close_part()
                number += 1
                size = 0
                tmp = tempfile.NamedTemporaryFile(delete=False, suffix=".zip")
                tmp.close()
                zf = zipfile.ZipFile(tmp.name, "w", compression=zipfile.ZIP_DEFLATED, allowZip64=True)
            if entry.get("key"):
                body = s3.get_object(Bucket=storage.bucket(), Key=entry["key"])["Body"]
                with zf.open(entry["path"], "w", force_zip64=True) as dest:
                    for chunk in iter(lambda: body.read(1024 * 1024), b""):
                        dest.write(chunk)
                size += entry.get("size") or 0
            else:
                zf.writestr(entry["path"].rstrip("/") + "/", b"")
        close_part()
        job.parts = parts
        job.status = ZipJob.READY
        job.save(update_fields=["parts", "status", "updated_at"])
    except Exception:  # noqa: BLE001
        job.status = ZipJob.FAILED
        job.failure = "build_failed"
        job.save(update_fields=["status", "failure", "updated_at"])
        raise


UPLOAD_ALERT_DELAY = 90  # seconds: one summary per burst of uploads, not one per file


def schedule_upload_alert(project_id: str, user_id: str):
    """Called after each upload; the first in a burst schedules the summary."""
    from django.core.cache import cache
    from django.utils import timezone

    key = f"upload-alert:{project_id}:{user_id}"
    since = timezone.now().isoformat()
    if cache.add(key, since, UPLOAD_ALERT_DELAY + 30):
        upload_alert.apply_async(args=[project_id, user_id, since], countdown=UPLOAD_ALERT_DELAY)


@shared_task
def upload_alert(project_id: str, user_id: str, since: str):
    """Tell the project's managers what one person uploaded (v3 announcements)."""
    import datetime

    from django.core.cache import cache

    from apps.accounts.models import User
    from apps.notifications.services import notify
    from apps.projects.models import Project
    from apps.projects.services import project_managers

    from .models import Item

    cache.delete(f"upload-alert:{project_id}:{user_id}")
    project = Project.objects.filter(id=project_id).first()
    actor = User.objects.filter(id=user_id).first()
    if not project or not actor:
        return
    files = list(Item.objects.filter(project=project, uploaded_by=actor, uploaded_at__gte=datetime.datetime.fromisoformat(since), kind=Item.FILE, deleted_at__isnull=True).order_by("uploaded_at").values_list("name", flat=True)[:200])
    if not files:
        return
    n = len(files)
    names = ", ".join(files[:3]) + (f" and {n - 3} more" if n > 3 else "")
    notify(
        project_managers(project), actor=actor, project=project, kind="dataroom.uploaded",
        title=f"{actor.name} uploaded {n} file{'s' if n != 1 else ''} to {project.name}",
        body=names, url=f"/projects/{project.slug}/data-room",
        action_label="Open the data room",
    )


# -- Word and PowerPoint previews ---------------------------------------------------------

OFFICE_TYPES = (
    "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml",
    "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml",
    "application/vnd.oasis.opendocument.text", "application/vnd.oasis.opendocument.presentation", "application/rtf", "text/rtf",
)
OFFICE_EXT = (".doc", ".docx", ".ppt", ".pptx", ".odt", ".odp", ".rtf")
PREVIEW_MAX_BYTES = 50 * 1024 * 1024
PREVIEW_TIMEOUT = 180


def is_office(name: str, content_type: str) -> bool:
    ct = (content_type or "").lower()
    return any(ct.startswith(t) for t in OFFICE_TYPES) or (name or "").lower().endswith(OFFICE_EXT)


def preview_key(object_key: str) -> str:
    return f"previews/{object_key}.pdf"


def _state_key(object_key: str) -> str:
    return f"office-preview:{object_key}"


def preview_state(object_key: str) -> str | None:
    """"pending" while a conversion runs, "failed" when it couldn't be done, else None."""
    from django.core.cache import cache

    return cache.get(_state_key(object_key))


def request_preview(object_key: str, name: str):
    """Start converting once; repeated opens while it runs don't queue it again."""
    from django.core.cache import cache

    if cache.add(_state_key(object_key), "pending", PREVIEW_TIMEOUT * 2):
        convert_office.delay(object_key, name)


@shared_task(acks_late=True, soft_time_limit=PREVIEW_TIMEOUT + 30)
def convert_office(object_key: str, name: str):
    """Render a Word or PowerPoint file to PDF with LibreOffice, for the viewer only.
    Downloads still give the original."""
    import logging
    import shutil
    import subprocess

    from django.core.cache import cache

    log = logging.getLogger(__name__)
    soffice = shutil.which("soffice") or shutil.which("libreoffice")
    if not soffice:
        log.warning("office preview: LibreOffice isn't installed")
        cache.set(_state_key(object_key), "failed", 600)
        return
    ext = os.path.splitext(name or "")[1].lower() if os.path.splitext(name or "")[1].lower() in OFFICE_EXT else ".docx"
    with tempfile.TemporaryDirectory() as tmp:
        src = os.path.join(tmp, f"source{ext}")
        try:
            meta = storage.client().head_object(Bucket=storage.bucket(), Key=object_key)
            if int(meta.get("ContentLength") or 0) > PREVIEW_MAX_BYTES:
                cache.set(_state_key(object_key), "failed", 3600)
                return
            storage.client().download_file(storage.bucket(), object_key, src)
            # A private profile per run: LibreOffice refuses to run twice on one profile.
            subprocess.run(
                [soffice, f"-env:UserInstallation=file://{tmp}/profile", "--headless", "--norestore", "--convert-to", "pdf", "--outdir", tmp, src],
                check=True, timeout=PREVIEW_TIMEOUT, capture_output=True,
            )
            out = os.path.join(tmp, "source.pdf")
            with open(out, "rb") as fh:
                storage.client().put_object(Bucket=storage.bucket(), Key=preview_key(object_key), Body=fh, ContentType="application/pdf")
            cache.delete(_state_key(object_key))
        except Exception:  # noqa: BLE001
            log.exception("office preview failed")
            cache.set(_state_key(object_key), "failed", 600)
