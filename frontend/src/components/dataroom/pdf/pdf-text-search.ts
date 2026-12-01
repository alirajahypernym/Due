/** Shortest query worth running. One character matches almost everything. */
export const MIN_QUERY = 2;
/** Ceiling on match count. Past this the list stops being navigable anyway. */
export const MAX_MATCHES = 1000;

/** A text item's span within the page's flattened text. */
type TextSpan = { itemIndex: number; start: number; end: number };

/**
 * One indexed page: its dimensions, as the caller measured them, plus a
 * searchable text projection.
 */
export type PageIndex = {
  width: number;
  height: number;
  /** Flattened, case-folded text for the whole page. */
  text: string;
  spans: TextSpan[];
  /** `spans` keyed by `itemIndex`, for O(1) lookup from `customTextRenderer`. */
  spanByItem: Map<number, TextSpan>;
};

/** One match: its page and its span within that page's flattened text. */
export type Match = { page: number; start: number; end: number };

/** Structural narrowing — pdfjs mixes TextItem and TextMarkedContent in `items`. */
type TextItemLike = { str: string; hasEOL: boolean };

function isTextItem(item: unknown): item is TextItemLike {
  return typeof (item as TextItemLike)?.str === "string";
}

/* ---------------- Indexing / search helpers ---------------- */

/**
 * Flatten one page's text items into a single searchable string, recording
 * where each item landed so a match can be mapped back onto the exact text
 * items it covers — including matches that straddle two items.
 */
export function indexPage(
  width: number,
  height: number,
  items: readonly unknown[],
): PageIndex {
  let text = "";
  const spans: TextSpan[] = [];
  const spanByItem = new Map<number, TextSpan>();

  items.forEach((item, itemIndex) => {
    if (!isTextItem(item)) return;
    // Case-fold for matching, but only when doing so preserves length —
    // a handful of characters (e.g. "İ") lowercase into two, which would
    // shift every subsequent offset out of alignment with the original string.
    const lowered = item.str.toLowerCase();
    const projected = lowered.length === item.str.length ? lowered : item.str;

    const span: TextSpan = {
      itemIndex,
      start: text.length,
      end: text.length + projected.length,
    };
    text += projected;
    spans.push(span);
    spanByItem.set(itemIndex, span);

    // pdfjs flags the last item on a visual line. Without a separator, a query
    // spanning the line break would never match.
    if (item.hasEOL) text += " ";
  });

  return { width, height, text, spans, spanByItem };
}

/** Every match of the query across the indexed pages, in page order, up to `MAX_MATCHES`. */
export function findMatches(
  index: readonly PageIndex[],
  query: string,
): Match[] {
  const needle = query.trim().toLowerCase();
  if (needle.length < MIN_QUERY) return [];

  const found: Match[] = [];
  for (let i = 0; i < index.length; i++) {
    const page = index[i];
    if (!page) continue;
    let from = 0;
    for (;;) {
      const at = page.text.indexOf(needle, from);
      if (at === -1) break;
      found.push({ page: i + 1, start: at, end: at + needle.length });
      if (found.length >= MAX_MATCHES) return found;
      from = at + needle.length;
    }
  }
  return found;
}

/**
 * Wrap the parts of one text item that fall inside a match in `<mark>`.
 *
 * `matches` is the page's match list in ascending order; a match may start
 * before this item and end after it, in which case only the covered slice is
 * marked here and the rest is marked on the neighbouring items.
 */
export function highlightItem(
  str: string,
  span: TextSpan,
  matches: readonly Match[],
  active: Match | null,
): string {
  const parts: string[] = [];
  let cursor = span.start;

  for (const match of matches) {
    if (match.end <= span.start) continue;
    if (match.start >= span.end) break;
    const from = Math.max(match.start, span.start);
    const to = Math.min(match.end, span.end);
    if (from > cursor) {
      parts.push(escapeHtml(str.slice(cursor - span.start, from - span.start)));
    }
    const className =
      match === active ? "pdf-match pdf-match-active" : "pdf-match";
    parts.push(
      `<mark class="${className}">` +
        escapeHtml(str.slice(from - span.start, to - span.start)) +
        `</mark>`,
    );
    cursor = to;
  }

  if (cursor === span.start) return escapeHtml(str);
  if (cursor < span.end) parts.push(escapeHtml(str.slice(cursor - span.start)));
  return parts.join("");
}

/** `customTextRenderer` output is parsed as HTML, so item text must be escaped. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
