"""Report export: one print-ready HTML document, then PDF (WeasyPrint) or
Word (python-docx). Input HTML comes from the renderer, so it is already
sanitized; the PDF engine also refuses to fetch anything but inline images,
so a template can't make the server request a URL."""

import base64
import io
import re
from dataclasses import dataclass
from html import escape
from html.parser import HTMLParser

from django.utils import timezone


@dataclass
class Section:
    anchor: str
    title: str
    subtitle: str | None
    chapter: str | None
    html: str


CSS = """
@page { size: A4; margin: 24mm 20mm 22mm;
  @top-left { content: string(project); font: 8pt "Helvetica Neue", Arial, sans-serif; color: #6b7280; }
  @top-right { content: string(chapter); font: 8pt "Helvetica Neue", Arial, sans-serif; color: #6b7280; }
  @bottom-right { content: counter(page) " / " counter(pages); font: 8pt "Helvetica Neue", Arial, sans-serif; color: #6b7280; }
}
@page cover { margin: 0; @top-left { content: none } @top-right { content: none } @bottom-right { content: none } }
html { font: 10pt/1.55 "Helvetica Neue", Arial, sans-serif; color: #1c1f2b; }
h1, h2, h3, .serif { font-family: Georgia, "Times New Roman", serif; font-weight: 400; letter-spacing: -0.01em; }
.cover { page: cover; height: 297mm; background: #141a33; color: #f4f3ee; padding: 32mm 22mm; box-sizing: border-box; position: relative; }
.cover .org { font-size: 9pt; letter-spacing: 0.08em; text-transform: uppercase; color: #a9b1d6; }
.cover h1 { font-size: 40pt; line-height: 1.02; margin: 70mm 0 6mm; string-set: project content(); }
.cover .kind { font-size: 13pt; color: #c9cde3; }
.cover .meta { position: absolute; left: 22mm; right: 22mm; bottom: 26mm; font-size: 9pt; color: #a9b1d6; border-top: 0.5pt solid #3a4170; padding-top: 5mm; }
.toc { page-break-after: always; }
.toc h2 { font-size: 22pt; margin: 0 0 8mm; }
.toc ol { list-style: none; padding: 0; margin: 0; }
.toc li.chapter { margin-top: 4mm; font-weight: 600; font-size: 9pt; text-transform: uppercase; letter-spacing: 0.06em; color: #6b7280; }
.toc li { margin: 1mm 0; }
.toc a { color: inherit; text-decoration: none; }
.toc a::after { content: leader(". ") target-counter(attr(href), page); color: #9ca3af; }
.chapter-title { string-set: chapter content(); font-size: 9pt; text-transform: uppercase; letter-spacing: 0.08em; color: #396cda; margin: 0 0 2mm; }
.section { page-break-before: always; }
.section > h2 { font-size: 22pt; line-height: 1.1; margin: 0; }
.section > .sub { color: #6b7280; margin: 1.5mm 0 7mm; font-size: 9.5pt; border-bottom: 0.5pt solid #d8dae3; padding-bottom: 4mm; }
.due-page + .due-page { margin-top: 6mm; }
.due-row { display: flex; gap: 5mm; }
.due-text { margin: 0 0 3mm; }
.due-text h1 { font-size: 20pt; } .due-text h2 { font-size: 16pt; } .due-text h3 { font-size: 13pt; margin: 5mm 0 2mm; }
.due-text h4 { font: 600 10.5pt "Helvetica Neue", Arial, sans-serif; margin: 4mm 0 1.5mm; }
.due-repeat + .due-repeat { border-top: 0.5pt dashed #d8dae3; margin-top: 2mm; padding-top: 2mm; }
.due-table { margin: 2mm 0 5mm; }
table { width: 100%; border-collapse: collapse; font-size: 9pt; }
caption { text-align: left; font-weight: 600; padding-bottom: 2mm; }
th, td { border: 0.5pt solid #d8dae3; padding: 2mm 2.5mm; vertical-align: top; text-align: left; }
th { background: #f1f2f6; font-weight: 600; }
tr { page-break-inside: avoid; }
.due-empty { color: #8a6d1f; font-style: italic; }
.due-image img { max-width: 100%; }
"""


def document(project_name: str, org_name: str, kind: str, sections: list[Section], user_name: str, toc: bool = True) -> str:
    when = timezone.localtime().strftime("%-d %B %Y")
    cover = (
        f'<section class="cover"><div class="org">{escape(org_name)}</div><h1>{escape(project_name)}</h1>'
        f'<div class="kind">{escape(kind)}</div>'
        f'<div class="meta">Prepared {when} by {escape(user_name)} with Due. Confidential.</div></section>'
    )
    contents = ""
    if toc and len(sections) > 1:
        items, last = [], None
        for s in sections:
            if s.chapter and s.chapter != last:
                items.append(f'<li class="chapter">{escape(s.chapter)}</li>')
                last = s.chapter
            label = escape(s.title) + (f" · {escape(s.subtitle)}" if s.subtitle else "")
            items.append(f'<li><a href="#{s.anchor}">{label}</a></li>')
        contents = f'<section class="toc"><h2>Contents</h2><ol>{"".join(items)}</ol></section>'
    body = []
    for i, s in enumerate(sections):
        chapter = f'<p class="chapter-title">{escape(s.chapter)}</p>' if s.chapter else ""
        sub = f'<p class="sub">{escape(s.subtitle)}</p>' if s.subtitle else '<p class="sub"></p>'
        cls = "section" if (i or contents) else "section first"
        body.append(f'<section class="{cls}" id="{s.anchor}">{chapter}<h2>{escape(s.title)}</h2>{sub}{s.html}</section>')
    return f'<!doctype html><html><head><meta charset="utf-8"><title>{escape(project_name)}</title><style>{CSS}</style></head><body>{cover}{contents}{"".join(body)}</body></html>'


def _fetcher(url, timeout=10, ssl_context=None):
    if url.startswith("data:image/"):
        from weasyprint.urls import default_url_fetcher

        return default_url_fetcher(url)
    raise ValueError("External resources are not loaded in reports.")


def to_pdf(html: str) -> bytes:
    from weasyprint import HTML

    return HTML(string=html, url_fetcher=_fetcher).write_pdf()


# -- Word ------------------------------------------------------------------------


class _Docx(HTMLParser):
    """A small HTML-to-Word walker for the subset the sanitizer allows."""

    HEAD = {"h1": 1, "h2": 2, "h3": 3, "h4": 4, "h5": 4, "h6": 4}
    BLOCK = {"p", "div", "li", "blockquote", "caption", "figure"}

    def __init__(self, doc):
        super().__init__(convert_charrefs=True)
        self.doc = doc
        self.para = None
        self.bold = self.italic = self.underline = 0
        self.lists: list[str] = []
        self.table = None
        self.row = None
        self.cell = None
        self._empty = False
        self.skip = 0

    def _new_para(self, style=None):
        self.para = self.doc.add_paragraph(style=style) if style else self.doc.add_paragraph()
        return self.para

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in ("style", "script", "head", "title"):
            self.skip += 1
        elif tag in self.HEAD and self.cell is None:
            self.para = self.doc.add_heading(level=self.HEAD[tag])
        elif tag in ("ul", "ol"):
            self.lists.append(tag)
        elif tag == "li" and self.cell is None:
            self._new_para("List Number" if self.lists and self.lists[-1] == "ol" else "List Bullet")
        elif tag in self.BLOCK:
            self.para = None
        elif tag == "br" and self.para is not None:
            self.para.add_run().add_break()
        elif tag in ("td", "th") and self.row is not None:
            self.row.append([])
            self.cell = _Collector(self.row[-1], bold=tag == "th")
        elif tag in ("b", "strong"):
            self.bold += 1
        elif tag in ("i", "em"):
            self.italic += 1
        elif tag == "u":
            self.underline += 1
        elif tag == "table":
            self.table = []
        elif tag == "tr" and self.table is not None:
            self.row = []
        elif tag == "img":
            m = re.match(r"data:image/(png|jpeg|gif|webp);base64,(.*)$", a.get("src") or "", re.S)
            if m and m.group(1) != "webp":
                try:
                    self.doc.add_picture(io.BytesIO(base64.b64decode(m.group(2))))
                except Exception:  # noqa: BLE001 - a broken image shouldn't stop the export
                    pass
        elif tag == "span" and "due-empty" in (a.get("class") or ""):
            self.italic += 1
            self._empty = True

    def handle_endtag(self, tag):
        if tag in ("style", "script", "head", "title"):
            self.skip -= 1
        elif tag in self.HEAD or tag in self.BLOCK:
            self.para = None
        elif tag in ("ul", "ol") and self.lists:
            self.lists.pop()
        elif tag in ("b", "strong"):
            self.bold -= 1
        elif tag in ("i", "em"):
            self.italic -= 1
        elif tag == "u":
            self.underline -= 1
        elif tag in ("td", "th") and self.cell is not None:
            self.cell = None
        elif tag == "tr" and self.row is not None and self.table is not None:
            self.table.append(self.row)
            self.row = None
        elif tag == "table" and self.table is not None:
            rows, self.table = self.table, None
            self.para = None
            cols = max((len(r) for r in rows), default=0)
            if not cols:
                return
            t = self.doc.add_table(rows=len(rows), cols=cols)
            t.style = "Table Grid"
            for ri, row in enumerate(rows):
                for ci, runs in enumerate(row):
                    p = t.cell(ri, ci).paragraphs[0]
                    for text, b, it in runs:
                        r = p.add_run(text)
                        r.bold, r.italic = b, it
        elif tag == "span" and getattr(self, "_empty", False):
            self.italic -= 1
            self._empty = False

    def handle_data(self, data):
        if self.skip or not data.strip() and self.para is None and self.cell is None:
            return
        text = re.sub(r"\s+", " ", data)
        if self.cell is not None:
            self.cell.add(text, self.bold > 0, self.italic > 0)
            return
        if self.para is None:
            self._new_para()
        r = self.para.add_run(text)
        r.bold, r.italic, r.underline = self.bold > 0, self.italic > 0, self.underline > 0


class _Collector:
    def __init__(self, runs, bold=False):
        self.runs = runs
        self.bold = bold

    def add(self, text, bold, italic):
        self.runs.append((text, bold or self.bold, italic))


def to_docx(project_name: str, org_name: str, kind: str, sections: list[Section], user_name: str) -> bytes:
    from docx import Document
    from docx.shared import Pt, RGBColor

    doc = Document()
    styles = doc.styles
    styles["Normal"].font.name = "Arial"
    styles["Normal"].font.size = Pt(10)
    for lvl in range(1, 5):
        st = styles[f"Heading {lvl}"]
        st.font.name = "Georgia"
        st.font.color.rgb = RGBColor(0x1C, 0x1F, 0x2B)
    p = doc.add_paragraph(org_name.upper())
    p.runs[0].font.size = Pt(9)
    doc.add_heading(project_name, level=0)
    doc.add_paragraph(f"{kind}. Prepared {timezone.localtime().strftime('%-d %B %Y')} by {user_name} with Due. Confidential.")
    last = None
    for s in sections:
        doc.add_page_break()
        if s.chapter and s.chapter != last:
            c = doc.add_paragraph(s.chapter.upper())
            c.runs[0].font.size = Pt(9)
            c.runs[0].font.color.rgb = RGBColor(0x39, 0x6C, 0xDA)
            last = s.chapter
        doc.add_heading(s.title, level=1)
        if s.subtitle:
            doc.add_paragraph(s.subtitle).runs[0].italic = True
        _Docx(doc).feed(s.html)
    out = io.BytesIO()
    doc.save(out)
    return out.getvalue()
