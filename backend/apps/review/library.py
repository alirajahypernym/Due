"""Loads Due's system library (questions, templates, key-issue rules, report
chapters) from the export of the live app, `fixtures/system-library.json`.

Idempotent: existing rows are left as they are, so re-running never undoes an
edit. Templates are linked to document types by name, because production
keeps its system templates unlinked (projects use copies); the few review
summaries whose names differ are mapped explicitly below."""

import json
import re
from pathlib import Path

FIXTURE = Path(__file__).resolve().parent / "fixtures" / "system-library.json"

# Review summaries whose names don't match a document type's name.
ALIASES = {
    "Product Sale Agreement (Gas Sales / Offtake) - Review Summary": "Sales Agreement (Gas sales)",
    "Construction Contract (short-form) - Review Summary": "Construction Contract",
    "Shareholders' Agreement / Shareholders' Deed - Review Summary": "Shareholders Agreement",
    "Constitution or Articles of Association - Review Summary": "Constitution",
}
FALLBACK_REVIEW = "Other - Review Summary"


def template_kind(name: str) -> str:
    n = name.lower()
    if "review summary" in n or "contract review" in n:
        return "REVIEW"
    if "questionnaire" in n or "(saq)" in n or "risk template" in n or "supplier details" in n:
        return "QUESTIONNAIRE"
    if "rfi list" in n or "checklist" in n:
        return "RFI_LIST"
    if "template" in n or "document generation" in n or "agreement" in n:
        return "DOCUMENT"
    return "REPORT"


def _doc_type_for(name: str, types_by_name: dict):
    if name in ALIASES:
        return types_by_name.get(ALIASES[name].lower())
    base = re.sub(r"\s*-\s*review summary.*$", "", name, flags=re.I).strip().lower()
    if base in types_by_name:
        return types_by_name[base]
    stripped = re.sub(r"\s*\((material|not material)\)", "", base).strip()
    if "not material" not in base and stripped in types_by_name:
        return types_by_name[stripped]
    return None


def load(apps=None):
    from django.apps import apps as global_apps

    a = apps or global_apps
    Question = a.get_model("review", "Question")
    Choice = a.get_model("review", "Choice")
    CollectionItem = a.get_model("review", "CollectionItem")
    Template = a.get_model("review", "Template")
    ReportChapter = a.get_model("review", "ReportChapter")
    KeyIssue = a.get_model("review", "KeyIssue")
    DocumentType = a.get_model("dataroom", "DocumentType")

    data = json.loads(FIXTURE.read_text())
    from django.utils.dateparse import parse_datetime

    chapters = data["reportChapters"]["chapters"] if isinstance(data["reportChapters"], dict) else data["reportChapters"]
    for i, c in enumerate(chapters):
        ReportChapter.objects.get_or_create(id=c["id"], defaults={"name": c["name"], "order": i})

    existing = set(Question.objects.values_list("id", flat=True))
    new_q, new_c = [], []
    for q in data["questions"]:
        if q["id"] in existing:
            continue
        new_q.append(
            Question(
                id=q["id"],
                type=q["type"],
                scope=q["scope"],
                text=q["question"],
                description=q.get("description") or "",
                system=True,
                created_at=parse_datetime(q["createdAt"]),
            )
        )
        for ch in q.get("choices") or []:
            new_c.append(
                Choice(
                    id=ch["id"],
                    question_id=q["id"],
                    name=ch["name"],
                    description=ch.get("description") or "",
                    order=ch.get("order") or 0,
                    other=bool(ch.get("other")),
                )
            )
    Question.objects.bulk_create(new_q, batch_size=500)
    Choice.objects.bulk_create(new_c, batch_size=1000, ignore_conflicts=True)
    known = set(Question.objects.values_list("id", flat=True))
    items = []
    for q in data["questions"]:
        for order, ci in enumerate(q.get("collectionItems") or []):
            if ci["questionId"] in known:
                items.append(CollectionItem(collection_id=q["id"], question_id=ci["questionId"], order=order))
    CollectionItem.objects.bulk_create(items, ignore_conflicts=True)

    types_by_name = {t.display_name.lower(): t for t in DocumentType.objects.all()}
    for t in data["templates"]:
        tpl, created = Template.objects.get_or_create(
            id=t["id"],
            defaults={
                "name": t["name"],
                "slug": t["slug"],
                "kind": template_kind(t["name"]),
                "pages": t.get("pages") or [],
                "theme": t.get("theme"),
                "version": t.get("version") or 2,
                "priority": t.get("priority") or 0,
                "system": True,
                "created_at": parse_datetime(t["createdAt"]),
            },
        )
        if not created:
            continue
        dt = _doc_type_for(t["name"], types_by_name) if tpl.kind == "REVIEW" else None
        if dt:
            tpl.document_types.add(dt)
        for ch in t.get("reportChapters") or []:
            cid = ch.get("id") if isinstance(ch, dict) else ch
            if ReportChapter.objects.filter(id=cid).exists():
                tpl.chapters.add(cid)

    for k in data["keyIssues"]:
        if KeyIssue.objects.filter(id=k["id"]).exists():
            continue
        conditions = []
        for c in k.get("suggestionConditions") or []:
            ref = c.get("formValueRef")
            answer = c.get("answer")
            is_ref = c.get("isCustomValueAnswer") is False and answer in known
            conditions.append({"question_id": ref, "answer": answer, "answer_is_ref": is_ref})
        ki = KeyIssue.objects.create(
            id=k["id"],
            title=k["title"],
            content=k.get("content") or "",
            recommendation_title=k.get("recommendationTitle") or "",
            recommendation=k.get("recommendation") or "",
            risk_rating=k.get("riskRating") or "LOW",
            conditions=conditions,
            system=True,
            created_at=parse_datetime(k["createdAt"]),
        )
        ids = [d["id"] for d in k.get("documentTypes") or []]
        ki.document_types.set(DocumentType.objects.filter(id__in=ids))
