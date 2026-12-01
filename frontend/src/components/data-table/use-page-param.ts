"use client";

import { useSearchParams } from "next/navigation";
import { useCallback } from "react";

/** Past this, a page number in the URL is treated as a typo, not a page. */
const MAX_PAGE = 1_000_000;

/** A page number read from the URL: a whole number from 1, else page 1. */
function parsePage(value: string | null) {
  if (value === null || !/^\d+$/.test(value)) return 1;
  const page = Number(value);
  return page >= 1 && page <= MAX_PAGE ? page : 1;
}

/**
 * A table's page, kept in the URL as `<key>_page` so a refresh or a shared
 * link opens the same page; page 1 leaves it out. `setPage` adds a history
 * entry, so Back returns to the page before; pass `{ replace: true }` for a
 * page that follows from another change, such as a new search.
 */
export function usePageParam(key: string) {
  const searchParams = useSearchParams();
  const name = `${key}_page`;
  const page = parsePage(searchParams?.get(name) ?? null);

  const setPage = useCallback(
    (next: number, { replace = false }: { replace?: boolean } = {}) => {
      const params = new URLSearchParams(window.location.search);
      if (next > 1) params.set(name, String(next));
      else params.delete(name);
      const query = params.toString();
      const url = `${window.location.pathname}${query ? `?${query}` : ""}`;
      if (replace) window.history.replaceState(null, "", url);
      else window.history.pushState(null, "", url);
    },
    [name],
  );

  return [page, setPage] as const;
}
