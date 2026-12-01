"""Document review, the risk register and the library (question bank,
templates, key-issue rules)."""

from django.db import transaction
from django.db.models import Count, Q
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.exceptions import DueError, Forbidden
from apps.core.sheets import write_xlsx
from apps.dataroom import services as room_services
from apps.dataroom.models import Assignment, Item
from apps.dataroom.present import items_payload
from apps.dataroom.room import EXTERNAL_ROLES, Room
from apps.dataroom.views import RoomView, _xlsx
from apps.orgs.permissions import HasOrganization

from . import services
from .library_edit import KeyIssueCreateMixin, LibraryView
from .models import (
    KeyIssue,
    ProjectTemplate,
    Question,
    QuestionType,
    Risk,
    RiskComment,
    Scope,
    Template,
    TemplateKind,
)
from .serializers import INSURANCE, RiskSerializer

# -- document review --------------------------------------------------------------


def _review_rights(room: Room, item: Item, membership):
    external = membership.role in EXTERNAL_ROLES
    assigned = Assignment.objects.filter(item=item, user_id=membership.user_id).exists()
    can_answer = item.id in room.full and not external and not room.project.is_archived
    can_complete = can_answer and (room.access.is_manager or assigned or room.can[item.id].manage)
    return can_answer, can_complete


class ReviewQueueView(RoomView):
    """Files the caller sees in full, with their review status and reviewers."""

    def get(self, request, key):
        room = self.room()
        mine = request.query_params.get("assigned") == "me"
        files = [i for i in room.items.values() if i.kind == Item.FILE and i.id in room.full and not i.is_placeholder]
        if mine:
            assigned = set(Assignment.objects.filter(item__project=room.project, user=request.user).values_list("item_id", flat=True))
            files = [f for f in files if f.id in assigned]
        files.sort(key=lambda i: [int(x) for x in room.index_of(i.id).split(".")])
        payload = items_payload(room, files)
        for p, f in zip(payload, files, strict=True):
            p["review_status"] = f.review_status
            p["reviewed_at"] = f.reviewed_at
            p["path"] = [a.name for a in room.ancestors(f)]
        counts = {"TO_REVIEW": 0, "IN_PROGRESS": 0, "REVIEWED": 0}
        for f in files:
            counts[f.review_status] = counts.get(f.review_status, 0) + 1
        return Response({"items": payload, "counts": counts})


class ReviewView(RoomView):
    write = True

    def _item(self, room, item_id):
        it = room_services.shown_or_404(room, item_id)
        if it.kind != Item.FILE or it.id not in room.full:
            raise Http404
        return it

    def get(self, request, key, item_id):
        room = self.room()
        item = self._item(room, item_id)
        sections, questions = services.checklist(room.project, item)
        can_answer, can_complete = _review_rights(room, item, request.membership)
        data = items_payload(room, [item])[0]
        data["review_status"] = item.review_status
        data["reviewed_at"] = item.reviewed_at
        data["reviewed_by"] = item.reviewed_by.name if item.reviewed_by_id else None
        return Response(
            {
                "item": data,
                "sections": sections,
                "questions": questions,
                "values": services.values_of(room.project, item),
                "can_answer": can_answer,
                "can_complete": can_complete,
                "watermark": request.user.email,
            }
        )

    def put(self, request, key, item_id):
        """Answer one question: {question_id, row?, value}."""
        room = self.room()
        item = self._item(room, item_id)
        can_answer, _ = _review_rights(room, item, request.membership)
        if not can_answer:
            raise Forbidden("You can't answer this review.")
        value = services.set_answer(
            project=room.project,
            item=item,
            room=room,
            user=request.user,
            question_id=request.data.get("question_id", ""),
            row=request.data.get("row", "") or "",
            value=request.data.get("value"),
        )
        return Response({"value": value})

    def post(self, request, key, item_id):
        """Complete (or reopen with {"reopen": true}) the review."""
        room = self.room()
        item = self._item(room, item_id)
        _, can_complete = _review_rights(room, item, request.membership)
        if not can_complete:
            raise Forbidden("Only the assigned reviewers and managers can complete this review.")
        if request.data.get("reopen"):
            item.review_status, item.reviewed_by, item.reviewed_at = "IN_PROGRESS", None, None
        else:
            item.review_status, item.reviewed_by, item.reviewed_at = "REVIEWED", request.user, timezone.now()
        item.save(update_fields=["review_status", "reviewed_by", "reviewed_at"])
        return Response({"review_status": item.review_status, "suggestions": services.suggestions(room.project)})


class ProjectMetricsView(RoomView):
    def get(self, request, key):
        room = self.room()
        files = [i for i in room.items.values() if i.kind == Item.FILE and i.id in room.full and not i.is_placeholder]
        counts = {"TO_REVIEW": 0, "IN_PROGRESS": 0, "REVIEWED": 0}
        for f in files:
            counts[f.review_status] = counts.get(f.review_status, 0) + 1
        open_risks = 0
        if services.can_use_register(self.access, request.membership):
            open_risks = Risk.objects.filter(project=room.project, deleted_at__isnull=True).exclude(status="CLOSED").count()
        return Response({"documents": len(files), "review": counts, "open_risks": open_risks})


# -- risk register --------------------------------------------------------------


class RegisterView(RoomView):
    write = True

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        services.require_register(self.access, request.membership)

    def qs(self):
        return (
            Risk.objects.filter(project=self.access.project, deleted_at__isnull=True)
            .select_related("created_by")
            .prefetch_related("owners", "documents")
            .annotate(comment_count=Count("comments"))
        )


class RisksView(RegisterView):
    def get(self, request, key):
        qs = self.qs()
        p = request.query_params
        if p.get("status"):
            qs = qs.filter(status__in=p.get("status").split(","))
        if p.get("level"):
            qs = qs.filter(risk_level__in=p.get("level").split(","))
        if p.get("category"):
            qs = qs.filter(category__in=p.get("category").split(","))
        q = (p.get("q") or "").strip()
        if q:
            qs = qs.filter(Q(event__icontains=q) | Q(description__icontains=q) | Q(actions__icontains=q))
        order = {"reference": "reference", "-reference": "-reference", "level": "risk_level", "updated": "-updated_at"}.get(p.get("order") or "", "reference")
        qs = qs.order_by(order)
        all_risks = Risk.objects.filter(project=self.access.project, deleted_at__isnull=True)
        return Response(
            {
                "results": RiskSerializer(qs, many=True).data,
                "counts": {
                    "total": all_risks.count(),
                    "open": all_risks.exclude(status="CLOSED").count(),
                    "high": all_risks.filter(risk_level="HIGH").exclude(status="CLOSED").count(),
                },
                "suggestions": services.suggestions(self.access.project),
                "insurance_types": INSURANCE,
            }
        )

    def post(self, request, key):
        ser = RiskSerializer(data=request.data, context={"project": self.access.project, "room": self.room()})
        ser.is_valid(raise_exception=True)
        with transaction.atomic():
            risk = ser.save(project=self.access.project, created_by=request.user, reference=services.next_reference(self.access.project))
        return Response(RiskSerializer(self.qs().get(pk=risk.pk)).data, status=201)


class RiskView(RegisterView):
    def _get(self, risk_id):
        return get_object_or_404(self.qs(), pk=risk_id)

    def get(self, request, key, risk_id):
        risk = self._get(risk_id)
        data = RiskSerializer(risk).data
        data["comments"] = [
            {"id": c.id, "body": c.body, "user": {"id": c.user_id, "name": c.user.name}, "created_at": c.created_at}
            for c in risk.comments.select_related("user")
        ]
        return Response(data)

    def patch(self, request, key, risk_id):
        risk = self._get(risk_id)
        ser = RiskSerializer(risk, data=request.data, partial=True, context={"project": self.access.project, "room": self.room()})
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response(RiskSerializer(self._get(risk_id)).data)

    def delete(self, request, key, risk_id):
        if not self.access.is_manager:
            raise Forbidden("Only project managers can delete risks.")
        risk = self._get(risk_id)
        risk.deleted_at = timezone.now()
        risk.save(update_fields=["deleted_at"])
        return Response(status=204)


class RiskCommentsView(RegisterView):
    def post(self, request, key, risk_id):
        risk = get_object_or_404(Risk, pk=risk_id, project=self.access.project, deleted_at__isnull=True)
        body = (request.data.get("body") or "").strip()
        if not body:
            raise serializers.ValidationError({"body": "Write a comment."})
        c = RiskComment.objects.create(risk=risk, user=request.user, body=body[:10000])
        return Response({"id": c.id, "body": c.body, "user": {"id": request.user.id, "name": request.user.name}, "created_at": c.created_at}, status=201)


class SuggestionView(RegisterView):
    def post(self, request, key, action):
        ki, item = request.data.get("key_issue_id", ""), request.data.get("item_id", "")
        if action == "accept":
            risk = services.accept_suggestion(self.access.project, request.user, ki, item)
            return Response(RiskSerializer(self.qs().get(pk=risk.pk)).data, status=201)
        if action == "dismiss":
            services.reject_suggestion(self.access.project, request.user, ki, item)
            return Response(status=204)
        raise Http404


class RiskExportView(RegisterView):
    def get(self, request, key):
        rows = []
        for r in self.qs():
            rows.append([
                r.reference, r.event, r.description, r.get_category_display(), r.causes, r.controls, r.consequences,
                r.get_risk_level_display(), f"{r.max_possible_loss_currency} {r.max_possible_loss}" if r.max_possible_loss is not None else "",
                f"{r.max_probable_loss_currency} {r.max_probable_loss}" if r.max_probable_loss is not None else "",
                r.actions, r.get_status_display(), ", ".join(o.name for o in r.owners.all()), r.tolerance, r.residual_risk,
                r.key_risk_indicators, r.review_date.isoformat() if r.review_date else "", ", ".join(r.insurance_types),
                ", ".join(d.name for d in r.documents.all()), r.critical_success_factors,
            ])
        data = write_xlsx("Risk register", [
            "Ref", "Event", "Risk", "Category", "Causes", "Controls", "Consequences", "Risk level", "Maximum possible loss",
            "Maximum probable loss", "Actions", "Status", "Owners", "Tolerance", "Residual risk", "Key risk indicators",
            "Review date", "Insurance", "Documents", "Critical success factors",
        ], rows)
        return _xlsx(data, f"{self.access.project.slug}-risk-register.xlsx")


# -- project templates -------------------------------------------------------------


class ProjectTemplatesView(RoomView):
    write = True

    def get(self, request, key):
        linked = set(ProjectTemplate.objects.filter(project=self.access.project, template__kind=TemplateKind.REVIEW).values_list("template_id", flat=True))
        available = Template.visible_to(self.access.project.organization_id).filter(kind=TemplateKind.REVIEW).prefetch_related("document_types").order_by("name")
        return Response(
            {
                "customized": bool(linked),
                "templates": [
                    {"id": t.id, "name": t.name, "system": t.system, "document_types": [d.display_name for d in t.document_types.all()], "on": (t.id in linked) if linked else True}
                    for t in available
                ],
            }
        )

    def put(self, request, key):
        if not self.access.is_manager:
            raise Forbidden("Only project managers choose the review templates.")
        ids = request.data.get("template_ids")
        if not isinstance(ids, list):
            raise serializers.ValidationError({"template_ids": "A list of template ids."})
        valid = set(Template.visible_to(self.access.project.organization_id).filter(id__in=ids).values_list("id", flat=True))
        with transaction.atomic():
            ProjectTemplate.objects.filter(project=self.access.project, template__kind=TemplateKind.REVIEW).delete()
            ProjectTemplate.objects.bulk_create([ProjectTemplate(project=self.access.project, template_id=i) for i in valid])
        return self.get(request, key)


# -- library ------------------------------------------------------------------------


class QuestionsView(APIView):
    permission_classes = [HasOrganization]

    def get(self, request):
        qs = Question.visible_to(request.organization.id).prefetch_related("choices", "items")
        p = request.query_params
        if p.get("scope"):
            qs = qs.filter(scope=p["scope"])
        if p.get("type"):
            qs = qs.filter(type=p["type"])
        if p.get("source") == "system":
            qs = qs.filter(system=True)
        elif p.get("source") == "mine":
            qs = qs.filter(system=False)
        q = (p.get("q") or "").strip()
        if q:
            qs = qs.filter(Q(text__icontains=q) | Q(description__icontains=q))
        total = qs.count()
        page = max(1, int(p.get("page") or 1))
        size = min(100, max(1, int(p.get("page_size") or 25)))
        rows = qs.order_by("-system", "created_at", "id")[(page - 1) * size : page * size]
        return Response({"results": [services.question_dict(x) for x in rows], "total": total, "page": page, "page_size": size})

    def post(self, request):
        if not request.membership.is_manager:
            raise Forbidden("Only organization owners and admins can add questions.")
        text = (request.data.get("text") or "").strip()
        qtype = request.data.get("type")
        scope = request.data.get("scope", Scope.DOCUMENT_REVIEW)
        if not text:
            raise serializers.ValidationError({"text": "Write the question."})
        if qtype not in QuestionType.values or qtype == QuestionType.COLLECTION:
            raise serializers.ValidationError({"type": "Choose an answer type."})
        if scope not in Scope.values:
            raise serializers.ValidationError({"scope": "Choose where it's asked."})
        choices = request.data.get("choices") or []
        if qtype in (QuestionType.SINGLE_CHOICE, QuestionType.MULTI_CHOICES):
            names = [str(c).strip() for c in choices if str(c).strip()]
            if len(names) < 2:
                raise serializers.ValidationError({"choices": "Add at least two options."})
        else:
            names = []
        from .models import Choice

        with transaction.atomic():
            q = Question.objects.create(
                type=qtype, scope=scope, text=text, description=(request.data.get("description") or "").strip(),
                organization=request.organization, creator=request.user,
            )
            for i, n in enumerate(dict.fromkeys(names)):
                Choice.objects.create(question=q, name=n, order=i)
        return Response(services.question_dict(q), status=201)


class QuestionView(APIView):
    permission_classes = [HasOrganization]

    def patch(self, request, pk):
        from .library_edit import QuestionEditView

        view = QuestionEditView()
        view.request = request
        return view.patch(request, pk)

    def delete(self, request, pk):
        q = get_object_or_404(Question, pk=pk, organization=request.organization, deleted_at__isnull=True)
        if not request.membership.is_manager:
            raise Forbidden("Only organization owners and admins can delete questions.")
        q.deleted_at = timezone.now()
        q.save(update_fields=["deleted_at"])
        return Response(status=204)


class TemplatesView(APIView):
    permission_classes = [HasOrganization]

    def get(self, request):
        qs = Template.visible_to(request.organization.id).prefetch_related("document_types", "chapters")
        kind = request.query_params.get("kind")
        if kind:
            qs = qs.filter(kind=kind)
        return Response([
            {
                "id": t.id, "name": t.name, "slug": t.slug, "kind": t.kind, "kind_label": t.get_kind_display(), "system": t.system,
                "document_types": [d.display_name for d in t.document_types.all()],
                "chapters": [c.name for c in t.chapters.all()], "pages": len(t.pages or []), "created_at": t.created_at,
            }
            for t in qs.order_by("kind", "name")
        ])

    def post(self, request):
        from apps.reports.views import create_template

        return create_template(request)


class KeyIssuesView(KeyIssueCreateMixin, LibraryView):
    permission_classes = [HasOrganization]

    def post(self, request):
        return self.create_key_issue(request)

    def get(self, request):
        qs = KeyIssue.visible_to(request.organization.id).prefetch_related("document_types")
        q = (request.query_params.get("q") or "").strip()
        if q:
            qs = qs.filter(Q(title__icontains=q) | Q(content__icontains=q))
        qids = {c["question_id"] for k in qs for c in k.conditions if c.get("question_id")}
        texts = dict(Question.objects.filter(id__in=qids).values_list("id", "text"))
        return Response([
            {
                "id": k.id, "title": k.title, "content": k.content, "recommendation_title": k.recommendation_title,
                "recommendation": k.recommendation, "risk_rating": k.risk_rating, "system": k.system,
                "document_types": [d.display_name for d in k.document_types.all()],
                "document_type_ids": [d.id for d in k.document_types.all()],
                "conditions": [{"question_id": c.get("question_id"), "question": texts.get(c.get("question_id"), "Unknown question"), "answer": c.get("answer")} for c in k.conditions if c.get("question_id")],
            }
            for k in qs.order_by("title")
        ])


