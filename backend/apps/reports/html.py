"""Sanitizing template HTML. Template authors write rich text; it is cleaned
on save and again on render (legacy rendered it raw: stored XSS)."""

import re

import nh3

TOKEN_TAG = "due-template-editor-reference-token"
TAGS = {
    "p", "div", "span", "br", "h1", "h2", "h3", "h4", "h5", "h6", "b", "strong", "i", "em", "u", "s",
    "small", "sub", "sup", "ul", "ol", "li", "blockquote", "a", "hr", TOKEN_TAG,
}
ATTRS = {
    "*": {"style"},
    "a": {"href", "title"},
    TOKEN_TAG: {"data-reference-id", "data-collection-id", "data-collection-item-id"},
}
STYLE = {"text-align", "font-weight", "font-style", "text-decoration"}
MAX_HTML = 100_000


def clean(html: str | None) -> str:
    if not html:
        return ""
    return nh3.clean(
        html[:MAX_HTML],
        tags=TAGS,
        attributes=ATTRS,
        url_schemes={"http", "https", "mailto"},
        link_rel="noopener noreferrer",
        filter_style_properties=STYLE,
        strip_comments=True,
    )


TOKEN = re.compile(rf"<{TOKEN_TAG}\b([^>]*)>(.*?)</{TOKEN_TAG}>", re.S)
_ATTR = re.compile(r'([\w-]+)="([^"]*)"')


def tokens(html: str):
    """(match, attrs, label) for each reference token in cleaned HTML."""
    for m in TOKEN.finditer(html):
        yield m, dict(_ATTR.findall(m.group(1))), re.sub(r"<[^>]+>", "", m.group(2))


IMAGE = re.compile(r"^data:image/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=\s]+$")
MAX_IMAGE = 1_500_000  # a data URL, about 1.1 MB of image


def safe_image(src) -> str | None:
    if isinstance(src, str) and len(src) <= MAX_IMAGE and IMAGE.match(src):
        return src
    return None
