"""Builds a document's review checklist from templates (ported from the legacy
BuildFormValuesTreeFromTemplate).

A template's pages hold containers of TEXT and TABLE elements. Questions are
referenced inside their HTML by `data-reference-id`. A TABLE whose data source
is a COLLECTION repeats per row. An element with rules shows only while every
rule holds: it becomes a branch.

The output is a list of sections, one per template, each a list of inputs:
  {"type": "question", "question_id"}
  {"type": "collection", "question_id", "items": [question ids]}
  {"type": "branch", "id", "conditions": [{"question_id", "answer"}], "children": [...]}
Project-level questions (project details, defined terms) are answered on the
project, so they are left out. A question appears once per checklist.
"""

import re

from .models import Scope

REF = re.compile(r'data-reference-id="([^"]+)"')
COLLECTION_REF = re.compile(r'data-collection-id="([^"]+)"')


class FormBuilder:
    def __init__(self, questions: dict, scopes=(Scope.DOCUMENT_REVIEW,)):
        """`questions`: id -> Question (with scope), for every id the
        templates may reference. `scopes`: which questions to ask (a
        document's review, or the project's details and defined terms)."""
        self.q = questions
        self.scopes = set(scopes)
        self.seen: set[str] = set()
        self.refs: set[str] = set()

    def _wanted(self, qid: str | None) -> bool:
        q = self.q.get(qid) if qid else None
        return q is not None and q.scope in self.scopes

    def _question(self, qid):
        if not self._wanted(qid) or qid in self.seen:
            return None
        self.seen.add(qid)
        self.refs.add(qid)
        return {"type": "question", "question_id": qid}

    def _refs_in(self, html: str | None) -> list[str]:
        return REF.findall(html or "")

    def _element_inputs(self, el) -> list[dict]:
        out: list[dict] = []
        t = el.get("type")
        if t == "TEXT":
            for qid in self._refs_in(el.get("htmlContent")):
                i = self._question(qid)
                if i:
                    out.append(i)
        elif t == "TABLE":
            ds = el.get("dataSource") or {}
            coll_id = ds.get("value") if ds.get("type") == "COLLECTION" else None
            cells = el.get("tableCells") or []
            if not coll_id:
                for c in cells:
                    found = COLLECTION_REF.findall(c.get("htmlContent") or "")
                    if found:
                        coll_id = found[0]
                        break
            if coll_id and coll_id in self.q:
                items = []
                for c in cells:
                    for qid in self._refs_in(c.get("htmlContent")):
                        if qid != coll_id and self._wanted(qid) and qid not in items:
                            items.append(qid)
                if coll_id not in self.seen:
                    self.seen.add(coll_id)
                    self.refs.add(coll_id)
                    self.refs.update(items)
                    out.append({"type": "collection", "question_id": coll_id, "items": items})
            else:
                for c in cells:
                    for qid in self._refs_in(c.get("htmlContent")):
                        i = self._question(qid)
                        if i:
                            out.append(i)
        for child in el.get("children") or []:
            out.extend(self._wrapped(child))
        return out

    def _wrapped(self, el) -> list[dict]:
        rules = [r for r in (el.get("rules") or []) if r.get("reference")]
        pre: list[dict] = []
        conditions = []
        for r in sorted(rules, key=lambda r: r.get("order") or 0):
            ref = r["reference"]
            # The question a rule tests must be answerable before the branch.
            i = self._question(ref)
            if i:
                pre.append(i)
            conditions.append({"question_id": ref, "answer": r.get("value")})
        inner = self._element_inputs(el)
        if conditions and inner:
            return pre + [{"type": "branch", "id": el.get("id"), "conditions": conditions, "children": inner}]
        return pre + inner

    def section(self, template) -> list[dict]:
        out: list[dict] = []
        for page in template.pages or []:
            for el in page.get("elements") or []:
                out.extend(self._wrapped(el))
        return out


def template_refs(templates) -> set[str]:
    """Every question id any of the templates mentions."""
    ids: set[str] = set()
    for t in templates:
        stack = [e for p in t.pages or [] for e in p.get("elements") or []]
        while stack:
            e = stack.pop()
            ids.update(REF.findall(e.get("htmlContent") or ""))
            ds = e.get("dataSource") or {}
            if ds.get("value"):
                ids.add(ds["value"])
            for c in e.get("tableCells") or []:
                ids.update(REF.findall(c.get("htmlContent") or ""))
                ids.update(COLLECTION_REF.findall(c.get("htmlContent") or ""))
            for r in e.get("rules") or []:
                if r.get("reference"):
                    ids.add(r["reference"])
            stack.extend(e.get("children") or [])
    return ids
