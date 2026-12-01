import { type CSSProperties } from "react";
import { Page } from "react-pdf";
import { Spinner } from "@/components/ui/spinner";

interface PageSlotProps {
  pageNumber: number;
  dimensions: { width: number; height: number };
  scale: number;
  /** The viewer's rotation, in degrees, added to the page's own. */
  rotation: number;
  /** The page's own `/Rotate`, undefined until the index has read the page. */
  pageRotation: number | undefined;
  render: boolean;
  customTextRenderer:
    | ((props: {
        pageNumber: number;
        itemIndex: number;
        str: string;
      }) => string)
    | undefined;
}

/**
 * The `rotate` to give react-pdf's `<Page>`, whose `rotate` replaces the
 * page's own `/Rotate` rather than adding to it: the page's own plus the
 * viewer's, in [0, 360). While the page's own is not known, `undefined` for
 * an unrotated view (react-pdf then uses the page's), and `null` for a
 * rotated one, meaning wait rather than guess.
 */
export function pageRotate(
  pageRotation: number | undefined,
  rotation: number,
): number | undefined | null {
  if (pageRotation === undefined) return rotation === 0 ? undefined : null;
  return (((pageRotation + rotation) % 360) + 360) % 360;
}

/**
 * One page in the continuous strip.
 *
 * The wrapper is always sized from the indexed page dimensions, so the
 * document's total scroll height is correct before a single page has
 * rendered — scroll position stays put and jumping to a page lands where it
 * should. Only pages near the viewport mount a `<Page>`; unlike thumbnails,
 * off-screen pages unmount, because a full-size canvas plus a text layer is
 * far too much to keep resident across a hundred-page document.
 *
 * The page is drawn at its own rotation plus the viewer's (`pageRotate`).
 */
export function PageSlot({
  pageNumber,
  dimensions,
  scale,
  rotation,
  pageRotation,
  render,
  customTextRenderer,
}: PageSlotProps) {
  // `dimensions` already carry the page's own rotation (see the index), so
  // only the viewer's rotation can swap them.
  const quarterTurn = (rotation / 90) % 2 !== 0;
  const style: CSSProperties = {
    width: (quarterTurn ? dimensions.height : dimensions.width) * scale,
    height: (quarterTurn ? dimensions.width : dimensions.height) * scale,
  };
  const rotate = pageRotate(pageRotation, rotation);

  return (
    <div
      data-page={pageNumber}
      style={style}
      className="bg-background ring-border relative shrink-0 shadow-sm ring-1"
    >
      {render && rotate !== null ? (
        <Page
          pageNumber={pageNumber}
          scale={scale}
          rotate={rotate}
          renderAnnotationLayer={false}
          renderTextLayer
          customTextRenderer={customTextRenderer}
          loading={<PagePlaceholder />}
          // One page that fails to render must not take down the strip.
          error={<PagePlaceholder label="Couldn't render this page" />}
          noData={<PagePlaceholder />}
        />
      ) : (
        <PagePlaceholder />
      )}
    </div>
  );
}

function PagePlaceholder({ label }: { label?: string }) {
  return (
    <div className="text-muted-foreground flex h-full w-full items-center justify-center gap-2 text-sm">
      {label ?? (
        <>
          <Spinner />
          Rendering page…
        </>
      )}
    </div>
  );
}
