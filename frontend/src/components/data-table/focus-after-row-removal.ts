const ROW_ACTION_ATTRIBUTE = "data-row-action";

/**
 * Spread on the control in a row that focus moves to when a neighbouring row
 * is removed: the same control in every row, such as the actions trigger.
 */
export const rowActionProps = { [ROW_ACTION_ATTRIBUTE]: "" } as const;

/** How long to wait for the row to leave before giving up. */
const WAIT_MS = 5000;

/**
 * Plans where focus goes once the row holding `from` leaves its table, so it
 * does not fall to the page when the control that had it goes with the row.
 * Call it before the removal is sent, while the row is on the page, and call
 * what it returns once the removal succeeded.
 *
 * Focus moves to the marked control of the next row, or of the previous one
 * when the row was last, or to the table when no other row is left. It moves
 * only when focus was lost (on the page body, or on an element that left), so
 * someone who has moved on keeps their place. If the row is still there after
 * a few seconds, or the table itself has gone, nothing moves.
 */
export function planFocusAfterRowRemoval(from: Element | null): () => void {
  const row = from?.closest("tr[data-row-id]");
  const table = row?.closest("table");
  if (!row || !table) return () => {};

  const rows = [...table.querySelectorAll("tr[data-row-id]")];
  const at = rows.indexOf(row);
  const neighbours = [...rows.slice(at + 1), ...rows.slice(0, at).reverse()];

  return () => {
    const until = Date.now() + WAIT_MS;

    const settle = () => {
      if (row.isConnected) {
        if (Date.now() < until) requestAnimationFrame(settle);
        return;
      }
      const active = document.activeElement;
      const lost = !active || active === document.body || !active.isConnected;
      if (!lost || !table.isConnected) return;

      const target = neighbours
        .filter((r) => r.isConnected)
        .map((r) => r.querySelector<HTMLElement>(`[${ROW_ACTION_ATTRIBUTE}]`))
        .find((control) => control !== null);
      (target ?? table).focus();
    };

    requestAnimationFrame(settle);
  };
}
