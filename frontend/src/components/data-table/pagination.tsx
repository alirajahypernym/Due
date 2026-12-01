"use client";

import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

/** The last page of a list, at least 1 so an empty list still has a page. */
export function lastPageOf(totalItems: number, pageSize: number) {
  return Math.max(1, Math.ceil(totalItems / pageSize));
}

/**
 * A button that stays focusable while it can't be used, so focus isn't lost
 * on the first or last page, and looks unusable then.
 */
const STEP_CLASS =
  "aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:hover:bg-transparent";

/**
 * First, Previous, Next and Last under a paged table, with the range shown
 * ("11–20 of 252") and, past one page, which page of how many. Nothing is rendered when everything fits on one page. While another
 * page is on its way (`busy`), the rows on screen are still `shownPage`'s:
 * the range describes those, and Previous and Next step from `page`, the one
 * asked for.
 */
export function DataTablePagination({
  page,
  shownPage = page,
  pageSize,
  totalItems,
  busy = false,
  onPageChange,
  label,
}: {
  /** The page asked for. */
  page: number;
  /** The page whose rows are on screen, when it differs from `page`. */
  shownPage?: number;
  pageSize: number;
  totalItems: number;
  busy?: boolean;
  onPageChange: (page: number) => void;
  /** Names what is paged, for assistive technology, such as "People pages". */
  label: string;
}) {
  const lastPage = lastPageOf(totalItems, pageSize);
  if (totalItems <= pageSize && page === 1) return null;

  const first = Math.min((shownPage - 1) * pageSize + 1, totalItems);
  const last = Math.min(shownPage * pageSize, totalItems);

  return (
    <nav
      aria-label={label}
      className="flex items-center justify-between gap-4 pt-2"
    >
      <p className="text-muted-foreground flex items-center gap-2 text-xs tabular-nums">
        {first}–{last} of {totalItems}
        {busy && <Spinner className="size-3" />}
      </p>
      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="First page"
          title="First page"
          focusableWhenDisabled
          disabled={page <= 1}
          className={STEP_CLASS}
          onClick={() => onPageChange(1)}
        >
          <ChevronsLeftIcon />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          focusableWhenDisabled
          disabled={page <= 1}
          className={STEP_CLASS}
          onClick={() => onPageChange(Math.min(page - 1, lastPage))}
        >
          <ChevronLeftIcon data-icon="inline-start" />
          <span className="max-sm:sr-only">Previous</span>
        </Button>
        <span className="text-muted-foreground px-2 text-xs whitespace-nowrap tabular-nums">
          Page {Math.min(page, lastPage)} of {lastPage}
        </span>
        <Button
          variant="ghost"
          size="sm"
          focusableWhenDisabled
          disabled={page >= lastPage}
          className={STEP_CLASS}
          onClick={() => onPageChange(page + 1)}
        >
          <span className="max-sm:sr-only">Next</span>
          <ChevronRightIcon data-icon="inline-end" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Last page"
          title="Last page"
          focusableWhenDisabled
          disabled={page >= lastPage}
          className={STEP_CLASS}
          onClick={() => onPageChange(lastPage)}
        >
          <ChevronsRightIcon />
        </Button>
      </div>
    </nav>
  );
}
