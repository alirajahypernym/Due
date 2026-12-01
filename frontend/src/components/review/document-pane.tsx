"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { Centered, PdfRenderer, SheetPreview, TextPreview, type ViewLink, Watermark } from "@/components/dataroom/viewer";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/api";
import { type RoomItem, roomBase } from "@/lib/dataroom";

/** The document under review, shown inline with the viewer's renderers and watermark. */
export function DocumentPane({ project, item }: { project: string; item: RoomItem }) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState(false);
  const { data: link, error, isLoading } = useQuery({
    queryKey: ["view-link", item.id],
    queryFn: () => api.get<ViewLink>(`${roomBase(project)}/items/${item.id}/view-link`),
    staleTime: 50_000,
    retry: false,
  });
  let body: React.ReactNode;
  if (isLoading) body = <Centered><Spinner /></Centered>;
  else if (error) body = <Centered>{error.message}</Centered>;
  else if (link?.kind === "pdf" && link.url)
    body = <PdfRenderer url={link.url} pageNumber={page} scale={1} rotation={0} onNumPages={() => {}} onPageChange={setPage} showThumbnails={false} searchOpen={search} onSearchOpenChange={setSearch} />;
  else if (link?.kind === "image" && link.url)
    // eslint-disable-next-line @next/next/no-img-element
    body = <div className="grid h-full place-items-center overflow-auto p-6"><img src={link.url} alt={item.name} className="max-h-full max-w-full rounded-md" /></div>;
  else if (link?.kind === "text" && link.url) body = <TextPreview url={link.url} />;
  else if (link?.kind === "sheet") body = <SheetPreview project={project} item={item} />;
  else body = <Centered>This file can&apos;t be previewed here. Open it from the data room to download it.</Centered>;
  return (
    <div className="bg-muted relative h-full min-h-0 overflow-hidden" onContextMenu={(e) => e.preventDefault()}>
      {body}
      {link?.watermark && <Watermark text={link.watermark} />}
    </div>
  );
}
