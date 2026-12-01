import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Document, pdfjs } from "react-pdf";
import { version as pdfjsDistVersion } from "pdfjs-dist/package.json";
import type { PDFDocumentProxy } from "pdfjs-dist";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import { Spinner } from "@/components/ui/spinner";
import { ErrorState } from "@/components/error-state";
import { PageSlot } from "@/components/dataroom/pdf/pdf-page-slot";
import { SearchBar } from "@/components/dataroom/pdf/pdf-search-bar";
import {
  escapeHtml,
  findMatches,
  highlightItem,
  indexPage,
  type Match,
  type PageIndex,
} from "@/components/dataroom/pdf/pdf-text-search";
import { ThumbnailRail } from "@/components/dataroom/pdf/pdf-thumbnail-rail";

// Worker setup — pdfjs-dist ships an ES module worker. `new URL(..., import.meta.url)`
// is the pattern supported by Next.js / Turbopack / webpack 5; it emits the
// worker as a chunk so it is served from the same origin (no CDN) and
// versioned by the bundler, which resolves the import against the installed
// `pdfjs-dist` package. This runs only on the client (the file is lazy-loaded
// via next/dynamic with `ssr: false`).
//
// DEL-24: We also assert at runtime that the API version of pdfjs that
// react-pdf consumes matches the package version we just bundled the worker
// from. A mismatch is the canonical cause of a wedged renderer ("worker
// version does not match API version"). Failing loudly here surfaces the
// problem in dev rather than as a silent blank document in prod.
if (typeof window !== "undefined") {
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();

  if (pdfjs.version !== pdfjsDistVersion) {
    console.error(
      `[pdf-renderer] pdfjs API version (${pdfjs.version}) does not match ` +
        `bundled worker version (${pdfjsDistVersion}). The viewer will likely fail.`,
    );
  }
}

/**
 * Where pdf.js finds the data files it reads while rendering, served from
 * the app's own origin (copied into public/pdfjs from pdfjs-dist by
 * scripts/copy-pdfjs-assets.mjs): character maps for CJK and other text,
 * standard fonts for PDFs that do not embed theirs, the JPEG 2000 and JBIG2
 * decoders for scanned pages, and colour profiles. Without them those pages
 * render blank. One object for every document, as react-pdf asks.
 */
const DOCUMENT_OPTIONS = {
  cMapUrl: "/pdfjs/cmaps/",
  cMapPacked: true,
  standardFontDataUrl: "/pdfjs/standard_fonts/",
  wasmUrl: "/pdfjs/wasm/",
  iccUrl: "/pdfjs/iccs/",
};

/**
 * One page of the document index: its searchable text, its dimensions as the
 * page is meant to be shown (pdf.js applies the page's own `/Rotate` to the
 * viewport), and that rotation, which the main view adds the viewer's to.
 */
type IndexedPage = PageIndex & { rotate: number };

/** US Letter at 72dpi. Sizes page placeholders until the index reports real dimensions. */
const FALLBACK_PAGE = { width: 612, height: 792 };
/** Pages rendered on either side of the visible range. Keeps scrolling ahead of pdfjs. */
const RENDER_OVERSCAN = 1;
/** Publish the index every N pages so placeholders get real sizes before the pass finishes. */
const INDEX_BATCH = 20;
/** Enough granularity to keep the "current page" reading accurate on tall pages. */
const IO_THRESHOLDS = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1];

/**
 * Highlight styling for the injected `<mark>` elements.
 *
 * pdfjs paints the text layer transparently on top of the canvas, so a mark
 * must keep `color: transparent` — otherwise the highlighted run renders
 * twice, once from the canvas and once from the text layer.
 */
const MATCH_STYLES = `
.pdf-match {
  background-color: color-mix(in srgb, var(--color-yellow-400, #facc15) 45%, transparent);
  color: transparent;
  border-radius: 2px;
}
.pdf-match-active {
  background-color: color-mix(in srgb, var(--color-orange-500, #f97316) 65%, transparent);
}
`;

type PdfRendererProps = {
  url: string;
  pageNumber: number;
  scale: number;
  rotation: number;
  onNumPages: (n: number) => void;
  onPageChange: (n: number) => void;
  showThumbnails: boolean;
  /**
   * Owned by the parent viewer: its capture-phase Escape handler has to know
   * that search is open so it closes the search bar before the whole viewer.
   */
  searchOpen: boolean;
  onSearchOpenChange: (open: boolean) => void;
};

export default function PdfRenderer({
  url,
  pageNumber,
  scale,
  rotation,
  onNumPages,
  onPageChange,
  showThumbnails,
  searchOpen,
  onSearchOpenChange,
}: PdfRendererProps) {
  const [error, setError] = useState<string | null>(null);
  // The rail needs the page count locally; the parent header needs it too. One
  // `onLoadSuccess`, two consumers.
  const [numPages, setNumPages] = useState(0);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [index, setIndex] = useState<IndexedPage[] | null>(null);
  const [query, setQuery] = useState("");
  const [activeMatch, setActiveMatch] = useState(0);
  // Pages currently mounted, as a closed range. Starts on the requested page so
  // a `?page=N` deep link renders before the observer has had a chance to fire.
  const [range, setRange] = useState({ min: pageNumber, max: pageNumber });

  const scrollRef = useRef<HTMLDivElement>(null);
  // Guards the two-way page sync: scroll reports a page up, and the page prop
  // scrolls back down. Without this they fight each other.
  const lastReportedRef = useRef(pageNumber);
  const didInitialScrollRef = useRef(false);
  const visibleRef = useRef(new Map<number, number>());

  const [trackedUrl, setTrackedUrl] = useState(url);
  if (trackedUrl !== url) {
    setTrackedUrl(url);
    setError(null);
    setNumPages(0);
    setPdf(null);
    setIndex(null);
    setQuery("");
    setActiveMatch(0);
    setRange({ min: 1, max: 1 });
  }

  // The scroll bookkeeping above is ref-held, so it is reset in an effect
  // rather than during render. Declared before the effects that read it so it
  // runs first within the same commit.
  useEffect(() => {
    visibleRef.current = new Map();
    lastReportedRef.current = 1;
    didInitialScrollRef.current = false;
  }, [url]);

  // Memoise the file prop — react-pdf re-fetches when the ref identity
  // changes, so we pass a stable object.
  const file = useMemo(() => ({ url }), [url]);

  /* ---------------- Document index ----------------
   *
   * One pass over the document produces both things the viewer needs beyond
   * rendering: per-page dimensions (so placeholders hold the scroll height
   * before a page renders) and per-page text (so search can run across the
   * whole document). `getPage` is metadata-only and is the expensive half, so
   * doing both here avoids walking the document twice. Results are published
   * in batches — a long document should not withhold page sizes until the
   * very last page has been read.
   */
  useEffect(() => {
    if (!pdf) return;
    let cancelled = false;

    void (async () => {
      const pages: IndexedPage[] = [];
      for (let n = 1; n <= pdf.numPages; n++) {
        if (cancelled) return;
        try {
          const page = await pdf.getPage(n);
          const viewport = page.getViewport({ scale: 1 });
          const content = await page.getTextContent();
          pages.push({
            ...indexPage(viewport.width, viewport.height, content.items),
            rotate: page.rotate,
          });
        } catch (e) {
          // One unreadable page must not cost us the index for the rest of the
          // document; it just becomes unsearchable and falls back to Letter.
          console.warn(`[pdf-renderer] could not index page ${n}`, e);
          pages.push({
            ...FALLBACK_PAGE,
            rotate: 0,
            text: "",
            spans: [],
            spanByItem: new Map(),
          });
        }
        if (n % INDEX_BATCH === 0 && !cancelled) setIndex([...pages]);
      }
      if (cancelled) return;
      setIndex(pages);
    })();

    return () => {
      cancelled = true;
    };
  }, [pdf]);

  /* ---------------- Search ---------------- */
  // Derived rather than stored: the pass publishes in batches, so it is done
  // exactly when the index covers every page.
  const indexing = pdf !== null && (index?.length ?? 0) < pdf.numPages;

  const matches = useMemo(
    () => (index ? findMatches(index, query) : []),
    [index, query],
  );
  const matchesByPage = useMemo(() => {
    const byPage = new Map<number, Match[]>();
    for (const m of matches) {
      const list = byPage.get(m.page);
      if (list) list.push(m);
      else byPage.set(m.page, [m]);
    }
    return byPage;
  }, [matches]);

  // Clamp the cursor whenever the result set changes under it.
  const safeActive = matches.length === 0 ? 0 : activeMatch % matches.length;
  const current = matches[safeActive] ?? null;

  const customTextRenderer = useCallback(
    ({
      pageNumber: n,
      itemIndex,
      str,
    }: {
      pageNumber: number;
      itemIndex: number;
      str: string;
    }) => {
      const pageMatches = matchesByPage.get(n);
      if (!pageMatches) return escapeHtml(str);
      const span = index?.[n - 1]?.spanByItem.get(itemIndex);
      if (!span) return escapeHtml(str);
      return highlightItem(str, span, pageMatches, current);
    },
    [matchesByPage, index, current],
  );

  const scrollToPage = useCallback((n: number) => {
    scrollRef.current
      ?.querySelector<HTMLElement>(`[data-page="${n}"]`)
      ?.scrollIntoView({ block: "start" });
  }, []);

  const goToMatch = useCallback(
    (next: number) => {
      if (matches.length === 0) return;
      const wrapped = (next + matches.length) % matches.length;
      setActiveMatch(wrapped);
      const target = matches[wrapped];
      if (target) scrollToPage(target.page);
    },
    [matches, scrollToPage],
  );

  // Centre the active hit once its text layer has painted. The page scroll
  // above lands on the right page immediately; pdfjs renders the text layer a
  // few frames later, so poll briefly rather than guess at a delay.
  useEffect(() => {
    if (!current) return;
    let frames = 0;
    let raf = 0;
    const look = () => {
      const mark =
        scrollRef.current?.querySelector<HTMLElement>(".pdf-match-active");
      if (mark) {
        mark.scrollIntoView({ block: "center" });
        return;
      }
      if (frames++ < 60) raf = requestAnimationFrame(look);
    };
    raf = requestAnimationFrame(look);
    return () => cancelAnimationFrame(raf);
  }, [current]);

  /* ---------------- Scroll <-> page sync ---------------- */
  useEffect(() => {
    const root = scrollRef.current;
    if (!root || numPages === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = visibleRef.current;
        for (const entry of entries) {
          const n = Number((entry.target as HTMLElement).dataset.page);
          if (!n) continue;
          // Absolute overlap, not ratio: a page taller than the viewport has a
          // low ratio precisely when it fills the screen.
          if (entry.isIntersecting)
            visible.set(n, entry.intersectionRect.height);
          else visible.delete(n);
        }
        if (visible.size === 0) return;

        let min = Number.POSITIVE_INFINITY;
        let max = 0;
        let best = 0;
        let bestHeight = -1;
        for (const [n, height] of visible) {
          if (n < min) min = n;
          if (n > max) max = n;
          if (height > bestHeight) {
            bestHeight = height;
            best = n;
          }
        }
        setRange((prev) =>
          prev.min === min && prev.max === max ? prev : { min, max },
        );
        if (best !== 0 && best !== lastReportedRef.current) {
          lastReportedRef.current = best;
          onPageChange(best);
        }
      },
      { root, threshold: IO_THRESHOLDS },
    );
    for (const el of root.querySelectorAll<HTMLElement>("[data-page]")) {
      observer.observe(el);
    }
    return () => observer.disconnect();
  }, [numPages, onPageChange]);

  // The other direction: header chevrons, arrow keys, a thumbnail click or a
  // `?page=N` deep link move the page prop, and the view follows. Skipped when
  // the change originated from the observer above.
  useEffect(() => {
    if (numPages === 0) return;
    // Wait for the first batch of real page sizes, otherwise the initial jump
    // lands against placeholder geometry and drifts once sizes arrive.
    if (!didInitialScrollRef.current) {
      if (!index) return;
      didInitialScrollRef.current = true;
      lastReportedRef.current = pageNumber;
      if (pageNumber > 1) scrollToPage(pageNumber);
      return;
    }
    if (pageNumber === lastReportedRef.current) return;
    lastReportedRef.current = pageNumber;
    scrollToPage(pageNumber);
  }, [pageNumber, numPages, index, scrollToPage]);

  const pages = useMemo(
    () => Array.from({ length: numPages }, (_, i) => i + 1),
    [numPages],
  );

  if (error) {
    return (
      <ErrorState
        variant="inline"
        title="Couldn't load PDF"
        description={error}
      />
    );
  }

  return (
    <Document
      file={file}
      options={DOCUMENT_OPTIONS}
      // react-pdf 11 loads through Suspense by default, which throws a failed
      // load (an expired link, a 403) to the nearest error boundary instead of
      // calling onLoadError, and on a page without one the whole page goes
      // blank. Off, the loading and error props below are used, by the pages
      // and thumbnails too, which inherit it.
      suspense={false}
      className="relative flex h-full w-full"
      onLoadSuccess={(document: PDFDocumentProxy) => {
        setNumPages(document.numPages);
        onNumPages(document.numPages);
        setPdf(document);
      }}
      // PDF.js's own message names the file's storage link and is not meant
      // for readers, so it goes to the console and a plain one is shown.
      onLoadError={(e) => {
        console.error("Could not load the PDF", e);
        setError(
          "The document could not be loaded. Try again, or contact support if this keeps happening.",
        );
      }}
      // react-pdf wraps this in a `.react-pdf__message` div that shrinks to
      // its content inside the flex row, so the message is placed over the
      // whole document area rather than sized by that wrapper.
      loading={
        <div className="text-muted-foreground absolute inset-0 flex items-center justify-center gap-2 text-sm">
          <Spinner />
          Loading document…
        </div>
      }
      error={
        <ErrorState
          variant="inline"
          title="Couldn't load PDF"
          description="The document could not be loaded. Try again, or contact support if this keeps happening."
        />
      }
    >
      <style>{MATCH_STYLES}</style>

      {showThumbnails && numPages > 0 ? (
        <ThumbnailRail
          numPages={numPages}
          current={pageNumber}
          onSelect={onPageChange}
        />
      ) : null}

      <div className="relative flex min-w-0 flex-1">
        {searchOpen ? (
          <SearchBar
            query={query}
            onQueryChange={(next) => {
              setQuery(next);
              setActiveMatch(0);
            }}
            matchCount={matches.length}
            activeMatch={safeActive}
            indexing={indexing}
            onPrev={() => goToMatch(safeActive - 1)}
            onNext={() => goToMatch(safeActive + 1)}
            onClose={() => onSearchOpenChange(false)}
          />
        ) : null}

        <div
          ref={scrollRef}
          className="flex flex-1 flex-col items-center gap-4 overflow-auto p-6"
        >
          {pages.map((n) => (
            <PageSlot
              key={n}
              pageNumber={n}
              dimensions={index?.[n - 1] ?? index?.[0] ?? FALLBACK_PAGE}
              scale={scale}
              rotation={rotation}
              pageRotation={index?.[n - 1]?.rotate}
              render={
                n >= range.min - RENDER_OVERSCAN &&
                n <= range.max + RENDER_OVERSCAN
              }
              // Undefined with no results, so react-pdf keeps its fast text
              // layer path instead of re-rendering every item through ours.
              customTextRenderer={
                matches.length > 0 ? customTextRenderer : undefined
              }
            />
          ))}
        </div>
      </div>
    </Document>
  );
}
