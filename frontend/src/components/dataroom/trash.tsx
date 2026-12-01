"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArchiveRestoreIcon, FolderIcon } from "lucide-react";
import { toast } from "sonner";

import { EmptyState } from "@/components/nx/empty-state";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { api } from "@/lib/api";
import { roomBase, roomKeys } from "@/lib/dataroom";
import { ago } from "@/lib/format";
import type { Person } from "@/lib/types";

import { FileGlyph } from "./file-glyph";

type Deletion = { id: string; deleted_at: string; deleted_by: Person; items: { id: string; name: string; kind: string }[]; item_count: number };

export function TrashSheet({ project, open, onOpenChange }: { project: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: roomKeys.deletions(project),
    queryFn: () => api.get<Deletion[]>(`${roomBase(project)}/deletions`),
    enabled: open,
  });
  const restore = useMutation({
    mutationFn: (id: string) => api.post(`${roomBase(project)}/deletions/${id}/restore`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: roomKeys.all(project) });
      toast.success("Restored");
    },
  });
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 sm:max-w-md">
        <SheetHeader className="border-b">
          <SheetTitle className="text-base">Recently deleted</SheetTitle>
          <SheetDescription className="text-sm">Restore anything you deleted. It comes back where it was, with its access.</SheetDescription>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto p-2">
          {data && data.length === 0 && <EmptyState scene="clear" title="Nothing deleted" description="Deleted folders and files wait here until you restore them." compact />}
          <ul className="flex flex-col">
            {data?.map((d) => (
              <li key={d.id} className="hover:bg-muted/60 flex items-start gap-3 rounded-md px-3 py-3 transition-colors">
                <span className="mt-0.5">
                  {d.items[0]?.kind === "folder" ? <FolderIcon className="text-muted-foreground size-4" /> : <FileGlyph name={d.items[0]?.name ?? ""} contentType={null} className="size-4" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {d.items.map((i) => i.name).join(", ")}
                  </span>
                  <span className="text-muted-foreground block text-xs">
                    {d.item_count} item{d.item_count === 1 ? "" : "s"} · deleted by {d.deleted_by.name} {ago(d.deleted_at)}
                  </span>
                </span>
                <Button variant="outline" className="h-7 px-2.5 text-xs" disabled={restore.isPending} onClick={() => restore.mutate(d.id)}>
                  <ArchiveRestoreIcon data-icon="inline-start" /> Restore
                </Button>
              </li>
            ))}
          </ul>
        </div>
      </SheetContent>
    </Sheet>
  );
}
