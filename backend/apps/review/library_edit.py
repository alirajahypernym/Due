"""Editing the organization's library: questions and key issues (templates are
copied through POST /library/templates {"from"}). Owners and admins only; Due's own (system) entries can be duplicated
into the organization's library but not changed."""

from __future__ import annotations

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.exceptions import Forbidden
from apps.dataroom.models import DocumentType
from apps.orgs.permissions import HasOrganization

from . import services
from .models import Choice, CollectionItem, KeyIssue, Question, QuestionType, RiskRating, Scope

CHOICE_TYPES = (QuestionType.SINGLE_CHOICE, QuestionType.MULTI_CHOICES)


class LibraryView(APIView):
    permission_classes = [HasOrganization]

    def manager(self, request, what="the library"):
        if not request.membership.is_manager:
            raise Forbidden(f"Only organization owners and admins can change {what}.")

    def own(self, request, model, pk):
        """A live entry this organization owns (system entries are read-only)."""
        obj = get_object_or_404(model, pk=pk, deleted_at__isnull=True, organization=request.organization)
        return obj

    def visible(self, request, model, pk):
        return get_object_or_404(model.visible_to(request.organization.id), pk=pk)


# -- questions -----------------------------------------------------------------------


def _names(raw) -> list[str]:
    return list(dict.fromkeys(str(c).strip() for c in (raw or []) if str(c).strip()))


class QuestionEditView(LibraryView):
    def patch(self, request, pk):
        self.manager(request, "questions")
        q = self.own(request, Question, pk)
        data = request.data
        if "text" in data:
            text = (data.get("text") or "").strip()
            if not text:
                raise serializers.ValidationError({"text": "Write the question."})
            q.text = text
        if "description" in data:
            q.description = (data.get("description") or "").strip()
        if "scope" in data:
            if data["scope"] not in Scope.values:
                raise serializers.ValidationError({"scope": "Choose where it's asked."})
            q.scope = data["scope"]
        if "type" in data and data["type"] != q.type:
            raise serializers.ValidationError({"type": "The answer type can't change once a question exists; duplicate it instead."})
        with transaction.atomic():
            q.save()
            if q.type in CHOICE_TYPES and "choices" in data:
                names = _names(data.get("choices"))
                if len(names) < 2:
                    raise serializers.ValidationError({"choices": "Add at least two options."})
                # Options keep their id when their name stays, so answers given already still match.
                have = {c.name: c for c in q.choices.all()}
                for c in have.values():
                    if c.name not in names:
                        c.delete()
                for i, n in enumerate(names):
                    if n in have:
                        Choice.objects.filter(pk=have[n].pk).update(order=i)
                    else:
                        Choice.objects.create(question=q, name=n, order=i)
        q.refresh_from_db()
        return Response(services.question_dict(q))


class QuestionDuplicateView(LibraryView):
    def post(self, request, pk):
        self.manager(request, "questions")
        src = self.visible(request, Question, pk)
        with transaction.atomic():
            q = Question.objects.create(
                type=src.type, scope=src.scope, text=src.text if not src.organization_id else f"{src.text} (copy)",
                description=src.description, organization=request.organization, creator=request.user,
            )
            Choice.objects.bulk_create([Choice(question=q, name=c.name, description=c.description, order=c.order, other=c.other) for c in src.choices.all()])
            CollectionItem.objects.bulk_create([CollectionItem(collection=q, question_id=i.question_id, order=i.order) for i in src.items.all()])
        return Response(services.question_dict(q), status=201)


# -- key issues ----------------------------------------------------------------------


def key_issue_dict(k: KeyIssue):
    return {
        "id": k.id, "title": k.title, "content": k.content, "recommendation_title": k.recommendation_title,
        "recommendation": k.recommendation, "risk_rating": k.risk_rating, "system": k.system,
        "document_type_ids": [d.id for d in k.document_types.all()],
        "document_types": [d.display_name for d in k.document_types.all()],
        "conditions": [{"question_id": c.get("question_id"), "answer": c.get("answer")} for c in k.conditions if c.get("question_id")],
    }


def _clean_key_issue(request, data, partial=False) -> dict:
    out = {}
    for f in ("title", "content", "recommendation_title", "recommendation"):
        if f in data or not partial:
            out[f] = (data.get(f) or "").strip()
    if "title" in out and not out["title"]:
        raise serializers.ValidationError({"title": "Name the key issue."})
    if "title" in out and len(out["title"]) > 512:
        raise serializers.ValidationError({"title": "512 characters at most."})
    if "risk_rating" in data or not partial:
        rating = data.get("risk_rating") or RiskRating.LOW
        if rating not in RiskRating.values:
            raise serializers.ValidationError({"risk_rating": "Low, Medium or High."})
        out["risk_rating"] = rating
    if "document_type_ids" in data or not partial:
        ids = list(dict.fromkeys(data.get("document_type_ids") or []))
        types = list(DocumentType.objects.filter(id__in=ids, deleted_at__isnull=True))
        if len(types) != len(ids):
            raise serializers.ValidationError({"document_type_ids": "Choose document types from the list."})
        out["document_types"] = types
    if "conditions" in data or not partial:
        conds = []
        raw = data.get("conditions") or []
        qids = {c.get("question_id") for c in raw if isinstance(c, dict)}
        known = set(Question.visible_to(request.organization.id).filter(id__in=qids).values_list("id", flat=True))
        for c in raw:
            if not isinstance(c, dict) or c.get("question_id") not in known:
                raise serializers.ValidationError({"conditions": "Each condition needs a question from the library."})
            answer = str(c.get("answer") if c.get("answer") is not None else "").strip()
            if not answer:
                raise serializers.ValidationError({"conditions": "Each condition needs the answer that triggers it."})
            conds.append({"question_id": c["question_id"], "answer": answer})
        out["conditions"] = conds
    return out


class KeyIssueCreateMixin:
    def create_key_issue(self, request):
        self.manager(request, "key issues")
        from apps.billing.limits import require_plan

        require_plan(request.organization, "Adding key issues to the library")
        d = _clean_key_issue(request, request.data)
        types = d.pop("document_types")
        with transaction.atomic():
            k = KeyIssue.objects.create(**d, organization=request.organization, creator=request.user)
            k.document_types.set(types)
        return Response(key_issue_dict(k), status=201)


class KeyIssueView(LibraryView):
    def get(self, request, pk):
        return Response(key_issue_dict(self.visible(request, KeyIssue, pk)))

    def patch(self, request, pk):
        self.manager(request, "key issues")
        k = self.own(request, KeyIssue, pk)
        d = _clean_key_issue(request, request.data, partial=True)
        types = d.pop("document_types", None)
        with transaction.atomic():
            for f, v in d.items():
                setattr(k, f, v)
            k.save()
            if types is not None:
                k.document_types.set(types)
        return Response(key_issue_dict(k))

    def delete(self, request, pk):
        self.manager(request, "key issues")
        k = self.own(request, KeyIssue, pk)
        k.deleted_at = timezone.now()
        k.save(update_fields=["deleted_at"])
        return Response(status=204)


class KeyIssueDuplicateView(LibraryView):
    def post(self, request, pk):
        self.manager(request, "key issues")
        src = self.visible(request, KeyIssue, pk)
        with transaction.atomic():
            k = KeyIssue.objects.create(
                title=src.title if not src.organization_id else f"{src.title} (copy)"[:512], content=src.content,
                recommendation_title=src.recommendation_title, recommendation=src.recommendation, risk_rating=src.risk_rating,
                conditions=src.conditions, organization=request.organization, creator=request.user,
            )
            k.document_types.set(src.document_types.all())
        return Response(key_issue_dict(k), status=201)
