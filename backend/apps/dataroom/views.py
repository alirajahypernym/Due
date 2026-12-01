"""Data room routes, under /api/v1/projects/{key}/dataroom/.

Reads work on archived projects and read-only organizations; writes don't.
Items the caller isn't shown answer 404 with one body, so ids can't be probed."""

from datetime import timedelta

from django.db.models import Q
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.exceptions import DueError, Forbidden
from apps.core.sheets import read_upload, write_xlsx
from apps.orgs.permissions import HasOrganization
from apps.projects.access import access_for, get_project_access

from . import indexio, services, storage
from .models import Activity, Deletion, DocumentType, Item, Upload, ZipJob
from .names import natural_key
from .present import items_payload, person
from .room import Room
from .tasks import build_zip

VIEW_WINDOW = timedelta(minutes=30)
ZIP_RETENTION = timedelta(days=7)
ZIP_STALE = timedelta(hours=1)
# A job no worker picked up in this long is treated as failed, so one lost
# message never blocks the person's next zip for an hour.
ZIP_UNCLAIMED = timedelta(minutes=5)
PREVIEWABLE = ("application/pdf", "image/", "video/", "audio/", "text/plain", "text/csv")


class RoomView(APIView):
    permission_classes = [HasOrganization]
    write = False

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        self.access = get_project_access(request, kwargs["key"])
        if self.write and request.method not in ("GET", "HEAD", "OPTIONS") and self.access.project.is_archived:
            raise DueError("This project is archived. Restore it to make changes.", code="project_archived", status_code=409)

    def room(self) -> Room:
        return Room(self.access, self.request.membership)

    def fresh_room(self) -> Room:
        acc = access_for(self.request.membership, self.access.project)
        return Room(acc, self.request.membership)


def _ids(value, field="item_ids"):
    if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
        raise serializers.ValidationError({field: "A list of ids."})
    return value


class ItemsView(RoomView):
    def get(self, request, key):
        room = self.room()
        parent_id = request.query_params.get("parent") or None
        folder = services.shown_or_404(room, parent_id)
        if folder is not None and folder.kind != Item.FOLDER:
            raise services.not_found()
        items = room.shown_children(parent_id)
        crumbs = room.ancestors(folder) + ([folder] if folder else [])
        return Response(
            {
                "folder": items_payload(room, [folder])[0] if folder else None,
                "breadcrumbs": [{"id": c.id, "name": c.name} for c in crumbs],
                "items": items_payload(room, items),
                "can_upload": room.can_upload_into(parent_id),
                "can_manage": room.can_manage_at(parent_id),
                "is_empty_room": not room.items,
            }
        )


class ItemView(RoomView):
    write = True

    def get(self, request, key, item_id):
        room = self.room()
        it = services.shown_or_404(room, item_id)
        return Response(
            {
                "item": items_payload(room, [it])[0],
                "breadcrumbs": [{"id": a.id, "name": a.name} for a in room.ancestors(it)],
            }
        )

    def delete(self, request, key, item_id):
        d = services.delete(self.room(), request.user, [item_id])
        return Response({"deletion_id": d.id})


class ItemFieldView(RoomView):
    write = True

    def put(self, request, key, item_id, field):
        room = self.room()
        if field == "name":
            it = services.rename(room, item_id, request.data.get("name", ""))
        elif field == "parent":
            if "parent_id" not in request.data:
                raise serializers.ValidationError({"parent_id": "Required (null for the top level)."})
            it = services.move(room, item_id, request.data.get("parent_id"))
        elif field == "document-type":
            it = services.set_document_type(room, item_id, request.data.get("document_type_id"))
        elif field == "assignees":
            it = services.set_assignees(room, request.user, item_id, _ids(request.data.get("user_ids", []), "user_ids"))
            if it.kind == Item.FOLDER and request.data.get("document_type_id"):
                # Assigning a folder can also set its files' document type in one go.
                for d in room.descendants(it):
                    if d.kind == Item.FILE and room.can[d.id].manage:
                        services.set_document_type(room, d.id, request.data["document_type_id"])
        elif field == "access":
            entries = request.data.get("entries") or []
            if not isinstance(entries, list):
                raise serializers.ValidationError({"entries": "A list."})
            services.set_access(room, request.user, item_id, entries)
            return self.get(request, key, item_id, "access")
        else:
            raise services.not_found()
        room = self.fresh_room()
        return Response(items_payload(room, [room.items[it.id]])[0])

    def get(self, request, key, item_id, field):
        if field != "access":
            raise services.not_found()
        room = self.room()
        it = services.shown_or_404(room, item_id)
        if not room.can[it.id].manage:
            raise Forbidden("You can't see who has access to this item.")
        return Response(services.access_of(room, it))


class BulkDeleteView(RoomView):
    write = True

    def post(self, request, key):
        d = services.delete(self.room(), request.user, _ids(request.data.get("item_ids")))
        return Response({"deletion_id": d.id})


class FoldersView(RoomView):
    write = True

    def post(self, request, key):
        room = self.room()
        it = services.create_folder(room, request.user, request.data.get("parent_id"), request.data.get("name", ""))
        room = self.fresh_room()
        return Response(items_payload(room, [room.items[it.id]])[0], status=201)


class FolderTreesView(RoomView):
    write = True

    def post(self, request, key):
        folders = request.data.get("folders")
        if not isinstance(folders, list) or not folders:
            raise serializers.ValidationError({"folders": "At least one folder."})
        tree = services.create_folder_tree(self.room(), request.user, request.data.get("parent_id"), folders)
        return Response({"folders": tree}, status=201)


class PlaceholdersView(RoomView):
    write = True

    def post(self, request, key):
        room = self.room()
        it = services.create_placeholder(
            room, request.user, request.data.get("parent_id"), request.data.get("name", ""), request.data.get("document_type_id")
        )
        room = self.fresh_room()
        return Response(items_payload(room, [room.items[it.id]])[0], status=201)


class UploadsView(RoomView):
    write = True

    def post(self, request, key):
        try:
            size = int(request.data.get("size"))
        except (TypeError, ValueError):
            raise serializers.ValidationError({"size": "The file size in bytes."}) from None
        up, put = services.start_upload(
            self.room(),
            request.user,
            parent_id=request.data.get("parent_id"),
            placeholder_id=request.data.get("placeholder_id"),
            name=request.data.get("name", ""),
            content_type=request.data.get("content_type", ""),
            size=size,
        )
        return Response({"upload_id": str(up.id), **put}, status=201)


class UploadCompleteView(RoomView):
    write = True

    def post(self, request, key, upload_id):
        up = Upload.objects.filter(pk=upload_id, project=self.access.project, user=request.user).first()
        if not up:
            raise services.not_found()
        it = services.complete_upload(self.fresh_room, request.user, up)
        room = self.fresh_room()
        return Response(items_payload(room, [room.items[it.id]])[0])


class DeletionsView(RoomView):
    def get(self, request, key):
        room = self.room()
        out = []
        qs = Deletion.objects.filter(project=self.access.project, restored_at__isnull=True).select_related("deleted_by")
        for d in qs.order_by("-created_at")[:100]:
            roots = list(Item.objects.filter(pk__in=d.root_ids, deletion=d))
            if not roots or not all(room.can_manage_at(r.parent_id if r.parent_id in room.items else None) for r in roots):
                continue
            out.append(
                {
                    "id": d.id,
                    "deleted_at": d.created_at,
                    "deleted_by": person(d.deleted_by),
                    "items": [{"id": r.id, "name": r.name, "kind": r.kind} for r in roots],
                    "item_count": Item.objects.filter(deletion=d).count(),
                }
            )
        return Response(out)


class RestoreView(RoomView):
    write = True

    def post(self, request, key, deletion_id):
        d = get_object_or_404(Deletion, pk=deletion_id, project=self.access.project)
        restored = services.restore(self.fresh_room, request.user, d)
        room = self.fresh_room()
        return Response(items_payload(room, [room.items[r.id] for r in restored]))


class DocumentTypesView(RoomView):
    def get(self, request, key):
        return Response(
            [{"id": t.id, "name": t.display_name} for t in DocumentType.objects.filter(deleted_at__isnull=True)]
        )


class SearchView(RoomView):
    def get(self, request, key):
        room = self.room()
        q = (request.query_params.get("q") or "").strip().lower()
        kind = request.query_params.get("kind")
        type_id = request.query_params.get("document_type")
        if len(q) > 255:
            raise serializers.ValidationError({"q": "255 characters at most."})
        hits = []
        for it in room.items.values():
            if it.id not in room.full:
                continue
            if q and q not in it.name.lower():
                continue
            if kind in ("folder", "file") and it.kind != kind:
                continue
            if type_id == "none" and (it.kind != Item.FILE or it.document_type_id):
                continue
            if type_id and type_id != "none" and it.document_type_id != type_id:
                continue
            hits.append(it)
        hits.sort(key=lambda i: natural_key(i.name))
        payload = items_payload(room, hits[:200])
        for p, it in zip(payload, hits[:200], strict=False):
            p["path"] = [a.name for a in room.ancestors(it)]
        return Response({"items": payload, "total": len(hits)})


def _preview_kind(ct: str) -> str | None:
    ct = (ct or "").lower()
    if ct == "application/pdf":
        return "pdf"
    if ct.startswith("image/"):
        return "image"
    if ct.startswith("video/"):
        return "video"
    if ct.startswith("audio/"):
        return "audio"
    if "spreadsheet" in ct or "ms-excel" in ct or ct.endswith("csv"):
        return "sheet"
    if ct.startswith("text/") or ct in ("application/json",):
        return "text"
    return None


class LinkView(RoomView):
    def get(self, request, key, item_id, which):
        room = self.room()
        it = services.shown_or_404(room, item_id)
        if it.kind != Item.FILE:
            raise DueError("Folders can't be opened as files.", code="not_a_file", status_code=422)
        if it.id not in room.full:
            raise services.not_found()
        if which == "download-link" and not room.can[it.id].download:
            raise Forbidden("You can view this file but not download it.")
        if it.is_placeholder:
            raise DueError("Nothing has been uploaded here yet.", code="not_uploaded", status_code=409)
        if which == "view-link":
            from .tasks import is_office, preview_key, preview_state, request_preview

            kind = _preview_kind(it.content_type)
            url = None
            if kind is None and is_office(it.name, it.content_type):
                # Word and PowerPoint open as a PDF rendering, made on first view.
                if storage.head(preview_key(it.object_key)):
                    kind = "pdf"
                    url = storage.presign_get(preview_key(it.object_key), filename=f"{it.name}.pdf", content_type="application/pdf", inline=True, ttl=storage.VIEW_LINK_TTL)
                elif preview_state(it.object_key) == "failed":
                    kind = None
                else:
                    request_preview(it.object_key, it.name)
                    kind = "converting"
            elif kind and kind != "sheet":
                url = storage.presign_get(it.object_key, filename=it.name, content_type=it.content_type, inline=True, ttl=storage.VIEW_LINK_TTL)
            since = timezone.now() - VIEW_WINDOW
            if not Activity.objects.filter(item=it, actor=request.user, action=Activity.VIEWED, created_at__gte=since).exists():
                services.record(room, request.user, Activity.VIEWED, it)
            resp = Response({"url": url, "kind": kind, "expires_in": storage.VIEW_LINK_TTL, "watermark": request.user.email})
        elif which == "download-link":
            url = storage.presign_get(
                it.object_key, filename=it.name, content_type=it.content_type, inline=False, ttl=storage.DOWNLOAD_LINK_TTL
            )
            services.record(room, request.user, Activity.DOWNLOADED, it)
            resp = Response({"url": url, "expires_in": storage.DOWNLOAD_LINK_TTL})
        else:
            raise services.not_found()
        resp["Cache-Control"] = "no-store"
        return resp


class PreviewView(RoomView):
    """Spreadsheets are rendered as a table in the viewer, so they can be read
    without downloading (the legacy viewer did this)."""

    def get(self, request, key, item_id):
        import io

        from openpyxl import load_workbook

        room = self.room()
        it = services.shown_or_404(room, item_id)
        if it.kind != Item.FILE or it.id not in room.full or it.is_placeholder:
            raise services.not_found()
        if (it.size or 0) > 20 * 1024 * 1024:
            raise DueError("This spreadsheet is too large to preview.", code="not_viewable", status_code=422)
        body = storage.client().get_object(Bucket=storage.bucket(), Key=it.object_key)["Body"].read()
        sheets = []
        if it.name.lower().endswith(".csv") or "csv" in (it.content_type or ""):
            import csv

            rows = list(csv.reader(io.StringIO(body.decode("utf-8-sig", errors="replace"))))[:500]
            sheets.append({"name": it.name, "rows": rows})
        else:
            try:
                wb = load_workbook(io.BytesIO(body), read_only=True, data_only=True)
            except Exception:  # noqa: BLE001
                raise DueError("This file can't be previewed.", code="not_viewable", status_code=422) from None
            for ws in wb.worksheets[:10]:
                rows = []
                for r in ws.iter_rows(values_only=True, max_row=500):
                    rows.append(["" if v is None else str(v) for v in r][:60])
                sheets.append({"name": ws.title, "rows": rows})
        return Response({"sheets": sheets})


class ViewDurationView(RoomView):
    """The viewer reports how long a file stayed open (legacy RecordDocumentViewDuration)."""

    def post(self, request, key, item_id):
        try:
            seconds = max(0, min(int(request.data.get("seconds", 0)), 24 * 3600))
        except (TypeError, ValueError):
            seconds = 0
        row = (
            Activity.objects.filter(item_id=item_id, actor=request.user, action=Activity.VIEWED, project=self.access.project)
            .order_by("-created_at")
            .first()
        )
        if row:
            row.duration_seconds = (row.duration_seconds or 0) + seconds
            row.save(update_fields=["duration_seconds"])
        return Response(status=204)


def _activity_rows(project, params):
    qs = Activity.objects.filter(project=project)
    for f in ("action",):
        if params.get(f):
            qs = qs.filter(action=params[f])
    if params.get("actor"):
        qs = qs.filter(actor_id=params["actor"])
    if params.get("item"):
        qs = qs.filter(item_id=params["item"])
    return qs


class ActivityView(RoomView):
    def get(self, request, key):
        if not self.access.is_manager:
            raise Forbidden("Only project managers can see the data room activity.")
        qs = _activity_rows(self.access.project, request.query_params)
        page = max(1, int(request.query_params.get("page") or 1))
        size = min(100, max(1, int(request.query_params.get("page_size") or 25)))
        total = qs.count()
        rows = qs[(page - 1) * size : page * size]
        return Response(
            {
                "results": [
                    {
                        "id": a.id,
                        "action": a.action,
                        "item_id": a.item_id,
                        "item_kind": a.item_kind,
                        "item_name": a.item_name,
                        "folder_path": a.folder_path,
                        "count": a.count,
                        "duration_seconds": a.duration_seconds,
                        "actor": {"id": a.actor_id, "name": a.actor_name, "email": a.actor_email},
                        "created_at": a.created_at,
                    }
                    for a in rows
                ],
                "total": total,
                "page": page,
                "page_size": size,
            }
        )


class ActivityExportView(RoomView):
    def get(self, request, key):
        if not self.access.is_manager:
            raise Forbidden("Only project managers can export the data room activity.")
        rows = [
            [
                a.actor_name,
                a.actor_email,
                a.action.title(),
                a.item_name,
                a.folder_path,
                a.count,
                a.duration_seconds or "",
                a.created_at.strftime("%Y-%m-%d %H:%M:%S"),
            ]
            for a in _activity_rows(self.access.project, request.query_params)[:50000]
        ]
        data = write_xlsx("Activity", ["Name", "Email", "Action", "Item", "Folder", "Items", "Seconds open", "When (UTC)"], rows)
        return _xlsx(data, f"{self.access.project.slug}-data-room-activity.xlsx")


def _xlsx(data: bytes, filename: str):
    resp = HttpResponse(data, content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    resp["Content-Disposition"] = f'attachment; filename="{filename}"'
    resp["Cache-Control"] = "no-store"
    return resp


class IndexExportView(RoomView):
    def get(self, request, key):
        data = indexio.export_index(self.room())
        return _xlsx(data, f"{self.access.project.slug}-index.xlsx")


class IndexParseView(RoomView):
    parser_classes = [MultiPartParser]
    write = True

    def post(self, request, key):
        if request.membership.role in ("CLIENT", "VENDOR"):
            raise Forbidden("Clients and vendors can't import an index.")
        f = request.FILES.get("file")
        if not f:
            raise serializers.ValidationError({"file": "Choose a file."})
        return Response(read_upload(f))


class IndexImportView(RoomView):
    write = True

    def post(self, request, key):
        rows = request.data.get("rows")
        if not isinstance(rows, list):
            raise serializers.ValidationError({"rows": "A list of rows."})
        tree = indexio.build_tree(rows)
        n = indexio.import_tree(self.room(), request.user, request.data.get("parent_id"), tree)
        return Response({"created": n}, status=201)


def _zip_status(job: ZipJob) -> str:
    now = timezone.now()
    if now - job.created_at > ZIP_RETENTION:
        return "expired"
    if job.status in (ZipJob.QUEUED, ZipJob.PROCESSING) and now - job.updated_at > ZIP_STALE:
        return ZipJob.FAILED
    if job.status == ZipJob.QUEUED and now - job.updated_at > ZIP_UNCLAIMED:
        return ZipJob.FAILED
    return job.status


def _zip_dict(job: ZipJob, project):
    status = _zip_status(job)
    out = {
        "id": job.id,
        "status": status,
        "file_count": job.file_count,
        "total_size": job.total_size,
        "created_at": job.created_at,
        "parts": [],
    }
    if status == ZipJob.READY:
        for p in job.parts:
            name = f"{project.slug}-{job.created_at:%Y%m%d-%H%M}" + (f"-part{p['number']}" if len(job.parts) > 1 else "") + ".zip"
            out["parts"].append(
                {
                    "number": p["number"],
                    "size": p["size"],
                    "url": storage.presign_get(p["key"], filename=name, content_type="application/zip", inline=False, ttl=storage.ZIP_PART_TTL),
                }
            )
    return out


class DownloadsView(RoomView):
    def get(self, request, key):
        since = timezone.now() - ZIP_RETENTION
        jobs = ZipJob.objects.filter(project=self.access.project, user=request.user, created_at__gte=since).order_by("-created_at")[:20]
        r = Response([_zip_dict(j, self.access.project) for j in jobs])
        r["Cache-Control"] = "no-store"
        return r

    def post(self, request, key):
        ids = _ids(request.data.get("item_ids"))
        if not 1 <= len(ids) <= 1000 or len(set(ids)) != len(ids):
            raise serializers.ValidationError({"item_ids": "Between 1 and 1000 different items."})
        room = self.room()
        picked = [services.shown_or_404(room, i) for i in ids]
        picked_ids = {p.id for p in picked}
        picked = [p for p in picked if not any(a.id in picked_ids for a in room.ancestors(p))]
        entries = []
        roots_with_files = []
        for root in picked:
            base = room.ancestors(root)
            items = [root] + room.descendants(root)
            files = 0
            for it in sorted(items, key=lambda i: [int(x) for x in room.index_of(i.id).split(".")]):
                rel = "/".join(room.path_names(it)[len(base):])
                if it.kind == Item.FOLDER and it.id in room.full:
                    entries.append({"path": rel + "/", "key": None, "size": 0})
                elif it.kind == Item.FILE and room.can.get(it.id) and room.can[it.id].download:
                    entries.append({"path": rel, "key": it.object_key, "size": it.size or 0})
                    files += 1
            if files:
                roots_with_files.append((root, files))
        file_entries = [e for e in entries if e["key"]]
        if not file_entries:
            raise DueError("Nothing you picked can be downloaded.", code="nothing_to_download", status_code=422)
        now = timezone.now()
        ZipJob.objects.filter(project=self.access.project, user=request.user).filter(
            Q(status=ZipJob.PROCESSING, updated_at__lt=now - ZIP_STALE)
            | Q(status=ZipJob.QUEUED, updated_at__lt=now - ZIP_UNCLAIMED)
        ).update(status=ZipJob.FAILED, failure="stale")
        active = ZipJob.objects.filter(
            project=self.access.project, user=request.user, status__in=[ZipJob.QUEUED, ZipJob.PROCESSING]
        ).first()
        if active:
            raise DueError("A zip of this project is already being prepared for you.", code="download_in_progress", status_code=409)
        job = ZipJob.objects.create(
            project=self.access.project,
            user=request.user,
            entries=entries,
            file_count=len(file_entries),
            total_size=sum(e["size"] for e in file_entries),
        )
        for root, files in roots_with_files:
            services.record(room, request.user, Activity.DOWNLOADED, root, count=files)
        build_zip.delay(job.id)
        job.refresh_from_db()
        r = Response(_zip_dict(job, self.access.project), status=202)
        r["Cache-Control"] = "no-store"
        return r


class DownloadView(RoomView):
    def get(self, request, key, job_id):
        job = ZipJob.objects.filter(pk=job_id, project=self.access.project, user=request.user).first()
        if not job:
            raise services.not_found()
        r = Response(_zip_dict(job, self.access.project))
        r["Cache-Control"] = "no-store"
        return r


class PeopleView(RoomView):
    """People on the project's teams (for reviewer assignment)."""

    def get(self, request, key):
        from apps.projects.models import TeamMember

        from apps.projects.access import people_visible_to

        visible = people_visible_to(request.membership, self.access.project)
        seen = {}
        for tm in TeamMember.objects.filter(team__project=self.access.project, team__deleted_at__isnull=True).select_related("user"):
            if visible is None or tm.user_id in visible:
                seen[tm.user_id] = person(tm.user)
        return Response(sorted(seen.values(), key=lambda p: p["name"].lower()))
