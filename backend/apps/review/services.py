"""Review and risk register logic."""

import datetime
import re
from decimal import Decimal, InvalidOperation

from django.db import transaction

from django.utils import timezone

from apps.core.exceptions import DueError, Forbidden
from apps.core.text import clean_text
from apps.dataroom.models import Item
from apps.dataroom.room import Room

from . import rules
from .form import FormBuilder, template_refs
from .library import FALLBACK_REVIEW
from .models import (
    Choice,
    FormValue,
    KeyIssue,
    ProjectTemplate,
    Question,
    QuestionType,
    RejectedSuggestion,
    Risk,
    RiskCounter,
    Scope,
    Template,
    TemplateKind,
)

MAX_TEXT = 20000

# -- templates ------------------------------------------------------------------


def project_templates(project):
    """The review templates a project uses: the ones linked to it, or, until
    someone chooses, every review template the organization can see."""
    linked = Template.objects.filter(
        id__in=ProjectTemplate.objects.filter(project=project).values("template_id"), deleted_at__isnull=True, kind=TemplateKind.REVIEW
    )
    if linked.exists():
        return linked
    return Template.visible_to(project.organization_id).filter(kind=TemplateKind.REVIEW)


def templates_for_item(project, item: Item) -> list[Template]:
    qs = project_templates(project).prefetch_related("document_types")
    if item.document_type_id:
        match = [t for t in qs if any(d.id == item.document_type_id for d in t.document_types.all())]
        if match:
            return sorted(match, key=lambda t: (-t.priority, t.name))
    fallback = Template.visible_to(project.organization_id).filter(name=FALLBACK_REVIEW).first()
    return [fallback] if fallback else []


def key_issues_for(org_id, item: Item):
    if not item.document_type_id:
        return KeyIssue.objects.none()
    return KeyIssue.visible_to(org_id).filter(document_types=item.document_type_id).distinct()


# -- questions ------------------------------------------------------------------


def question_dict(q: Question, choices=None, items=None):
    return {
        "id": q.id,
        "type": q.type,
        "scope": q.scope,
        "text": q.text,
        "description": q.description,
        "system": q.system,
        "choices": [
            {"id": c.id, "name": c.name, "description": c.description, "other": c.other}
            for c in (choices if choices is not None else q.choices.all())
        ],
        "items": [ci.question_id for ci in (items if items is not None else q.items.all())],
    }


def questions_by_id(ids) -> dict:
    qs = Question.objects.filter(id__in=list(ids)).prefetch_related("choices", "items")
    return {q.id: q for q in qs}


# -- checklist ------------------------------------------------------------------


def checklist(project, item: Item):
    templates = templates_for_item(project, item)
    kis = list(key_issues_for(project.organization_id, item))
    ids = template_refs(templates)
    for k in kis:
        ids.update(c["question_id"] for c in k.conditions if c.get("question_id"))
        ids.update(c["answer"] for c in k.conditions if c.get("answer_is_ref"))
    qs = questions_by_id(ids)
    # Collections pull in their item questions.
    extra = {ci.question_id for q in qs.values() for ci in q.items.all()} - set(qs)
    qs.update(questions_by_id(extra))
    fb = FormBuilder(qs)
    sections = []
    for t in templates:
        inputs = fb.section(t)
        if inputs:
            sections.append({"id": t.id, "title": t.name, "kind": "template", "inputs": inputs})
    ki_inputs = []
    for k in kis:
        for c in k.conditions:
            i = fb._question(c.get("question_id"))
            if i:
                ki_inputs.append(i)
    if ki_inputs:
        sections.append({"id": "key-issue-checks", "title": "Key issue checks", "kind": "key_issues", "inputs": ki_inputs})
    used = set(fb.refs) | {qid for qq in qs.values() if qq.id in fb.refs for qid in [ci.question_id for ci in qq.items.all()]}
    return sections, {qid: question_dict(qs[qid]) for qid in used if qid in qs}


def values_of(project, item: Item | None) -> dict:
    """{"row:question": value} for one document (or the project)."""
    out = {}
    for fv in FormValue.objects.filter(project=project, item=item):
        out[f"{fv.row}:{fv.question_id}"] = fv.value
    return out


def plain_values(project, item: Item | None) -> dict:
    """question id -> value, top-level answers only (rules look at these)."""
    return {fv.question_id: fv.value for fv in FormValue.objects.filter(project=project, item=item, row="")}


# -- answers --------------------------------------------------------------------

_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_ROW = re.compile(r"^[A-Za-z0-9_-]{1,40}$")


def _bad(msg):
    return DueError(msg, code="invalid_answer", status_code=422)


def normalize(q: Question, value, project, room: Room | None):
    if value is None or value == "" or value == []:
        return None
    t = q.type
    if t == QuestionType.BOOL:
        if not isinstance(value, bool):
            raise _bad("Answer yes or no.")
        return value
    if t == QuestionType.ENTITY:
        from .models import Entity

        if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
            raise _bad("Choose entities of this project.")
        ids = list(dict.fromkeys(value))
        if len(ids) > 100 or Entity.objects.filter(project=project, id__in=ids, deleted_at__isnull=True).count() != len(ids):
            raise _bad("Choose entities of this project.")
        return ids or None
    if t in (QuestionType.SHORT_TEXT, QuestionType.LONG_TEXT, QuestionType.ADDRESS):
        if not isinstance(value, str):
            raise _bad("Answer with text.")
        value = value.strip()
        if len(value) > MAX_TEXT:
            raise _bad("That answer is too long.")
        return value or None
    if t == QuestionType.NUMBER:
        try:
            d = Decimal(str(value))
        except (InvalidOperation, ValueError):
            raise _bad("Enter a number.") from None
        if not d.is_finite():
            raise _bad("Enter a number.")
        return str(d)
    if t == QuestionType.CURRENCY:
        if not isinstance(value, dict):
            raise _bad("Enter an amount.")
        try:
            amount = Decimal(str(value.get("amount", "")).replace(",", ""))
        except (InvalidOperation, ValueError):
            raise _bad("Enter an amount.") from None
        cur = str(value.get("currency") or "").upper()
        if not re.fullmatch(r"[A-Z]{3}", cur):
            raise _bad("Choose a currency.")
        return {"amount": str(amount), "currency": cur}
    if t == QuestionType.DATE:
        if not isinstance(value, str) or not _DATE.match(value):
            raise _bad("Enter a date.")
        try:
            datetime.date.fromisoformat(value)
        except ValueError:
            raise _bad("That date doesn't exist.") from None
        return value
    if t in (QuestionType.SINGLE_CHOICE, QuestionType.MULTI_CHOICES):
        choices = list(Choice.objects.filter(question=q))
        names = {c.name for c in choices}
        allows_other = any(c.other for c in choices)
        picked = value if isinstance(value, list) else [value]
        if t == QuestionType.SINGLE_CHOICE and len(picked) != 1:
            raise _bad("Pick one option.")
        for p in picked:
            if not isinstance(p, str) or (p not in names and not allows_other):
                raise _bad("Pick one of the options.")
        return picked if t == QuestionType.MULTI_CHOICES else picked[0]
    if t in (QuestionType.DOCUMENT, QuestionType.FILE):
        ids = value if isinstance(value, list) else [value]
        if room is None or any(not isinstance(i, str) or i not in room.full for i in ids):
            raise _bad("Pick documents from this project's data room.")
        return ids
    if t == QuestionType.COLLECTION:
        if not isinstance(value, list) or not all(isinstance(r, str) and _ROW.match(r) for r in value) or len(value) > 200:
            raise _bad("Invalid rows.")
        return list(dict.fromkeys(value))
    raise _bad("This question can't be answered here.")


def set_answer(*, project, item: Item | None, room: Room | None, user, question_id: str, row: str, value):
    q = Question.visible_to(project.organization_id).filter(id=question_id).first()
    if not q:
        raise DueError("That question doesn't exist.", code="invalid_question", status_code=422)
    if row and not _ROW.match(row):
        raise _bad("Invalid row.")
    if item is None and q.scope == Scope.DOCUMENT_REVIEW:
        raise _bad("This question belongs to a document review.")
    clean = normalize(q, value, project, room)
    with transaction.atomic():
        fv = FormValue.objects.select_for_update().filter(project=project, item=item, row=row, question=q).first()
        if clean is None:
            if fv:
                fv.delete()
        elif fv:
            fv.value = clean
            fv.user = user
            fv.save(update_fields=["value", "user", "updated_at"])
        else:
            FormValue.objects.create(project=project, item=item, row=row, question=q, value=clean, user=user)
        if q.type == QuestionType.COLLECTION and fv:
            # Rows removed from a collection take their answers with them.
            kept = set(clean or [])
            FormValue.objects.filter(project=project, item=item).exclude(row="").exclude(row__in=kept).filter(
                question_id__in=q.items.values("question_id")
            ).delete()
        if item is not None and item.review_status == "TO_REVIEW":
            Item.objects.filter(pk=item.pk).update(review_status="IN_PROGRESS")
    return clean


# -- suggestions ------------------------------------------------------------------


def suggestions(project) -> list[dict]:
    """Key issues whose conditions hold, not yet in the register, not dismissed."""
    org = project.organization_id
    files = list(
        Item.objects.filter(project=project, kind=Item.FILE, deleted_at__isnull=True, document_type__isnull=False)
        .exclude(review_status="TO_REVIEW")
        .select_related("document_type")
    )
    if not files:
        return []
    kis = list(KeyIssue.visible_to(org).prefetch_related("document_types"))
    qids = {c["question_id"] for k in kis for c in k.conditions if c.get("question_id")}
    qtypes = dict(Question.objects.filter(id__in=qids).values_list("id", "type"))
    values: dict = {}
    for fv in FormValue.objects.filter(project=project, item__in=files, row="", question_id__in=qids):
        values.setdefault(fv.item_id, {})[fv.question_id] = fv.value
    taken = set(
        Risk.objects.filter(project=project, deleted_at__isnull=True, key_issue__isnull=False)
        .values_list("key_issue_id", "documents__id")
    )
    rejected = set(RejectedSuggestion.objects.filter(project=project).values_list("key_issue_id", "item_id"))
    out = []
    for f in files:
        vals = values.get(f.id, {})
        for k in kis:
            if not any(d.id == f.document_type_id for d in k.document_types.all()):
                continue
            if (k.id, f.id) in taken or (k.id, f.id) in rejected:
                continue
            if rules.all_hold(k.conditions, vals, qtypes):
                out.append(
                    {
                        "key_issue": {
                            "id": k.id,
                            "title": k.title,
                            "content": k.content,
                            "recommendation_title": k.recommendation_title,
                            "recommendation": k.recommendation,
                            "risk_rating": k.risk_rating,
                        },
                        "item": {"id": f.id, "name": f.name, "document_type": f.document_type.display_name},
                    }
                )
    out.sort(key=lambda s: (s["key_issue"]["title"].lower(), s["item"]["name"].lower()))
    return out


# -- risks ------------------------------------------------------------------


def next_reference(project) -> int:
    counter, _ = RiskCounter.objects.select_for_update().get_or_create(project=project)
    if counter.last == 0:
        counter.last = max(Risk.objects.filter(project=project).values_list("reference", flat=True), default=0)
    counter.last += 1
    counter.save(update_fields=["last"])
    return counter.last


def accept_suggestion(project, user, key_issue_id: str, item_id: str) -> Risk:
    with transaction.atomic():
        ki = KeyIssue.visible_to(project.organization_id).filter(id=key_issue_id).first()
        item = Item.objects.filter(project=project, id=item_id, deleted_at__isnull=True).first()
        if not ki or not item:
            raise DueError("That suggestion no longer applies.", code="suggestion_gone", status_code=409)
        if Risk.objects.filter(project=project, key_issue=ki, documents=item, deleted_at__isnull=True).exists():
            raise DueError("This risk is already in the register.", code="already_registered", status_code=409)
        risk = Risk.objects.create(
            project=project,
            reference=next_reference(project),
            key_issue=ki,
            scope="DOCUMENT",
            event=ki.title.strip("[]"),
            description=ki.content,
            risk_level=ki.risk_rating,
            recommendation_title=ki.recommendation_title,
            recommendation=ki.recommendation,
            actions=ki.recommendation,
            created_by=user,
        )
        risk.documents.add(item)
        return risk


def reject_suggestion(project, user, key_issue_id: str, item_id: str):
    ki = KeyIssue.visible_to(project.organization_id).filter(id=key_issue_id).first()
    item = Item.objects.filter(project=project, id=item_id).first()
    if not ki or not item:
        raise DueError("That suggestion no longer applies.", code="suggestion_gone", status_code=409)
    RejectedSuggestion.objects.get_or_create(project=project, key_issue=ki, item=item, defaults={"rejected_by": user})


def risk_text(value, field):
    if value is None:
        return ""
    if not isinstance(value, str):
        raise DueError(f"{field} must be text.", code="validation_error", status_code=422)
    return clean_text(value) if field in ("event",) else value.strip()


def can_use_register(access, membership) -> bool:
    from apps.dataroom.room import EXTERNAL_ROLES

    return access.is_manager or membership.role not in EXTERNAL_ROLES


def require_register(access, membership):
    if not can_use_register(access, membership):
        raise Forbidden("The risk register is for your own team.")


