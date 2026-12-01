"""Rendering a template into report HTML, server-side.

A template's reference tokens become answers: a document's own answer first,
then the project's (project details and defined terms live on the project).
A collection repeats per row, in a table or in a text block. An element with
rules shows only while they hold. An unanswered token reads "None
identified", so a gap in the review is visible in the report rather than
silently dropped.

Every template string is sanitized and every answer is escaped, so the HTML
is safe to show and to print. Legacy rendered template HTML raw in the
browser (stored XSS)."""

import datetime
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
from html import escape

from apps.dataroom.models import Item
from apps.review.models import Question, QuestionType, Scope
from apps.review.rules import holds

from .html import clean, safe_image, tokens

EMPTY = "None identified"


def _date(v):
    try:
        d = datetime.date.fromisoformat(str(v))
    except ValueError:
        return str(v)
    return f"{d.day} {d.strftime('%B %Y')}"


def _number(v):
    try:
        d = Decimal(str(v))
    except (InvalidOperation, ValueError):
        return str(v)
    if d == d.to_integral_value():
        return f"{int(d):,}"
    return f"{d:,.2f}".rstrip("0").rstrip(".") if abs(d) < 1e15 else str(d)


@dataclass
class Rendered:
    pages: list[str]
    terms: dict = field(default_factory=dict)
    answered: int = 0
    empty: int = 0

    @property
    def html(self) -> str:
        return "".join(self.pages)


class Renderer:
    """Renders templates for one document (or the project) of one project.

    `visible`: ids of the data-room items the reader may see in full; answers
    that point at other documents show without their names."""

    def __init__(self, project, item: Item | None, questions: dict[str, Question], doc_values: dict, project_values: dict, items: dict[str, Item], visible: set[str], other_docs: dict[str, dict] | None = None,
                 entities: dict | None = None, entity_fields: list[str] | None = None):
        self.project = project
        self.entities = entities or {}  # entity id -> Entity, for ENTITY answers
        self.entity_fields = entity_fields  # what an export prints about each entity (None: the name)
        self.item = item
        self.q = questions
        self.doc = doc_values  # "row:qid" -> value
        self.proj = project_values
        self.items = items
        self.visible = visible
        self.other_docs = other_docs or {}  # item id -> "row:qid" -> value, for DOCUMENT tables
        self.result: Rendered | None = None
        self._doc_override: dict | None = None  # values of a row's document (DOCUMENT data source)

    # -- values ------------------------------------------------------------------

    def _value(self, qid: str, row: str = ""):
        key = f"{row}:{qid}"
        if self._doc_override is not None and key in self._doc_override:
            return self._doc_override[key]
        if key in self.doc:
            return self.doc[key]
        return self.proj.get(key)

    def _plain(self) -> dict:
        out = {k.split(":", 1)[1]: v for k, v in self.proj.items() if k.startswith(":")}
        out.update({k.split(":", 1)[1]: v for k, v in self.doc.items() if k.startswith(":")})
        if self._doc_override:
            out.update({k.split(":", 1)[1]: v for k, v in self._doc_override.items() if k.startswith(":")})
        return out

    def display(self, q: Question, value) -> str:
        """An answer as plain text."""
        if value is None or value == "" or value == []:
            return ""
        t = q.type
        if t == QuestionType.BOOL:
            return "Yes" if value is True else "No" if value is False else str(value)
        if t == QuestionType.DATE:
            return _date(value)
        if t == QuestionType.NUMBER:
            return _number(value)
        if t == QuestionType.CURRENCY and isinstance(value, dict):
            return f"{value.get('currency', '')} {_number(value.get('amount', ''))}".strip()
        if t == QuestionType.ENTITY:
            from apps.review.entities import describe, join_names

            if not isinstance(value, list):
                return str(value)  # an answer written as text before entities were records
            return join_names([describe(self.entities[i], self.entity_fields) if i in self.entities else "an entity that was removed" for i in value])
        if t in (QuestionType.DOCUMENT, QuestionType.FILE):
            ids = value if isinstance(value, list) else [value]
            names = [self.items[i].name if i in self.items and i in self.visible else "a document you can't open" for i in ids]
            return ", ".join(names)
        if t == QuestionType.COLLECTION:
            n = len(value) if isinstance(value, list) else 0
            return f"{n} {'entry' if n == 1 else 'entries'}"
        if isinstance(value, list):
            return ", ".join(str(v) for v in value)
        return str(value)

    def _token(self, attrs: dict, label: str, row: str) -> str:
        qid = attrs.get("data-reference-id", "")
        q = self.q.get(qid)
        row = attrs.get("data-collection-item-id") or row
        if q is None:
            return f'<span class="due-ref due-empty">{escape(label or EMPTY)}</span>'
        value = self._value(qid, row)
        text = self.display(q, value)
        key = f"{row}:{qid}"
        if text and key not in self.result.terms:
            self.result.terms[key] = {
                "question_id": qid, "row": row, "question": q.text, "type": q.type, "scope": q.scope,
                "description": q.description, "value": text,
                "documents": [{"id": i, "name": self.items[i].name} for i in (value if isinstance(value, list) else []) if i in self.items and i in self.visible]
                if q.type in (QuestionType.DOCUMENT, QuestionType.FILE) else [],
            }
        attrs_out = f'data-q="{escape(qid)}" data-row="{escape(row)}"'
        if not text:
            self.result.empty += 1
            return f'<span class="due-ref due-empty" {attrs_out}>{EMPTY}</span>'
        self.result.answered += 1
        if q.scope == Scope.DEFINED_TERM:
            # A defined term reads as its name; the answer opens beside it.
            return f'<span class="due-ref due-term" {attrs_out} title="{escape(text)}">{escape(label or q.text)}</span>'
        body = escape(text).replace("\n", "<br>")
        return f'<span class="due-ref" {attrs_out}>{body}</span>'

    def _fill(self, html: str, row: str = "") -> str:
        html = clean(html)
        out, last = [], 0
        for m, attrs, label in tokens(html):
            out.append(html[last : m.start()])
            out.append(self._token(attrs, label, row))
            last = m.end()
        out.append(html[last:])
        return "".join(out)

    def _rows(self, collection_id: str) -> list[str]:
        v = self._value(collection_id)
        return [r for r in v if isinstance(r, str)] if isinstance(v, list) else []

    # -- elements ----------------------------------------------------------------

    def _shown(self, el) -> bool:
        rules = [r for r in el.get("rules") or [] if r.get("reference") and r.get("value") not in (None, "")]
        if not rules:
            return True
        values = self._plain()
        qtypes = {qid: q.type for qid, q in self.q.items()}
        return all(holds({"question_id": r["reference"], "answer": r["value"]}, values, qtypes) for r in rules)

    def _style(self, el, horizontal: bool) -> str:
        parts = []
        if horizontal:
            w = (el.get("style") or {}).get("width") or "100%"
            parts.append(f"flex:1 1 {w}")
        align = (el.get("textHorizontalAlignment") or "").lower()
        if align in ("left", "center", "right", "justify"):
            parts.append(f"text-align:{align}")
        return f' style="{";".join(parts)}"' if parts else ""

    def element(self, el, horizontal=False) -> str:
        if not self._shown(el):
            return ""
        t = el.get("type")
        style = self._style(el, horizontal)
        if t == "CONTAINER":
            h = el.get("orientation") == "HORIZONTAL"
            kids = sorted(el.get("children") or [], key=lambda c: c.get("order") or 0)
            inner = "".join(self.element(c, h) for c in kids)
            return f'<div class="due-box {"due-row" if h else "due-col"}"{style}>{inner}</div>' if inner else ""
        if t == "TEXT":
            html = el.get("htmlContent") or ""
            coll = next((a.get("data-collection-id") for _, a, _ in tokens(clean(html)) if a.get("data-collection-id")), None)
            if coll:
                rows = self._rows(coll)
                body = "".join(f'<div class="due-repeat">{self._fill(html, r)}</div>' for r in rows) or f'<p class="due-ref due-empty">{EMPTY}</p>'
            else:
                body = self._fill(html)
            return f'<div class="due-text"{style}>{body}</div>'
        if t == "TABLE":
            return self._table(el, style)
        if t == "IMAGE":
            src = safe_image(el.get("imageSource"))
            return f'<figure class="due-image"{style}><img src="{src}" alt=""></figure>' if src else ""
        return ""

    def _table(self, el, style) -> str:
        cells = el.get("tableCells") or []
        if not cells:
            return ""
        by_row: dict[int, list] = {}
        for c in cells:
            by_row.setdefault(c.get("rowNum") or 1, []).append(c)
        rows = [sorted(by_row[k], key=lambda c: c.get("colNum") or 0) for k in sorted(by_row)]
        width = max(len(r) for r in rows)
        first_is_header = all("data-reference-id" not in (c.get("htmlContent") or "") for c in rows[0])
        header, body_rows = (rows[0], rows[1:]) if first_is_header else (None, rows)

        def tr(cells_, row="", tag="td"):
            return "<tr>" + "".join(f"<{tag}>{self._fill(c.get('htmlContent') or '', row)}</{tag}>" for c in cells_) + "</tr>"

        ds = el.get("dataSource") or {}
        coll = ds.get("value") if ds.get("type") == "COLLECTION" else None
        if not coll and not ds:
            for c in cells:
                for _, a, _ in tokens(clean(c.get("htmlContent") or "")):
                    if a.get("data-collection-id"):
                        coll = a["data-collection-id"]
                        break
                if coll:
                    break
        parts = []
        if header:
            parts.append("<thead>" + tr(header, tag="th") + "</thead>")
        body = []
        if coll:
            for r in self._rows(coll):
                body.extend(tr(row_cells, r) for row_cells in body_rows)
            if not body:
                body.append(f'<tr><td colspan="{width}" class="due-ref due-empty">{EMPTY}</td></tr>')
        elif ds.get("type") == "DOCUMENT":
            docs = [i for i in self.items.values() if i.kind == Item.FILE and i.id in self.visible and i.document_type_id == ds.get("value")]
            for d in sorted(docs, key=lambda i: i.name.lower()):
                self._doc_override = self.other_docs.get(d.id, {})
                body.extend(tr(row_cells) for row_cells in body_rows)
            self._doc_override = None
            if not body:
                body.append(f'<tr><td colspan="{width}" class="due-ref due-empty">{EMPTY}</td></tr>')
        else:
            body.extend(tr(row_cells) for row_cells in body_rows)
        parts.append("<tbody>" + "".join(body) + "</tbody>")
        title = el.get("tableTitle")
        caption = f"<caption>{escape(title)}</caption>" if title and el.get("tableTitleVisible") else ""
        return f'<div class="due-table"{style}><table>{caption}{"".join(parts)}</table></div>'

    def render(self, template) -> Rendered:
        self.result = Rendered(pages=[])
        for page in template.pages or []:
            els = sorted(page.get("elements") or [], key=lambda e: e.get("order") or 0)
            inner = "".join(self.element(e) for e in els)
            if inner:
                self.result.pages.append(f'<section class="due-page">{inner}</section>')
        return self.result
