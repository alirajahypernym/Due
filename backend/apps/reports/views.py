"""Reports (rendered from templates and answers), report comments, the
project-details form, and the template builder's API."""

import re

from django.db import transaction
from django.http import Http404, HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.text import slugify
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.exceptions import DueError, Forbidden
from apps.core.ids import new_id
from apps.dataroom.models import DocumentType, Item
from apps.dataroom.room import EXTERNAL_ROLES
from apps.dataroom.views import RoomView
from apps.orgs.permissions import HasOrganization
from apps.review import services as review
from apps.review.form import template_refs
from apps.review.models import ProjectTemplate, ReportChapter, Template, TemplateKind

from . import services
from .export import Section, document, to_docx, to_pdf
from .models import ReportComment
from .pages import validate_pages, validate_theme

MAX_COMMENT = 5000
MAX_SECTIONS = 400


class ReportView(RoomView):
    """Reports carry review answers, so they are for the deal team: people
    outside the organization's own roles (clients, vendors) can't open them."""

    write = True

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        if request.membership.role in EXTERNAL_ROLES:
            raise Http404

    def _template(self, template_id) -> Template:
        return get_object_or_404(Template.visible_to(self.access.project.organization_id), pk=template_id)

    def _item(self, room, item_id) -> Item | None:
        if not item_id:
            return None
        it = room.items.get(item_id)
        if it is None or it.kind != Item.FILE or it.id not in room.full:
            raise Http404
        return it


class TreeView(ReportView):
    def get(self, request, key):
        room = self.room()
        data = services.tree(room)
        data["can_manage"] = self.access.is_manager and not self.access.project.is_archived
        return Response(data)


class SectionView(ReportView):
    def get(self, request, key, template_id):
        room = self.room()
        t = self._template(template_id)
        item = self._item(room, request.query_params.get("item"))
        r = services.render(room, t, item)
        comments = ReportComment.objects.filter(project=room.project, template=t, item=item, resolved_at__isnull=True).count()
        return Response({
            "template": {"id": t.id, "name": t.name, "kind": t.kind, "kind_label": t.get_kind_display(), "system": t.system},
            "item": {"id": item.id, "name": item.name, "index": room.index_of(item.id), "review_status": item.review_status} if item else None,
            "pages": r.pages, "terms": r.terms, "answered": r.answered, "empty": r.empty, "comments": comments,
        })


class CommentsView(ReportView):
    def _scope(self, request, template_id):
        room = self.room()
        t = self._template(template_id)
        item_id = request.query_params.get("item") if request.method == "GET" else (request.data.get("item") or request.query_params.get("item"))
        item = self._item(room, item_id)
        return room, t, item

    def get(self, request, key, template_id):
        room, t, item = self._scope(request, template_id)
        qs = ReportComment.objects.filter(project=room.project, template=t, item=item)
        return Response(services.comments_payload(qs))

    def post(self, request, key, template_id):
        room, t, item = self._scope(request, template_id)
        body = (request.data.get("body") or "").strip()
        if not body:
            raise serializers.ValidationError({"body": "Write a comment."})
        if len(body) > MAX_COMMENT:
            raise serializers.ValidationError({"body": "That comment is too long."})
        c = ReportComment.objects.create(project=room.project, template=t, item=item, user=request.user, body=body)
        return Response(services.comments_payload(ReportComment.objects.filter(pk=c.pk))[0], status=201)


class CommentView(ReportView):
    def _comment(self, comment_id):
        return get_object_or_404(ReportComment, pk=comment_id, project=self.access.project)

    def patch(self, request, key, comment_id):
        """{"resolved": bool}"""
        c = self._comment(comment_id)
        if request.data.get("resolved"):
            c.resolved_at, c.resolved_by = timezone.now(), request.user
        else:
            c.resolved_at, c.resolved_by = None, None
        c.save(update_fields=["resolved_at", "resolved_by"])
        return Response(services.comments_payload(ReportComment.objects.filter(pk=c.pk))[0])

    def delete(self, request, key, comment_id):
        c = self._comment(comment_id)
        if c.user_id != request.user.id and not self.access.is_manager:
            raise Forbidden("Only its author or a project manager can delete a comment.")
        c.delete()
        return Response(status=204)


def _filename(name: str, ext: str) -> str:
    base = re.sub(r"[^A-Za-z0-9 ._-]+", "", name).strip()[:80] or "report"
    return f"{base}.{ext}"


class ExportView(ReportView):
    """The whole report, or one section with ?template=&item=, as PDF or Word (?as=pdf|docx; DRF keeps ?format= for itself)."""

    def get(self, request, key):
        fmt = request.query_params.get("as", "pdf")
        if fmt not in ("pdf", "docx"):
            raise serializers.ValidationError({"as": "pdf or docx."})
        from apps.billing.limits import require_plan

        require_plan(request.organization, "Downloading reports")
        room = self.room()
        project = room.project
        template_id = request.query_params.get("template")
        # Which entity details to print beside each entity's name (legacy "customize export").
        from apps.review.entities import EXPORT_FIELDS

        entity_fields = [f for f in (request.query_params.get("entity_fields") or "").split(",") if f in EXPORT_FIELDS] or None
        sections: list[Section] = []
        if template_id:
            t = self._template(template_id)
            item = self._item(room, request.query_params.get("item"))
            r = services.render(room, t, item, entity_fields)
            sections.append(Section("s1", t.name, item.name if item else None, None, r.html))
            name = f"{t.name} - {item.name}" if item else t.name
        else:
            tree = services.tree(room)
            templates = {t.id: t for t in Template.objects.filter(id__in={n["id"] for c in tree["chapters"] for n in c["templates"]} | {n["id"] for n in tree["project"]})}
            jobs = [(templates[n["id"]], None, None) for n in tree["project"]]
            for c in tree["chapters"]:
                for n in c["templates"]:
                    jobs.extend((templates[n["id"]], room.items[d["id"]], c["name"]) for d in n["documents"])
            if not jobs:
                raise DueError("There's nothing to report yet. Review some documents first.", code="report_empty", status_code=409)
            if len(jobs) > MAX_SECTIONS:
                raise DueError(f"This report has more than {MAX_SECTIONS} sections. Export it a chapter at a time.", code="report_too_large", status_code=409)
            rnd = services.renderer(room, list(templates.values()), None, entity_fields)
            from apps.review.services import values_of

            for i, (t, item, chapter) in enumerate(jobs, start=1):
                rnd.item = item
                rnd.doc = values_of(project, item) if item else {}
                r = rnd.render(t)
                sections.append(Section(f"s{i}", t.name, item.name if item else None, chapter, r.html))
            name = project.name
        kind = "Due diligence report" if not template_id else "Report section"
        if fmt == "pdf":
            html = document(project.name, project.organization.name, kind, sections, request.user.name)
            data, ctype = to_pdf(html), "application/pdf"
        else:
            data = to_docx(project.name, project.organization.name, kind, sections, request.user.name)
            ctype = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        resp = HttpResponse(data, content_type=ctype)
        resp["Content-Disposition"] = f'attachment; filename="{_filename(name, fmt)}"'
        return resp


class DetailsView(ReportView):
    """The project-level questions the report quotes (project details and
    defined terms), answered once for the whole project."""

    def get(self, request, key):
        room = self.room()
        sections, questions = services.project_details(room)
        return Response({
            "sections": sections, "questions": questions, "values": review.values_of(room.project, None),
            "can_answer": not room.project.is_archived,
        })

    def put(self, request, key):
        room = self.room()
        value = review.set_answer(
            project=room.project, item=None, room=room, user=request.user,
            question_id=request.data.get("question_id", ""), row=request.data.get("row", "") or "", value=request.data.get("value"),
        )
        return Response({"value": value})


class ReportTemplatesView(ReportView):
    """Project-wide templates in this project's report (reports, generated
    documents, questionnaires, RFI lists)."""

    def get(self, request, key):
        linked = set(ProjectTemplate.objects.filter(project=self.access.project).values_list("template_id", flat=True))
        qs = Template.visible_to(self.access.project.organization_id).filter(kind__in=services.PROJECT_KINDS).order_by("kind", "name")
        return Response([{"id": t.id, "name": t.name, "kind": t.kind, "kind_label": t.get_kind_display(), "system": t.system, "on": t.id in linked} for t in qs])

    def put(self, request, key):
        if not self.access.is_manager:
            raise Forbidden("Only project managers choose what goes in the report.")
        ids = request.data.get("template_ids")
        if not isinstance(ids, list) or not all(isinstance(i, str) for i in ids):
            raise serializers.ValidationError({"template_ids": "A list of template ids."})
        valid = set(Template.visible_to(self.access.project.organization_id).filter(id__in=ids, kind__in=services.PROJECT_KINDS).values_list("id", flat=True))
        with transaction.atomic():
            ProjectTemplate.objects.filter(project=self.access.project, template__kind__in=services.PROJECT_KINDS).delete()
            ProjectTemplate.objects.bulk_create([ProjectTemplate(project=self.access.project, template_id=i) for i in valid])
        return self.get(request, key)


# -- template builder -------------------------------------------------------------


def template_payload(t: Template, org_id) -> dict:
    qs = review.questions_by_id(template_refs([t]))
    extra = {ci.question_id for q in qs.values() for ci in q.items.all()} - set(qs)
    qs.update(review.questions_by_id(extra))
    return {
        "id": t.id, "name": t.name, "slug": t.slug, "kind": t.kind, "kind_label": t.get_kind_display(), "system": t.system,
        "editable": not t.system and t.organization_id == org_id, "priority": t.priority,
        "pages": validate_pages(t.pages or []), "theme": t.theme,  # sanitized for the builder, which shows the HTML
        "document_type_ids": [d.id for d in t.document_types.all()], "chapter_ids": [c.id for c in t.chapters.all()],
        "questions": {qid: review.question_dict(q) for qid, q in qs.items()},
        "updated_at": t.updated_at,
    }


def _blank_pages():
    pid, cid, tid = new_id(), new_id(), new_id()
    return [{"id": pid, "pageNumber": 1, "elements": [{
        "id": cid, "type": "CONTAINER", "order": 1, "rules": [], "orientation": "VERTICAL",
        "style": {"width": "100%", "height": "100%", "offsetX": None, "offsetY": None},
        "children": [{"id": tid, "type": "TEXT", "order": 1, "rules": [], "containerId": cid, "textHorizontalAlignment": "LEFT",
                      "style": {"width": "100%", "height": "100%", "offsetX": None, "offsetY": None}, "htmlContent": "<h2>Untitled section</h2>"}],
    }]}]


def _unique_slug(name: str) -> str:
    return f"{slugify(name)[:200] or 'template'}-{new_id()[:8].lower()}"


def _require_manager(request):
    if not request.membership.is_manager:
        raise Forbidden("Only organization owners and admins can edit templates.")


def create_template(request):
    """POST /library/templates {name, kind} or {from: template id} to clone."""
    _require_manager(request)
    org = request.organization
    src_id = request.data.get("from")
    if src_id:
        src = get_object_or_404(Template.visible_to(org.id), pk=src_id)
        name = (request.data.get("name") or f"{src.name} (copy)").strip()[:255]
        with transaction.atomic():
            t = Template.objects.create(
                name=name, slug=_unique_slug(name), kind=src.kind, pages=validate_pages(src.pages or []), theme=src.theme,
                priority=src.priority, organization=org, creator=request.user, clone_source=src,
            )
            t.document_types.set(src.document_types.all())
            t.chapters.set(src.chapters.all())
    else:
        name = (request.data.get("name") or "").strip()[:255]
        if not name:
            raise serializers.ValidationError({"name": "Name the template."})
        kind = request.data.get("kind") or TemplateKind.REPORT
        if kind not in TemplateKind.values:
            raise serializers.ValidationError({"kind": "Choose what the template is for."})
        t = Template.objects.create(name=name, slug=_unique_slug(name), kind=kind, pages=_blank_pages(), organization=org, creator=request.user)
    return Response(template_payload(t, org.id), status=201)


class TemplateView(APIView):
    permission_classes = [HasOrganization]

    def _get(self, request, pk) -> Template:
        return get_object_or_404(Template.visible_to(request.organization.id).prefetch_related("document_types", "chapters"), pk=pk)

    def _own(self, request, pk) -> Template:
        t = self._get(request, pk)
        _require_manager(request)
        if t.system or t.organization_id != request.organization.id:
            raise Forbidden("Built-in templates are read-only. Make a copy to change it.")
        return t

    def get(self, request, pk):
        return Response(template_payload(self._get(request, pk), request.organization.id))

    def patch(self, request, pk):
        t = self._own(request, pk)
        d = request.data
        fields = []
        if "name" in d:
            name = (d.get("name") or "").strip()[:255]
            if not name:
                raise serializers.ValidationError({"name": "Name the template."})
            t.name = name
            fields.append("name")
        if "kind" in d:
            if d["kind"] not in TemplateKind.values:
                raise serializers.ValidationError({"kind": "Choose what the template is for."})
            t.kind = d["kind"]
            fields.append("kind")
        if "pages" in d:
            t.pages = validate_pages(d["pages"])
            fields.append("pages")
        if "theme" in d:
            t.theme = validate_theme(d["theme"])
            fields.append("theme")
        if "priority" in d:
            if not isinstance(d["priority"], int) or not -100 <= d["priority"] <= 100:
                raise serializers.ValidationError({"priority": "A whole number from -100 to 100."})
            t.priority = d["priority"]
            fields.append("priority")
        with transaction.atomic():
            if fields:
                t.save(update_fields=[*fields, "updated_at"])
            if "document_type_ids" in d:
                ids = d["document_type_ids"] if isinstance(d["document_type_ids"], list) else []
                t.document_types.set(DocumentType.objects.filter(id__in=ids, deleted_at__isnull=True))
            if "chapter_ids" in d:
                ids = d["chapter_ids"] if isinstance(d["chapter_ids"], list) else []
                t.chapters.set(ReportChapter.objects.filter(id__in=ids))
        t.refresh_from_db()
        return Response(template_payload(t, request.organization.id))

    def delete(self, request, pk):
        t = self._own(request, pk)
        t.deleted_at = timezone.now()
        t.save(update_fields=["deleted_at"])
        return Response(status=204)


class ChaptersView(APIView):
    permission_classes = [HasOrganization]

    def get(self, request):
        return Response([{"id": c.id, "name": c.name} for c in ReportChapter.objects.all()])


class DocumentTypesView(APIView):
    permission_classes = [HasOrganization]

    def get(self, request):
        return Response([{"id": d.id, "name": d.display_name} for d in DocumentType.objects.filter(deleted_at__isnull=True).order_by("display_name")])
