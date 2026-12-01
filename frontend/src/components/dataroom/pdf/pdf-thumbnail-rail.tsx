import { useEffect, useMemo, useRef, useState } from "react";
import { Page } from "react-pdf";
import { cn } from "@/lib/utils";

/** Rendered width of a thumbnail, in CSS pixels. Fits the w-40 rail. */
const THUMB_WIDTH = 120;
/** US Letter portrait. Holds the rail's scroll height stable before render. */
const THUMB_ASPECT = "1 / 1.294";

interface ThumbnailRailProps {
  numPages: number;
  current: number;
  onSelect: (n: number) => void;
}

/**
 * Page thumbnails, rendered lazily.
 *
 * Documents here run past 100 pages, so a thumbnail only renders once it
 * scrolls near the viewport, and never un-renders afterwards — un-rendering
 * would thrash pdfjs when scrubbing up and down a long rail.
 *
 * Thumbnails deliberately ignore the viewer's `rotation`: they are a
 * navigational index of the document, not a preview of the current view, and
 * honouring rotation would re-render every already-rendered thumbnail on each
 * rotate.
 */
export function ThumbnailRail({
  numPages,
  current,
  onSelect,
}: ThumbnailRailProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [rendered, setRendered] = useState<ReadonlySet<number>>(
    () => new Set(),
  );

  const pages = useMemo(
    () => Array.from({ length: numPages }, (_, i) => i + 1),
    [numPages],
  );

  // Observe the item elements directly rather than threading a callback ref
  // through every button — the list only changes when `numPages` does.
  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const seen: number[] = [];
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const n = Number((entry.target as HTMLElement).dataset.page);
          if (n > 0) seen.push(n);
        }
        if (seen.length === 0) return;
        setRendered((prev) => {
          const next = new Set(prev);
          for (const n of seen) next.add(n);
          return next.size === prev.size ? prev : next;
        });
      },
      { root, rootMargin: "300px 0px" },
    );
    for (const el of root.querySelectorAll<HTMLElement>("[data-page]")) {
      observer.observe(el);
    }
    return () => observer.disconnect();
  }, [numPages]);

  // Keep the active thumbnail visible regardless of what moved the page —
  // rail click, header chevrons, arrow keys, or the `?page=N` deep link.
  useEffect(() => {
    const el = scrollRef.current?.querySelector<HTMLElement>(
      `[data-page="${current}"]`,
    );
    el?.scrollIntoView({ block: "nearest" });
  }, [current]);

  return (
    <div
      ref={scrollRef}
      className="bg-background hidden w-40 shrink-0 overflow-y-auto border-r p-2 md:block"
      aria-label="Page thumbnails"
    >
      <ul className="flex flex-col gap-2">
        {pages.map((n) => (
          <li key={n}>
            <button
              type="button"
              data-page={n}
              onClick={() => onSelect(n)}
              aria-label={`Go to page ${n}`}
              aria-current={n === current ? "page" : undefined}
              className="hover:bg-accent flex w-full flex-col items-center gap-1 rounded-md p-1"
            >
              <div
                className={cn(
                  "bg-background w-full overflow-hidden rounded-sm border",
                  n === current && "ring-primary ring-2",
                )}
              >
                {rendered.has(n) ? (
                  <Page
                    pageNumber={n}
                    width={THUMB_WIDTH}
                    renderAnnotationLayer={false}
                    renderTextLayer={false}
                    loading={<ThumbPlaceholder />}
                    // One page that fails to render must not take down the
                    // whole rail.
                    error={<ThumbPlaceholder />}
                    noData={<ThumbPlaceholder />}
                  />
                ) : (
                  <ThumbPlaceholder />
                )}
              </div>
              <span
                className={cn(
                  "text-[11px] tabular-nums",
                  n === current
                    ? "text-foreground font-medium"
                    : "text-muted-foreground",
                )}
              >
                {n}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ThumbPlaceholder() {
  return (
    <div className="bg-muted w-full" style={{ aspectRatio: THUMB_ASPECT }} />
  );
}
