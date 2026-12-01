"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  PanelLeftIcon,
  RotateCwIcon,
  SearchIcon,
  XIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api } from "@/lib/api";
import { type RoomItem, formatBytes, roomBase, triggerDownload } from "@/lib/dataroom";
import { cn } from "@/lib/utils";

import { FileGlyph } from "./file-glyph";

export const PdfRenderer = dynamic(() => import("./pdf/pdf-renderer"), { ssr: false, loading: () => <Centered><Spinner /></Centered> });

export type ViewLink = { url: string | null; kind: "pdf" | "image" | "video" | "audio" | "text" | "sheet" | "converting" | null; watermark: string };

export function Centered({ children }: { children: React.ReactNode }) {
  return <div className="text-muted-foreground grid h-full place-items-center text-sm">{children}</div>;
}

/** Who opened the file and where, tiled faintly over the document. It deters
 * screenshots being passed on; it doesn't prevent copying. */
export function Watermark({ text }: { text: string }) {
  const label = `${text} · doitwithdue.com`;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-10 overflow-hidden select-none">
      <div className="absolute -inset-[50%] flex rotate-[-24deg] flex-wrap content-start gap-x-24 gap-y-20 p-10 opacity-[0.07] dark:opacity-[0.1]">
        {Array.from({ length: 160 }).map((_, i) => (
          <span key={i} className="text-foreground text-sm font-medium whitespace-nowrap">
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function SheetPreview({ project, item }: { project: string; item: RoomItem }) {
  const { data, error, isLoading } = useQuery({
    queryKey: ["preview", item.id, item.updated_at],
    queryFn: () => api.get<{ sheets: { name: string; rows: string[][] }[] }>(`${roomBase(project)}/items/${item.id}/preview`),
    retry: false,
  });
  const [tab, setTab] = useState(0);
  if (isLoading) return <Centered><Spinner /></Centered>;
  if (error || !data) return <Centered>{error?.message ?? "This file can't be previewed."}</Centered>;
  const sheet = data.sheets[tab];
  return (
    <div className="flex h-full flex-col">
      {data.sheets.length > 1 && (
        <div className="flex gap-1 border-b px-3 pt-2">
          {data.sheets.map((s, i) => (
            <button
              key={s.name}
              onClick={() => setTab(i)}
              className={cn("-mb-px rounded-t-md border border-b-0 px-3 py-1.5 text-xs", i === tab ? "bg-background font-medium" : "text-muted-foreground border-transparent")}
            >
              {s.name}
            </button>
          ))}
        </div>
      )}
      <div className="bg-background flex-1 overflow-auto">
        <table className="border-collapse text-xs">
          <tbody>
            {sheet?.rows.map((r, i) => (
              <tr key={i} className={i === 0 ? "bg-muted/60 font-medium" : ""}>
                <td className="text-muted-foreground bg-muted/40 sticky left-0 border px-2 py-1 text-right tabular-nums">{i + 1}</td>
                {r.map((c, j) => (
                  <td key={j} className="max-w-72 truncate border px-2 py-1" title={c}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {sheet && sheet.rows.length >= 500 && <p className="text-muted-foreground p-3 text-xs">Showing the first 500 rows. Download the file to see everything.</p>}
      </div>
    </div>
  );
}

export function TextPreview({ url }: { url: string }) {
  const { data, isLoading } = useQuery({ queryKey: ["text", url], queryFn: () => fetch(url).then((r) => r.text()), staleTime: Infinity });
  if (isLoading) return <Centered><Spinner /></Centered>;
  return <pre className="bg-background h-full overflow-auto p-6 font-mono text-[0.8rem]/relaxed whitespace-pre-wrap">{data}</pre>;
}

export function Viewer({ project, item, onClose }: { project: string; item: RoomItem | null; onClose: () => void }) {
  const open = !!item;
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [thumbs, setThumbs] = useState(true);
  const [search, setSearch] = useState(false);
  const opened = useRef<number>(0);

  const { data: link, error, isLoading } = useQuery({
    queryKey: ["view-link", item?.id],
    queryFn: () => api.get<ViewLink>(`${roomBase(project)}/items/${item!.id}/view-link`),
    // Word and PowerPoint are rendered to PDF on first view; ask again until it's ready.
    refetchInterval: (q) => (q.state.data?.kind === "converting" && q.state.dataUpdateCount < 60 ? 3000 : false),
    enabled: open && !item?.is_placeholder,
    staleTime: 50_000,
    gcTime: 0,
    retry: false,
  });

  useEffect(() => {
    if (!item) return;
    opened.current = Date.now();
    setPage(1);
    setScale(1);
    setRotation(0);
    const id = item.id;
    return () => {
      const seconds = Math.round((Date.now() - opened.current) / 1000);
      const csrf = document.cookie.match(/(?:^|; )due_csrf=([^;]*)/)?.[1] ?? "";
      fetch(`/api/v1${roomBase(project)}/items/${id}/view-duration`, {
        method: "POST",
        keepalive: true,
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRFToken": decodeURIComponent(csrf) },
        body: JSON.stringify({ seconds }),
      }).catch(() => {});
    };
  }, [item, project]);

  // Escape closes the viewer wherever focus is (Base UI only hears it inside
  // the popup); with PDF search open, Escape closes the search first.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (search) setSearch(false);
      else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, search, onClose]);

  const download = async () => {
    try {
      const r = await api.get<{ url: string }>(`${roomBase(project)}/items/${item!.id}/download-link`);
      triggerDownload(r.url);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The download failed.");
    }
  };

  let body: React.ReactNode = null;
  if (item?.is_placeholder) body = <Centered>Nothing has been uploaded here yet.</Centered>;
  else if (isLoading) body = <Centered><Spinner /></Centered>;
  else if (error) body = <Centered>{error.message}</Centered>;
  else if (link?.kind === "pdf" && link.url)
    body = (
      <PdfRenderer
        url={link.url}
        pageNumber={page}
        scale={scale}
        rotation={rotation}
        onNumPages={setPages}
        onPageChange={setPage}
        showThumbnails={thumbs}
        searchOpen={search}
        onSearchOpenChange={setSearch}
      />
    );
  else if (link?.kind === "image" && link.url)
    body = (
      <div className="grid h-full place-items-center overflow-auto p-8">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={link.url} alt={item?.name} style={{ transform: `scale(${scale}) rotate(${rotation}deg)` }} className="max-h-full max-w-full rounded-md shadow-sm transition-transform duration-200" />
      </div>
    );
  else if (link?.kind === "video" && link.url) body = <div className="grid h-full place-items-center p-6"><video src={link.url} controls controlsList="nodownload" className="max-h-full max-w-full rounded-md" /></div>;
  else if (link?.kind === "audio" && link.url) body = <Centered><audio src={link.url} controls controlsList="nodownload" /></Centered>;
  else if (link?.kind === "text" && link.url) body = <TextPreview url={link.url} />;
  else if (link?.kind === "sheet" && item) body = <SheetPreview project={project} item={item} />;
  else if (link?.kind === "converting") body = <Centered><div className="flex flex-col items-center gap-3 text-center"><Spinner /><p className="text-muted-foreground text-sm">Preparing a preview of this document…</p></div></Centered>;
  else if (link)
    body = (
      <Centered>
        <div className="flex flex-col items-center gap-3 text-center">
          <FileGlyph name={item?.name ?? ""} contentType={item?.content_type ?? null} className="size-10" />
          <p>This kind of file can&apos;t be previewed yet.</p>
          {item?.can.download && (
            <Button variant="outline" className="h-8 px-3 text-sm" onClick={download}>
              <DownloadIcon data-icon="inline-start" /> Download {formatBytes(item.size)}
            </Button>
          )}
        </div>
      </Centered>
    );

  const isPdf = link?.kind === "pdf";
  const zoomable = isPdf || link?.kind === "image";

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-[oklch(0.16_0.02_265/0.55)] transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <DialogPrimitive.Popup
          className="bg-muted fixed inset-2 z-50 flex flex-col overflow-hidden rounded-xl shadow-2xl ring-1 ring-black/5 transition-[opacity,transform] duration-250 ease-[var(--ease-out)] outline-none data-[ending-style]:scale-[0.985] data-[ending-style]:opacity-0 data-[starting-style]:scale-[0.985] data-[starting-style]:opacity-0 md:inset-4"
          onKeyDownCapture={(e) => {
            if (!isPdf) return;
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f") {
              e.preventDefault();
              setSearch(true);
            }
            if (e.key === "Escape" && search) {
              e.stopPropagation();
              setSearch(false);
            }
          }}
        >
          <header className="bg-background flex h-12 shrink-0 items-center gap-2 border-b px-3">
            {item && <FileGlyph name={item.name} contentType={item.content_type ?? null} className="size-4 shrink-0" />}
            <DialogPrimitive.Title className="min-w-0 truncate text-sm font-medium">{item?.name}</DialogPrimitive.Title>
            {item?.document_type && <span className="text-muted-foreground hidden truncate text-xs md:inline">· {item.document_type.name}</span>}
            <div className="ml-auto flex items-center gap-0.5">
              {isPdf && pages > 0 && (
                <>
                  <IconBtn label="Thumbnails" onClick={() => setThumbs((t) => !t)} active={thumbs}><PanelLeftIcon /></IconBtn>
                  <IconBtn label="Search (⌘F)" onClick={() => setSearch((s) => !s)} active={search}><SearchIcon /></IconBtn>
                  <span className="mx-1 h-4 w-px bg-border" />
                  <IconBtn label="Previous page" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1}><ChevronLeftIcon /></IconBtn>
                  <span className="text-muted-foreground min-w-16 text-center text-xs tabular-nums">{page} / {pages}</span>
                  <IconBtn label="Next page" onClick={() => setPage((p) => Math.min(pages, p + 1))} disabled={page >= pages}><ChevronRightIcon /></IconBtn>
                </>
              )}
              {zoomable && (
                <>
                  <span className="mx-1 h-4 w-px bg-border" />
                  <IconBtn label="Zoom out" onClick={() => setScale((s) => Math.max(0.5, +(s - 0.25).toFixed(2)))}><ZoomOutIcon /></IconBtn>
                  <span className="text-muted-foreground w-10 text-center text-xs tabular-nums">{Math.round(scale * 100)}%</span>
                  <IconBtn label="Zoom in" onClick={() => setScale((s) => Math.min(3, +(s + 0.25).toFixed(2)))}><ZoomInIcon /></IconBtn>
                  <IconBtn label="Rotate" onClick={() => setRotation((r) => (r + 90) % 360)}><RotateCwIcon /></IconBtn>
                </>
              )}
              {item?.can.download && !item.is_placeholder && (
                <>
                  <span className="mx-1 h-4 w-px bg-border" />
                  <IconBtn label="Download" onClick={download}><DownloadIcon /></IconBtn>
                </>
              )}
              <DialogPrimitive.Close render={<Button variant="ghost" size="icon" aria-label="Close viewer" className="ml-1" />}>
                <XIcon />
              </DialogPrimitive.Close>
            </div>
          </header>
          <div className="relative min-h-0 flex-1" onContextMenu={(e) => e.preventDefault()}>
            {body}
            {link?.watermark && !item?.is_placeholder && <Watermark text={link.watermark} />}
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function IconBtn({ label, children, onClick, disabled, active }: { label: string; children: React.ReactNode; onClick: () => void; disabled?: boolean; active?: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Button variant="ghost" size="icon" aria-label={label} aria-pressed={active} disabled={disabled} onClick={onClick} className={cn(active && "bg-muted text-foreground")} />}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}
