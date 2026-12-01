"""Assembling a project's report: which sections exist, rendering one, the
project-level questions the report needs, and comments."""

from collections import defaultdict

from django.db.models import Count

from apps.dataroom.models import DocumentType, Item
from apps.dataroom.room import Room
from apps.review.form import FormBuilder, template_refs
from apps.review.library import FALLBACK_REVIEW
from apps.review.models import FormValue, ProjectTemplate, ReportChapter, Scope, Template, TemplateKind
from apps.review.services import project_templates, question_dict, questions_by_id, values_of

from .models import ReportComment
from .render import Renderer

# Where a review summary sits when its template names no chapter: by the
# document type it reviews. A template's own chapters always win.
DEFAULT_CHAPTER = {
    "Corporate": {"CONSTITUTION", "COMPANY_EXTRACT", "BOARD_MINUTES", "SHAREHOLDERS_AGREEMENT", "COMPANY_POLICY", "FORMATION_AGREEMENT",
                  "SUBSCRIPTION_AGREEMENT", "UNISSUED_SHARES_AGREEMENT", "SIMPLE_AGREEMENT_FOR_FUTURE_EQUITY_SAFE", "MERGER_AGREEMENT",
                  "PAST_ACQUISITION_AGREEMENT", "TERM_SHEET", "JOINT_VENTURE_AGREEMENT_INCORPORATED", "JOINT_VENTURE_AGREEMENT_UNINCORPORATED"},
    "Commercial Contracts - Customers": {"CUSTOMER_CONTRACT", "CUSTOMER_CONTRACT_NOT_MATERIAL", "STANDARD_FORM_CUSTOMER_CONTRACT",
                                         "SALES_AGREEMENT_GAS_SALES", "FRANCHISE_AGREEMENT", "JOINT_MARKETING_AGREEMENT"},
    "Commercial Contracts - Suppliers": {"VENDOR_SUPPLIER_CONTRACT", "VENDOR_SUPPLIER_CONTRACT_NOT_MATERIAL", "STANDARD_FORM_SUPPLIER_CONTRACT",
                                         "CONSTRUCTION_CONTRACT", "PURCHASE_AGREEMENT", "BAILMENT_AGREEMENT",
                                         "INDEPENDENT_CONTRACTOR_OR_CONSULTANT_AGREEMENT"},
    "Employment": {"EMPLOYMENT_AGREEMENT", "STANDARD_FORM_EMPLOYMENT_CONTRACT", "ENTERPRISE_AGREEMENT", "MODERN_AWARD",
                   "SEPARATION_AGREEMENT", "EMPLOYEE_SHARE_OPTION_PLAN_ESOP"},
    "Finance": {"LOAN_AGREEMENT", "BOND_AGREEMENT", "LETTER_OF_CREDIT", "MORTGAGE_AGREEMENT", "SECURITY_INTEREST", "ESCROW_AGREEMENT",
                "FINANCIAL_STATEMENT", "INCOME_TAX_RETURN", "TAX_RECONCILIATION", "TRIAL_BALANCE", "DEED_OF_TRUST"},
    "Real Estate": {"PROPERTY_LEASE", "ACCESS_DEED"},
    "Assets": {"TENEMENT_PERMIT", "ROYALTY_DEED", "PRODUCTION_SHARING_CONTRACT", "LICENSE_AGREEMENT"},
    "Third party rights": {"ASSIGNMENT_DEED"},
}
_TYPE_CHAPTER = {t: ch for ch, types in DEFAULT_CHAPTER.items() for t in types}
PROJECT_KINDS = (TemplateKind.REPORT, TemplateKind.DOCUMENT, TemplateKind.QUESTIONNAIRE, TemplateKind.RFI_LIST)


def report_files(room: Room) -> list[Item]:
    files = [i for i in room.items.values() if i.kind == Item.FILE and i.id in room.full and not i.is_placeholder]
    files.sort(key=lambda i: [int(x) for x in room.index_of(i.id).split(".")])
    return files


def project_report_templates(project):
    """Templates rendered once for the whole project: the non-review
    templates a manager added to the project's report."""
    ids = ProjectTemplate.objects.filter(project=project).values("template_id")
    return Template.objects.filter(id__in=ids, deleted_at__isnull=True, kind__in=PROJECT_KINDS).prefetch_related("chapters").order_by("-priority", "name")


def _matcher(project):
    review = list(project_templates(project).prefetch_related("document_types", "chapters"))
    fallback = next((t for t in review if t.name == FALLBACK_REVIEW), None) or (
        Template.visible_to(project.organization_id).filter(name=FALLBACK_REVIEW).prefetch_related("chapters").first()
    )

    def match(item: Item) -> list[Template]:
        if item.document_type_id:
            m = [t for t in review if any(d.id == item.document_type_id for d in t.document_types.all())]
            if m:
                return sorted(m, key=lambda t: (-t.priority, t.name))
        return [fallback] if fallback else []

    return match


def tree(room: Room) -> dict:
    """The report's outline: chapters, each with templates, each with the
    documents it reviews. Project-wide templates come first."""
    project = room.project
    match = _matcher(project)
    chapters = {c.id: c for c in ReportChapter.objects.all()}
    by_name = {c.name: c for c in chapters.values()}
    sections: dict[str, dict[str, dict]] = defaultdict(dict)  # chapter id -> template id -> node
    types = dict(DocumentType.objects.values_list("id", "name"))
    for f in report_files(room):
        for t in match(f):
            own = list(t.chapters.all())
            if own:
                targets = own
            else:
                name = _TYPE_CHAPTER.get(types.get(f.document_type_id, ""), "Other")
                targets = [by_name.get(name) or by_name.get("Other")]
            for ch in targets:
                if ch is None:
                    continue
                node = sections[ch.id].setdefault(t.id, {"id": t.id, "name": t.name, "kind": t.kind, "documents": []})
                if not any(d["id"] == f.id for d in node["documents"]):
                    node["documents"].append({"id": f.id, "name": f.name, "index": room.index_of(f.id), "review_status": f.review_status})

    counts = defaultdict(int)
    for row in ReportComment.objects.filter(project=project, resolved_at__isnull=True).values("template_id", "item_id").annotate(n=Count("id")):
        counts[(row["template_id"], row["item_id"])] = row["n"]
    for chapter in sections.values():
        for node in chapter.values():
            for d in node["documents"]:
                d["comments"] = counts[(node["id"], d["id"])]
    project_wide = [
        {"id": t.id, "name": t.name, "kind": t.kind, "comments": counts[(t.id, None)]} for t in project_report_templates(project)
    ]
    out = []
    for ch in sorted(chapters.values(), key=lambda c: c.order):
        if ch.id in sections:
            templates = sorted(sections[ch.id].values(), key=lambda n: n["name"])
            out.append({"id": ch.id, "name": ch.name, "templates": templates})
    documents = sum(len(n["documents"]) for c in out for n in c["templates"])
    return {"project": project_wide, "chapters": out, "documents": documents}


def _questions_for(templates) -> dict:
    ids = template_refs(templates)
    qs = questions_by_id(ids)
    extra = {ci.question_id for q in qs.values() for ci in q.items.all()} - set(qs)
    qs.update(questions_by_id(extra))
    return qs


def renderer(room: Room, templates, item: Item | None, entity_fields: list[str] | None = None) -> Renderer:
    from apps.review.models import Entity

    project = room.project
    qs = _questions_for(templates)
    doc_types = set()
    for t in templates:
        stack = [e for p in t.pages or [] for e in p.get("elements") or []]
        while stack:
            e = stack.pop()
            ds = e.get("dataSource") or {}
            if ds.get("type") == "DOCUMENT":
                doc_types.add(ds.get("value"))
            stack.extend(e.get("children") or [])
    other = defaultdict(dict)
    if doc_types:
        ids = [i.id for i in room.items.values() if i.id in room.full and i.document_type_id in doc_types]
        for fv in FormValue.objects.filter(project=project, item_id__in=ids):
            other[fv.item_id][f"{fv.row}:{fv.question_id}"] = fv.value
    return Renderer(
        project, item, qs,
        doc_values=values_of(project, item) if item else {},
        project_values=values_of(project, None),
        items=room.items, visible=room.full, other_docs=other,
        entities={e.id: e for e in Entity.objects.filter(project=project)}, entity_fields=entity_fields,
    )


def render(room: Room, template: Template, item: Item | None, entity_fields: list[str] | None = None):
    return renderer(room, [template], item, entity_fields).render(template)


def comments_payload(qs):
    return [
        {
            "id": c.id, "body": c.body, "created_at": c.created_at,
            "user": {"id": c.user_id, "name": c.user.name, "email": c.user.email},
            "resolved_at": c.resolved_at, "resolved_by": c.resolved_by.name if c.resolved_by_id else None,
        }
        for c in qs.select_related("user", "resolved_by")
    ]


# -- project details ----------------------------------------------------------


def detail_templates(room: Room) -> list[Template]:
    """Every template the report renders, so every project-level question
    the report quotes can be answered in one place."""
    match = _matcher(room.project)
    seen: dict[str, Template] = {}
    for t in project_report_templates(room.project):
        seen[t.id] = t
    for f in report_files(room):
        for t in match(f):
            seen.setdefault(t.id, t)
    return list(seen.values())


def project_details(room: Room):
    templates = detail_templates(room)
    qs = _questions_for(templates)
    fb = FormBuilder(qs, scopes=(Scope.PROJECT_DETAILS, Scope.DEFINED_TERM))
    sections = []
    for t in sorted(templates, key=lambda t: t.name):
        inputs = fb.section(t)
        if inputs:
            sections.append({"id": t.id, "title": t.name, "kind": "template", "inputs": inputs})
    used = set(fb.refs) | {ci.question_id for qid in fb.refs if qid in qs for ci in qs[qid].items.all()}
    return sections, {qid: question_dict(qs[qid]) for qid in used if qid in qs}

