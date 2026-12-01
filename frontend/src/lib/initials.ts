const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/**
 * The first character of a name as a reader sees it, upper-cased, or "" for
 * a blank name. It takes a grapheme rather than the first UTF-16 unit, which
 * splits an emoji or other astral character in half and draws a replacement
 * glyph, and would drop the rest of a joined sequence such as a family emoji.
 */
export function initial(name: string | undefined): string {
  if (!name) return "";
  const first = graphemes.segment(name.trim())[Symbol.iterator]().next()
    .value?.segment;
  return first?.toUpperCase() ?? "";
}
