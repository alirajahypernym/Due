"""Validating a template's pages as the builder saves them.

The shape is legacy's v2 format, kept so the 60 system templates load as
they are: pages hold elements (CONTAINER, TEXT, TABLE, IMAGE), each with a
style, alignment, optional rules and, for tables, cells and a data source.
Everything is rebuilt from known keys, so nothing unexpected is stored."""

import json
import re

from apps.core.exceptions import DueError

from .html import clean, safe_image

TYPES = {"CONTAINER", "TEXT", "TABLE", "IMAGE"}
_ID = re.compile(r"^[A-Za-z0-9_-]{1,40}$")
_PCT = re.compile(r"^\d{1,3}(\.\d{1,2})?%$")
MAX_PAGES = 60
MAX_ELEMENTS = 1500
MAX_CELLS = 2000
MAX_BYTES = 4_000_000


def _bad(msg):
    return DueError(msg, code="invalid_template", status_code=422)


def _id(v, what):
    if not isinstance(v, str) or not _ID.match(v):
        raise _bad(f"Invalid {what} id.")
    return v


def _pct(v):
    return v if isinstance(v, str) and _PCT.match(v) else None


def _choice(v, allowed, default=None):
    return v if v in allowed else default


class _Counter:
    elements = 0
    cells = 0


def _element(e, depth, counter, container_id=None):
    if not isinstance(e, dict) or e.get("type") not in TYPES:
        raise _bad("Unknown element type.")
    counter.elements += 1
    if counter.elements > MAX_ELEMENTS:
        raise _bad("This template has too many elements.")
    t = e["type"]
    eid = _id(e.get("id"), "element")
    style = e.get("style") if isinstance(e.get("style"), dict) else {}
    rules = []
    for i, r in enumerate(e.get("rules") or []):
        if not isinstance(r, dict) or not r.get("reference"):
            continue
        value = r.get("value")
        if not isinstance(value, (str, bool)) and value is not None:
            raise _bad("A rule's value must be text.")
        rules.append({
            "id": r.get("id") if isinstance(r.get("id"), str) and _ID.match(r["id"]) else f"{eid}-r{i}",
            "reference": _id(r["reference"], "question"),
            "condition": "EQUAL_TO",
            "value": value if not isinstance(value, str) else value[:500],
            "isCustomValue": bool(r.get("isCustomValue")),
            "order": i + 1,
        })
    out = {
        "id": eid,
        "type": t,
        "order": int(e.get("order") or 0) if str(e.get("order") or "0").lstrip("-").isdigit() else 0,
        "rules": rules,
        "style": {"width": _pct(style.get("width")) or "100%", "height": _pct(style.get("height")) or "100%", "offsetX": None, "offsetY": None},
        "containerId": container_id,
        "children": None, "htmlContent": None, "tableCells": None, "dataSource": None, "tableTitle": None,
        "tableTitleVisible": None, "imageSource": None, "giphyUrl": None, "orientation": None,
        "textHorizontalAlignment": _choice(e.get("textHorizontalAlignment"), {"LEFT", "CENTER", "RIGHT", "JUSTIFY"}),
        "textVerticalAlignment": _choice(e.get("textVerticalAlignment"), {"TOP", "MIDDLE", "BOTTOM"}),
    }
    if t == "CONTAINER":
        if depth >= 4:
            raise _bad("Containers nest at most four deep.")
        out["orientation"] = _choice(e.get("orientation"), {"VERTICAL", "HORIZONTAL"}, "VERTICAL")
        kids = e.get("children") or []
        if not isinstance(kids, list):
            raise _bad("Invalid container.")
        out["children"] = [_element(c, depth + 1, counter, eid) for c in kids]
    elif t == "TEXT":
        out["htmlContent"] = clean(e.get("htmlContent") if isinstance(e.get("htmlContent"), str) else "")
    elif t == "TABLE":
        cells = []
        for c in e.get("tableCells") or []:
            if not isinstance(c, dict):
                raise _bad("Invalid table cell.")
            r, col = c.get("rowNum"), c.get("colNum")
            if not isinstance(r, int) or not isinstance(col, int) or not (1 <= r <= 500 and 1 <= col <= 20):
                raise _bad("Invalid table cell position.")
            counter.cells += 1
            if counter.cells > MAX_CELLS:
                raise _bad("This template has too many table cells.")
            cells.append({
                "id": _id(c.get("id"), "cell"), "tableId": eid, "rowNum": r, "colNum": col,
                "width": c.get("width") if isinstance(c.get("width"), str) and re.fullmatch(r"\d{1,4}(px|%)", c["width"]) else None,
                "htmlContent": clean(c.get("htmlContent") if isinstance(c.get("htmlContent"), str) else ""),
            })
        out["tableCells"] = cells
        ds = e.get("dataSource")
        if isinstance(ds, dict) and ds.get("type") in ("COLLECTION", "DOCUMENT") and isinstance(ds.get("value"), str) and _ID.match(ds["value"]):
            out["dataSource"] = {"type": ds["type"], "value": ds["value"]}
        title = e.get("tableTitle")
        out["tableTitle"] = title[:255] if isinstance(title, str) else None
        out["tableTitleVisible"] = bool(e.get("tableTitleVisible"))
    elif t == "IMAGE":
        src = e.get("imageSource")
        if src and not safe_image(src):
            raise _bad("Images must be PNG, JPEG, GIF or WebP, up to about 1 MB.")
        out["imageSource"] = src or None
    return out


def validate_pages(pages) -> list[dict]:
    if not isinstance(pages, list) or len(pages) > MAX_PAGES:
        raise _bad(f"A template has between 1 and {MAX_PAGES} pages.")
    if len(json.dumps(pages)) > MAX_BYTES:
        raise _bad("This template is too large. Use smaller images.")
    counter = _Counter()
    out = []
    for n, p in enumerate(pages, start=1):
        if not isinstance(p, dict) or not isinstance(p.get("elements"), list):
            raise _bad("Invalid page.")
        out.append({"id": _id(p.get("id"), "page"), "pageNumber": n, "elements": [_element(e, 0, counter) for e in p["elements"]]})
    return out


def validate_theme(theme):
    if theme is None:
        return None
    if not isinstance(theme, dict):
        raise _bad("Invalid theme.")
    rgb = re.compile(r"^(#[0-9a-fA-F]{6}|rgb\(\d{1,3},\s?\d{1,3},\s?\d{1,3}\))$")
    font = re.compile(r"^[A-Za-z0-9 _-]{0,60}$")
    out = {}
    for k, v in theme.items():
        if k.endswith("Font") and isinstance(v, str) and font.match(v):
            out[k] = v
        elif k.endswith("Color") and isinstance(v, str) and rgb.match(v):
            out[k] = v
    return out
