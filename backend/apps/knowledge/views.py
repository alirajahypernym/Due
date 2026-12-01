"""Knowledge management under /api/v1/knowledge."""

import datetime
import mimetypes
import uuid
from datetime import timedelta

from django.db import transaction
from django.db.models import Count, Q
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response as R
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.core.exceptions import DueError, Forbidden
from apps.core.sheets import read_upload, write_xlsx
from apps.core.text import clean_text
from apps.dataroom import names, storage
from apps.dataroom import services as room_services
from apps.dataroom.models import Item
from apps.dataroom.present import person
from apps.dataroom.room import Room
from apps.dataroom.views import _xlsx
from apps.orgs.models import Membership, SEATED_ROLES
from apps.orgs.permissions import IsOrgInternal
from apps.projects.access import access_for, get_project_access
from apps.projects.models import Flag, Project
from apps.rfi import services as rfi_services
from apps.rfi.access import RfiAccess
from apps.rfi.models import Category, Vendor

from .models import DocumentSet, DocumentSetFile, DocumentSetLink, QuestionnaireSet, QuestionnaireSetLink

MAX_FILE = 2 * 1024**3
MAX_QUESTIONS = 2000
PRIORITY = {"": "", "high": "HIGH", "medium": "MEDIUM", "low": "LOW", "h": "HIGH", "m": "MEDIUM", "l": "LOW"}


def _bad(msg, code="validation_error", status=422):
    return DueError(msg, code=code, status_code=status)


class KnowledgeView(APIView):
    permission_classes = [IsOrgInternal]
    model = DocumentSet

    def sets(self):
        return self.model.objects.filter(organization=self.request.organization, deleted_at__isnull=True)

    def get_set(self, pk):
        return get_object_or_404(self.sets().prefetch_related("owners"), pk=pk)

    def can_edit(self, s) -> bool:
        m = self.request.membership
        return m.is_manager or s.created_by_id == m.user_id or any(o.id == m.user_id for o in s.owners.all())

    def require_edit(self, s):
        if not self.can_edit(s):
            raise Forbidden("Only the set's owners and organization admins can change it.")

    def links(self, s):
        out = []
        for link in s.links.filter(**({"detached_at__isnull": True} if self.model is DocumentSet else {})).select_related("project"):
            acc = access_for(self.request.membership, link.project)
            if not acc:
                continue
            row = {"project": {"id": link.project.id, "name": link.project.name, "slug": link.project.slug}, "version": link.version, "attached_at": link.attached_at, "outdated": link.version < s.version}
            if isinstance(link, DocumentSetLink):
                row["folder_id"] = link.folder_id
            else:
                row["created"] = link.created
                row["vendor"] = link.vendor.name if link.vendor_id else None
            out.append(row)
        return out

    def payload(self, s, detail=False):
        today = timezone.localdate()
        d = {
            "id": s.id, "name": s.name, "description": s.description, "review_date": s.review_date,
            "review_due": bool(s.review_date and s.review_date <= today), "version": s.version,
            "owners": [person(o) for o in s.owners.all()], "created_by": person(s.created_by),
            "created_at": s.created_at, "updated_at": s.updated_at, "can_edit": self.can_edit(s),
        }
        if isinstance(s, DocumentSet):
            files = [f for f in s.files.all() if f.completed_at and not f.deleted_at and not f.replaced_at] if detail else None
            d["file_count"] = getattr(s, "file_count", None) if not detail else len(files)
            d["size"] = sum(f.size for f in files) if detail else None
            if detail:
                d["files"] = [{"id": str(f.id), "name": f.name, "size": f.size, "content_type": f.content_type, "version": f.version, "uploaded_by": person(f.uploaded_by), "created_at": f.created_at} for f in files]
                d["history"] = [{"id": str(f.id), "name": f.name, "version": f.version, "replaced_at": f.replaced_at, "deleted_at": f.deleted_at, "created_at": f.created_at}
                                for f in s.files.filter(completed_at__isnull=False).filter(Q(replaced_at__isnull=False) | Q(deleted_at__isnull=False)).order_by("-created_at")[:50]]
        else:
            d["question_count"] = len(s.questions or [])
            d["source_name"] = s.source_name
            if detail:
                d["questions"] = s.questions
        d["links"] = self.links(s) if detail else len(self.links(s))
        return d

    def clean_meta(self, data, partial):
        out = {}
        if "name" in data or not partial:
            name = clean_text(data.get("name") if isinstance(data.get("name"), str) else "")
            if not name:
                raise serializers.ValidationError({"name": "Give the set a name."})
            out["name"] = name[:255]
        if "description" in data:
            out["description"] = (data.get("description") or "").strip()[:5000]
        if "review_date" in data:
            try:
                out["review_date"] = datetime.date.fromisoformat(data["review_date"]) if data.get("review_date") else None
            except (TypeError, ValueError):
                raise serializers.ValidationError({"review_date": "Pick a valid date."}) from None
        if "owner_ids" in data:
            ids = data.get("owner_ids") or []
            if not isinstance(ids, list):
                raise serializers.ValidationError({"owner_ids": "A list of ids."})
            ok = set(Membership.objects.filter(organization=self.request.organization, role__in=SEATED_ROLES, user_id__in=ids).values_list("user_id", flat=True))
            if ok != set(ids):
                raise serializers.ValidationError({"owner_ids": "Owners must be members of your organization."})
            out["owner_ids"] = ids
        return out

    def save_meta(self, s, clean):
        for k, v in clean.items():
            if k != "owner_ids":
                setattr(s, k, v)
        s.save()
        if "owner_ids" in clean:
            s.owners.set(clean["owner_ids"])


class SetsView(KnowledgeView):
    def get(self, request):
        qs = self.sets().select_related("created_by").prefetch_related("owners")
        if self.model is DocumentSet:
            qs = qs.annotate(file_count=Count("files", filter=Q(files__completed_at__isnull=False, files__deleted_at__isnull=True, files__replaced_at__isnull=True)))
        q = (request.query_params.get("q") or "").strip()
        if q:
            qs = qs.filter(Q(name__icontains=q) | Q(description__icontains=q))
        return R([self.payload(s) for s in qs])

    def post(self, request):
        clean = self.clean_meta(request.data, partial=False)
        s = self.model(organization=request.organization, created_by=request.user)
        with transaction.atomic():
            self.save_meta(s, clean)
            if "owner_ids" not in clean:
                s.owners.add(request.user)
        return R(self.payload(self.get_set(s.id), detail=True), status=201)


class SetView(KnowledgeView):
    def get(self, request, pk):
        return R(self.payload(self.get_set(pk), detail=True))

    def patch(self, request, pk):
        s = self.get_set(pk)
        self.require_edit(s)
        clean = self.clean_meta(request.data, partial=True)
        if self.model is QuestionnaireSet and "questions" in request.data:
            s.questions = clean_questions(request.data["questions"])
            s.source_name = clean_text(str(request.data.get("source_name") or s.source_name))[:255]
            s.version += 1
        self.save_meta(s, clean)
        return R(self.payload(self.get_set(pk), detail=True))

    def delete(self, request, pk):
        s = self.get_set(pk)
        self.require_edit(s)
        s.deleted_at = timezone.now()
        s.save(update_fields=["deleted_at"])
        return R(status=204)


# -- document sets ----------------------------------------------------------------


def _key(org_id, set_id, file_id, name, content_type):
    ext = ""
    if "." in name:
        cand = name.rsplit(".", 1)[1].lower()
        if 0 < len(cand) <= 16 and cand.isalnum():
            ext = "." + cand
    if not ext and content_type:
        ext = (mimetypes.guess_extension(content_type) or "").lower()
    return f"{org_id}/knowledge/{set_id}/{file_id}{ext}"


class UploadsView(KnowledgeView):
    def post(self, request, pk):
        s = self.get_set(pk)
        self.require_edit(s)
        name = names.normalize(request.data.get("name") or "")
        try:
            size = int(request.data.get("size"))
        except (TypeError, ValueError):
            raise _bad("Missing file size.") from None
        if not 0 < size <= MAX_FILE:
            raise _bad("Files must be between 1 byte and 2 GB.", "invalid_size")
        ct = (request.data.get("content_type") or "application/octet-stream")[:255]
        f = DocumentSetFile(set=s, name=name, size=size, content_type=ct, uploaded_by=request.user, expires_at=timezone.now() + timedelta(seconds=storage.UPLOAD_TTL))
        f.object_key = _key(request.organization.id, s.id, f.id, name, ct)
        f.save()
        return R({"file_id": str(f.id), "upload": storage.presign_put(f.object_key, ct, size)}, status=201)


class UploadCompleteView(KnowledgeView):
    def post(self, request, pk, fid):
        s = self.get_set(pk)
        self.require_edit(s)
        with transaction.atomic():
            s = DocumentSet.objects.select_for_update().get(pk=s.pk)
            f = get_object_or_404(DocumentSetFile.objects.select_for_update(), pk=fid, set=s, deleted_at__isnull=True)
            if f.completed_at:
                return R({"ok": True, "version": s.version})
            if f.expires_at < timezone.now():
                raise _bad("This upload expired. Start it again.", "upload_expired", 409)
            meta = storage.head(f.object_key)
            if meta is None or int(meta.get("ContentLength", -1)) != f.size:
                raise _bad("The file hasn't arrived yet.", "upload_not_received", 409)
            now = timezone.now()
            s.version += 1
            s.save(update_fields=["version", "updated_at"])
            s.files.filter(name__iexact=f.name, completed_at__isnull=False, replaced_at__isnull=True, deleted_at__isnull=True).exclude(pk=f.pk).update(replaced_at=now)
            f.completed_at, f.version = now, s.version
            f.save(update_fields=["completed_at", "version"])
        return R({"ok": True, "version": s.version})


class SetFileView(KnowledgeView):
    def _f(self, pk, fid):
        s = self.get_set(pk)
        return s, get_object_or_404(DocumentSetFile, pk=fid, set=s, completed_at__isnull=False)

    def get(self, request, pk, fid):
        _, f = self._f(pk, fid)
        url = storage.presign_get(f.object_key, filename=f.name, content_type=f.content_type, inline=False, ttl=storage.DOWNLOAD_LINK_TTL)
        return R({"url": url})

    def delete(self, request, pk, fid):
        s, f = self._f(pk, fid)
        self.require_edit(s)
        with transaction.atomic():
            s = DocumentSet.objects.select_for_update().get(pk=s.pk)
            f.deleted_at = timezone.now()
            f.save(update_fields=["deleted_at"])
            s.version += 1
            s.save(update_fields=["version", "updated_at"])
        return R(status=204)


def _project(request, project_id) -> tuple:
    if not isinstance(project_id, str) or not project_id:
        raise serializers.ValidationError({"project_id": "Choose a project."})
    access = get_project_access(request, project_id)
    if access.project.is_archived:
        raise _bad("This project is archived. Restore it to make changes.", "project_archived", 409)
    return access


def _copy_files(room: Room, user, s: DocumentSet, folder: Item, since_version: int) -> int:
    files = s.files.filter(completed_at__isnull=False, deleted_at__isnull=True, replaced_at__isnull=True, version__gt=since_version)
    taken = {c.name.lower() for c in Item.objects.filter(parent=folder, deleted_at__isnull=True)}
    now, n = timezone.now(), 0
    for f in files:
        key = storage.file_key(room.project.organization_id, room.project.id, str(uuid.uuid4()), f.name, f.content_type)
        storage.copy(f.object_key, key)
        name = names.unique_name(f.name, taken, is_file=True)
        taken.add(name.lower())
        Item.objects.create(project=room.project, parent=folder, kind=Item.FILE, name=name, object_key=key, size=f.size,
                            content_type=f.content_type, created_by=user, uploaded_by=user, uploaded_at=now, updated_at=now)
        n += 1
    return n


class DocumentSetAttachView(KnowledgeView):
    """POST {project_id}: action attach, sync (copy what's new) or detach."""

    def post(self, request, pk, action):
        s = self.get_set(pk)
        access = _project(request, request.data.get("project_id"))
        if not access.can(Flag.MANAGE_ALL_ITEMS):
            raise Forbidden("Only people who manage the project's data room can attach document sets.")
        room = Room(access, request.membership)
        link = DocumentSetLink.objects.filter(set=s, project=access.project, detached_at__isnull=True).first()
        with transaction.atomic():
            room_services.lock_tree(access.project)
            if action == "attach":
                if link:
                    raise _bad("This set is already in that project.", "already_attached", 409)
                folder = room_services.create_folder(room, request.user, None, s.name)
                n = _copy_files(room, request.user, s, folder, 0)
                DocumentSetLink.objects.create(set=s, project=access.project, folder=folder, version=s.version, attached_by=request.user)
                return R({"copied": n, "folder_id": folder.id}, status=201)
            if not link:
                raise Http404
            folder = Item.objects.filter(pk=link.folder_id, deleted_at__isnull=True).first()
            if action == "sync":
                if not folder:
                    raise _bad("The set's folder was deleted. Detach the set and attach it again.", "folder_gone", 409)
                n = _copy_files(room, request.user, s, folder, link.version)
                link.version = s.version
                link.save(update_fields=["version"])
                return R({"copied": n, "folder_id": folder.id})
            if action == "detach":
                if folder:
                    room_services.delete(room, request.user, [folder.id])
                link.detached_at = timezone.now()
                link.save(update_fields=["detached_at"])
                return R({"ok": True})
        raise Http404


# -- questionnaire sets ------------------------------------------------------------


def clean_questions(rows) -> list[dict]:
    if not isinstance(rows, list):
        raise serializers.ValidationError({"questions": "A list of questions."})
    out = []
    for i, r in enumerate(rows, start=1):
        if not isinstance(r, dict):
            continue
        q = clean_text(str(r.get("question") or ""))
        if not q:
            continue
        pr = PRIORITY.get(str(r.get("priority") or "").strip().lower())
        if pr is None:
            raise _bad(f"Question {i}: priority “{r.get('priority')}” isn't High, Medium or Low.", "invalid_priority")
        out.append({"question": q[:5000], "details": str(r.get("details") or "").strip()[:5000], "category": clean_text(str(r.get("category") or ""))[:255], "priority": pr})
    if len(out) > MAX_QUESTIONS:
        raise _bad(f"At most {MAX_QUESTIONS} questions in a set.")
    return out


class ParseView(KnowledgeView):
    parser_classes = [MultiPartParser]

    def post(self, request):
        f = request.FILES.get("file")
        if not f:
            raise serializers.ValidationError({"file": "Choose a file."})
        return R(read_upload(f))


class QuestionnaireTemplateView(KnowledgeView):
    def get(self, request):
        rows = [["Do you have a modern slavery policy?", "Attach the current policy.", "Policies", "High"]]
        return _xlsx(write_xlsx("Questions", ["Question", "Details", "Category", "Priority"], rows), "questionnaire-template.xlsx")


class QuestionnaireAttachView(KnowledgeView):
    model = QuestionnaireSet

    def post(self, request, pk):
        s = self.get_set(pk)
        if not s.questions:
            raise _bad("This set has no questions yet.", "empty_set")
        access = _project(request, request.data.get("project_id"))
        ra = RfiAccess(access, request.membership)
        if not ra.can_create:
            raise Forbidden("You can't raise requests in that project.")
        vendor = None
        if request.data.get("vendor_id"):
            vendor = Vendor.objects.filter(id=request.data["vendor_id"], organization=request.organization, deleted_at__isnull=True).first()
            if not vendor:
                raise serializers.ValidationError({"vendor_id": "Choose a vendor of your organization."})
        if not request.data.get("again") and QuestionnaireSetLink.objects.filter(set=s, project=access.project, vendor=vendor, version=s.version).exists():
            raise _bad("This version was already sent to that project. Send it again to raise the requests twice.", "already_sent", 409)
        cats = {c.name.strip().lower(): c.id for c in Category.objects.filter(Q(project__isnull=True) | Q(project=access.project))}
        room = Room(access, request.membership)
        unmatched = sorted({q["category"] for q in s.questions if q.get("category") and q["category"].lower() not in cats})
        with transaction.atomic():
            for q in s.questions:
                cid = cats.get((q.get("category") or "").lower())
                rfi_services.create(ra, request.user, room, {
                    "question": q["question"], "details": q.get("details") or "", "priority": q.get("priority") or "",
                    "category_ids": [cid] if cid else [], "assignee_ids": request.data.get("assignee_ids") or [],
                }, vendor=vendor, source_set=s)
            QuestionnaireSetLink.objects.create(set=s, project=access.project, vendor=vendor, version=s.version, created=len(s.questions), attached_by=request.user)
        return R({"created": len(s.questions), "unmatched_categories": unmatched, "project": {"slug": access.project.slug}}, status=201)


class AttachableProjectsView(KnowledgeView):
    """Live projects the caller could attach material to."""

    def get(self, request):
        out = []
        for p in Project.objects.filter(organization=request.organization, archived_at__isnull=True).order_by("name"):
            acc = access_for(request.membership, p)
            if not acc:
                continue
            out.append({"id": p.id, "name": p.name, "slug": p.slug, "documents": acc.can(Flag.MANAGE_ALL_ITEMS), "requests": RfiAccess(acc, request.membership).can_create})
        return R(out)


class OwnersView(KnowledgeView):
    def get(self, request):
        ids = Membership.objects.filter(organization=request.organization, role__in=SEATED_ROLES).values_list("user_id", flat=True)
        return R([person(u) for u in User.objects.filter(id__in=ids).order_by("name")])
