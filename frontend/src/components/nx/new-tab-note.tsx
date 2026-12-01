/**
 * What a screen reader hears at the end of a link that opens in a new tab,
 * " (opens in a new tab)", as the invoices' links say it. Visually hidden,
 * and inside the link, so the link's visible text stays its name.
 */
export function NewTabNote() {
  return <span className="sr-only"> (opens in a new tab)</span>;
}
