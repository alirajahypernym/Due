"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ActivityIcon,
  ClipboardCheckIcon,
  ChevronRightIcon,
  DownloadIcon,
  FileDownIcon,
  FilePlusIcon,
  FileSpreadsheetIcon,
  FolderIcon,
  FolderInputIcon,
  FolderPlusIcon,
  FolderUpIcon,
  HomeIcon,
  KeyRoundIcon,
  MoreHorizontalIcon,
  PencilIcon,
  Trash2Icon,
  TagIcon,
  UploadIcon,
  UserCheckIcon,
  XIcon,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/nx/confirm-dialog";
import { EmptyState } from "@/components/nx/empty-state";
import { ListSkeleton } from "@/components/nx/list-skeleton";
import { PersonStack } from "@/components/nx/person-avatar";
import { SearchField } from "@/components/nx/search-field";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api } from "@/lib/api";
import { type RoomItem, downloadFile, formatBytes, roomBase, roomKeys, useListing, useRoomSearch } from "@/lib/dataroom";
import { relativeDay } from "@/lib/format";
import type { Project } from "@/lib/types";
import { cn } from "@/lib/utils";

import { AccessDialog, AssigneesDialog, DocumentTypeDialog, MoveDialog, NameDialog } from "./dialogs";
import { FileGlyph } from "./file-glyph";
import { readDrop, readPickedFolder, withoutHidden } from "./folder-upload";
import { IndexImportDialog } from "./index-import";
import { TrashSheet } from "./trash";
import { useUploads } from "./upload-queue";
import { useZipDownload } from "./use-zip";
import { Viewer } from "./viewer";

type DialogState =
  | { kind: "folder" | "placeholder" | "import" | "trash" }
  | { kind: "rename" | "move" | "type" | "assignees" | "access"; item: RoomItem }
  | { kind: "delete"; items: RoomItem[] }
  | null;

const ROW = "grid grid-cols-[1.5rem_minmax(0,1fr)_2rem] items-center gap-x-3 md:grid-cols-[1.5rem_3.5rem_minmax(0,1fr)_6rem_8rem_2rem] xl:grid-cols-[1.5rem_3.5rem_minmax(0,1fr)_13rem_6rem_8rem_2rem]";

export function DataRoom({ project }: { project: Project }) {
  const key = project.slug;
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const folderId = params.get("folder");
  const fileId = params.get("file");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dialog, setDialog] = useState<DialogState>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const fillInput = useRef<HTMLInputElement>(null);
  const filling = useRef<RoomItem | null>(null);
  const qc = useQueryClient();
  const uploads = useUploads();
  const zip = useZipDownload(key);

  const { data, isLoading, error } = useListing(key, folderId);
  const { data: hits, isFetching: searching } = useRoomSearch(key, search);
  const items = search ? (hits?.items ?? []) : (data?.items ?? []);
  const archived = project.is_archived;
  const canUpload = !!data?.can_upload && !archived;
  const isManager = !!project.access?.is_manager;

  const go = useCallback(
    (next: { folder?: string | null; file?: string | null }) => {
      const q = new URLSearchParams(params.toString());
      if ("folder" in next) {
        if (next.folder) q.set("folder", next.folder);
        else q.delete("folder");
      }
      if ("file" in next) {
        if (next.file) q.set("file", next.file);
        else q.delete("file");
      }
      const s = q.toString();
      router.push(`${pathname}${s ? `?${s}` : ""}`, { scroll: false });
    },
    [params, pathname, router],
  );

  useEffect(() => setSelected(new Set()), [folderId, search]);

  const viewing = useMemo(() => {
    if (!fileId) return null;
    return items.find((i) => i.id === fileId) ?? null;
  }, [fileId, items]);

  const del = useMutation({
    mutationFn: (ids: string[]) => api.post(`${roomBase(key)}/items/delete`, { item_ids: ids }),
    onSuccess: (_d, ids) => {
      qc.invalidateQueries({ queryKey: roomKeys.all(key) });
      setSelected(new Set());
      setDialog(null);
      toast.success(`Deleted ${ids.length} item${ids.length === 1 ? "" : "s"}`, {
        action: { label: "Open trash", onClick: () => setDialog({ kind: "trash" }) },
      });
    },
  });

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (!canUpload) return;
    const upload = withoutHidden(await readDrop(e.dataTransfer));
    await uploads.addUpload(key, folderId, upload.upload);
  };

  const openItem = (it: RoomItem) => {
    if (it.kind === "folder") {
      setSearch("");
      go({ folder: it.id, file: null });
    } else if (it.is_placeholder) {
      if (it.can.upload) {
        filling.current = it;
        fillInput.current?.click();
      }
    } else if (it.view === "full") go({ file: it.id });
  };

  const selectedItems = items.filter((i) => selected.has(i.id));
  const allSelectable = items.filter((i) => i.view === "full");

  if (error) {
    return <EmptyState scene="lost" title="This folder isn't available" description="It may have been deleted or moved, or your access changed." action={<Button variant="outline" className="h-8 px-3 text-sm" onClick={() => go({ folder: null })}>Back to the data room</Button>} />;
  }

  const setupState = data?.is_empty_room && !folderId && !search;

  return (
    <div className="flex flex-col gap-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <nav aria-label="Folder" className="flex min-w-0 flex-1 items-center gap-1 text-sm">
          <button onClick={() => go({ folder: null, file: null })} className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-md px-1.5 py-1 transition-colors hover:bg-muted", !folderId ? "font-medium" : "text-muted-foreground")}>
            <HomeIcon className="size-3.5" /> Data room
          </button>
          {data?.breadcrumbs.map((b, i) => (
            <span key={b.id} className="flex min-w-0 items-center gap-1">
              <ChevronRightIcon className="text-muted-foreground size-3.5 shrink-0 opacity-60" />
              <button
                onClick={() => go({ folder: b.id })}
                className={cn("truncate rounded-md px-1.5 py-1 transition-colors hover:bg-muted", i === data.breadcrumbs.length - 1 ? "font-medium" : "text-muted-foreground")}
              >
                {b.name}
              </button>
            </span>
          ))}
        </nav>
        <SearchField value={search} onValueChange={setSearch} label="Search the data room" className="w-full sm:w-56" />
        {isManager && (
          <Button nativeButton={false} render={<Link href={`/projects/${key}/data-room/activity`} />} variant="ghost" className="text-muted-foreground hover:text-foreground h-7 px-2 text-sm">
            <ActivityIcon data-icon="inline-start" /> Activity
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="More data room actions" />}>
            <MoreHorizontalIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            {data?.can_manage && !archived && (
              <>
                <DropdownMenuItem className="gap-2.5" onClick={() => setDialog({ kind: "placeholder" })}>
                  <FilePlusIcon className="size-3.5" /> New placeholder
                </DropdownMenuItem>
                <DropdownMenuItem className="gap-2.5" onClick={() => setDialog({ kind: "import" })}>
                  <FileSpreadsheetIcon className="size-3.5" /> Import index
                </DropdownMenuItem>
              </>
            )}
            <DropdownMenuItem
              className="gap-2.5"
              onClick={() => downloadFile(`${roomBase(key)}/index-export`, "index.xlsx").catch((e) => toast.error(e.message))}
            >
              <FileDownIcon className="size-3.5" /> Export index
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="gap-2.5" onClick={() => setDialog({ kind: "trash" })}>
              <Trash2Icon className="size-3.5" /> Recently deleted
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {canUpload && (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button className="h-8 px-3 text-sm" />}>
              <UploadIcon data-icon="inline-start" /> Add
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem className="gap-2.5" onClick={() => fileInput.current?.click()}>
                <UploadIcon className="size-3.5" /> Upload files
              </DropdownMenuItem>
              <DropdownMenuItem className="gap-2.5" onClick={() => folderInput.current?.click()}>
                <FolderUpIcon className="size-3.5" /> Upload a folder
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="gap-2.5" onClick={() => setDialog({ kind: "folder" })}>
                <FolderPlusIcon className="size-3.5" /> New folder
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <input ref={fileInput} type="file" multiple hidden onChange={(e) => { uploads.addFiles(key, folderId, Array.from(e.target.files ?? [])); e.target.value = ""; }} />
      <input
        ref={folderInput}
        type="file"
        hidden
        // @ts-expect-error non-standard attribute for picking a directory
        webkitdirectory=""
        onChange={(e) => {
          const picked = withoutHidden(readPickedFolder(Array.from(e.target.files ?? [])));
          void uploads.addUpload(key, folderId, picked.upload);
          e.target.value = "";
        }}
      />
      <input
        ref={fillInput}
        type="file"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && filling.current) uploads.fillPlaceholder(key, filling.current, f);
          e.target.value = "";
        }}
      />

      {/* Bulk bar */}
      <AnimatePresence initial={false}>
        {selected.size > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            className="overflow-hidden"
          >
            <div className="bg-primary/[0.06] flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm">
              <span className="font-medium">{selected.size} selected</span>
              <Button variant="ghost" className="h-7 px-2 text-sm" onClick={() => zip([...selected])}>
                <DownloadIcon data-icon="inline-start" /> Download zip
              </Button>
              {selectedItems.every((i) => i.can.manage) && !archived && (
                <Button variant="ghost" className="text-destructive hover:text-destructive h-7 px-2 text-sm" onClick={() => setDialog({ kind: "delete", items: selectedItems })}>
                  <Trash2Icon data-icon="inline-start" /> Delete
                </Button>
              )}
              <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="Clear selection" onClick={() => setSelected(new Set())}>
                <XIcon />
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {setupState ? (
        <SetupState
          canUpload={canUpload}
          canManage={!!data?.can_manage && !archived}
          onFiles={() => fileInput.current?.click()}
          onFolder={() => folderInput.current?.click()}
          onIndex={() => setDialog({ kind: "import" })}
        />
      ) : (
        <div
          className="relative"
          onDragOver={(e) => {
            if (!canUpload || !e.dataTransfer.types.includes("Files")) return;
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
          }}
          onDrop={onDrop}
        >
          <div className={cn(ROW, "text-muted-foreground border-b px-3 pb-2 text-xs")}>
            <span>
              {allSelectable.length > 0 && (
                <Checkbox
                  aria-label="Select all"
                  checked={selected.size > 0 && selected.size === allSelectable.length}
                  indeterminate={selected.size > 0 && selected.size < allSelectable.length}
                  onCheckedChange={(v) => setSelected(v ? new Set(allSelectable.map((i) => i.id)) : new Set())}
                />
              )}
            </span>
            <span className="hidden md:block">Index</span>
            <span>Name</span>
            <span className="hidden xl:block">Document type</span>
            <span className="hidden text-right md:block">Size</span>
            <span className="hidden md:block">Updated</span>
            <span />
          </div>
          {isLoading ? (
            <div className="py-2"><ListSkeleton rows={6} /></div>
          ) : items.length === 0 ? (
            search ? (
              <EmptyState scene="search" title="Nothing matches" description={`No file or folder you can see is called “${search}”.`} compact />
            ) : (
              <EmptyState
                scene="documents"
                title="This folder is empty"
                description={canUpload ? "Drop files here, or use Add to upload." : "Nothing has been shared with you here yet."}
                compact
              />
            )
          ) : (
            <ul className={cn("flex flex-col transition-opacity", searching && "opacity-70")}>
              {items.map((it, i) => (
                <ItemRow
                  key={it.id}
                  item={it}
                  index={i}
                  selected={selected.has(it.id)}
                  onSelect={(v) => setSelected((s) => { const n = new Set(s); if (v) n.add(it.id); else n.delete(it.id); return n; })}
                  onOpen={() => openItem(it)}
                  path={search ? it.path : undefined}
                  archived={archived}
                  onAction={(a) => {
                    if (a === "review") router.push(`/projects/${key}/review/${it.id}`);
                    else if (a === "download") zip([it.id]);
                    else if (a === "delete") setDialog({ kind: "delete", items: [it] });
                    else if (a === "fill") openItem(it);
                    else setDialog({ kind: a, item: it });
                  }}
                />
              ))}
            </ul>
          )}
          <AnimatePresence>
            {dragging && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="border-primary bg-primary/[0.04] pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-xl border-2 border-dashed"
              >
                <span className="bg-background text-primary-text rounded-full px-4 py-2 text-sm font-medium shadow-sm">
                  Drop to upload into {data?.breadcrumbs.at(-1)?.name ?? "the data room"}
                </span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* Dialogs */}
      {(dialog?.kind === "folder" || dialog?.kind === "placeholder") && (
        <NameDialog project={key} open mode={dialog.kind} parentId={folderId} onOpenChange={(o) => !o && setDialog(null)} />
      )}
      {dialog?.kind === "rename" && <NameDialog project={key} open mode="rename" parentId={folderId} item={dialog.item} onOpenChange={(o) => !o && setDialog(null)} />}
      {dialog?.kind === "move" && <MoveDialog project={key} open item={dialog.item} onOpenChange={(o) => !o && setDialog(null)} />}
      {dialog?.kind === "type" && <DocumentTypeDialog project={key} open item={dialog.item} onOpenChange={(o) => !o && setDialog(null)} />}
      {dialog?.kind === "assignees" && <AssigneesDialog project={key} open item={dialog.item} onOpenChange={(o) => !o && setDialog(null)} />}
      {dialog?.kind === "access" && <AccessDialog project={key} open item={dialog.item} onOpenChange={(o) => !o && setDialog(null)} />}
      <IndexImportDialog project={key} parentId={folderId} open={dialog?.kind === "import"} onOpenChange={(o) => !o && setDialog(null)} />
      <TrashSheet project={key} open={dialog?.kind === "trash"} onOpenChange={(o) => !o && setDialog(null)} />
      <ConfirmDialog
        open={dialog?.kind === "delete"}
        onOpenChange={(o) => !o && setDialog(null)}
        title={dialog?.kind === "delete" && dialog.items.length === 1 ? `Delete “${dialog.items[0].name}”?` : `Delete ${dialog?.kind === "delete" ? dialog.items.length : 0} items?`}
        description={
          dialog?.kind === "delete" ? (
            <>
              {dialog.items.some((i) => i.kind === "folder") ? "Folders are deleted with everything inside them. " : ""}
              You can restore {dialog.items.length === 1 ? "it" : "them"} from Recently deleted.
            </>
          ) : null
        }
        confirmLabel="Delete"
        pending={del.isPending}
        onConfirm={() => dialog?.kind === "delete" && del.mutate(dialog.items.map((i) => i.id))}
      />
      <Viewer project={key} item={viewing} onClose={() => go({ file: null })} />
    </div>
  );
}

type RowAction = "review" | "download" | "delete" | "fill" | "rename" | "move" | "type" | "assignees" | "access";

function ItemRow({
  item: it,
  index,
  selected,
  onSelect,
  onOpen,
  onAction,
  path,
  archived,
}: {
  item: RoomItem;
  index: number;
  selected: boolean;
  onSelect: (v: boolean) => void;
  onOpen: () => void;
  onAction: (a: RowAction) => void;
  path?: string[];
  archived: boolean;
}) {
  const full = it.view === "full";
  const manage = it.can.manage && !archived;
  const hasMenu = full && (it.kind === "file" || it.can.download || manage || (it.is_placeholder && it.can.upload));
  return (
    <li
      className={cn(
        ROW,
        "nx-rise group rounded-lg px-3 py-2 transition-colors duration-100",
        selected ? "bg-primary/[0.06]" : "hover:bg-muted/70",
      )}
      style={{ ["--nx-delay" as string]: `${Math.min(index, 12) * 18}ms` }}
    >
      <span>{full && <Checkbox aria-label={`Select ${it.name}`} checked={selected} onCheckedChange={(v) => onSelect(!!v)} />}</span>
      <span className="ref text-muted-foreground hidden text-xs md:block">{it.index}</span>
      <button
        type="button"
        onClick={onOpen}
        onDoubleClick={onOpen}
        className="flex min-w-0 items-center gap-3 text-left outline-none focus-visible:underline"
        disabled={!full && it.kind === "file"}
      >
        {it.kind === "folder" ? (
          <FolderIcon className={cn("size-[1.1rem] shrink-0", full ? "fill-primary/15 text-primary-text" : "text-muted-foreground")} />
        ) : it.is_placeholder ? (
          <span className="border-foreground/30 size-[1.1rem] shrink-0 rounded-[4px] border border-dashed" aria-hidden />
        ) : (
          <FileGlyph name={it.name} contentType={it.content_type ?? null} className="text-muted-foreground size-[1.1rem] shrink-0" />
        )}
        <span className="min-w-0">
          <span className={cn("block truncate text-sm", it.is_placeholder ? "text-muted-foreground" : "font-medium")}>{it.name}</span>
          {path && path.length > 0 && <span className="text-muted-foreground block truncate text-xs">{path.join(" / ")}</span>}
        </span>
        {it.is_placeholder && (
          <span className="text-muted-foreground shrink-0 rounded-full border border-dashed px-2 py-px text-[0.7rem]">
            {it.can.upload ? "Upload to fill" : "Awaiting upload"}
          </span>
        )}
        {it.kind === "folder" && it.item_count !== null && <span className="text-muted-foreground shrink-0 text-xs">{it.item_count}</span>}
        {!!it.assignees?.length && <PersonStack people={it.assignees.map((a) => ({ name: a.name, id: a.id }))} max={3} className="ml-1 hidden sm:flex" />}
      </button>
      <span className="text-muted-foreground hidden truncate text-sm xl:block">{it.document_type?.name ?? ""}</span>
      <span className="text-muted-foreground hidden text-right text-sm tabular-nums md:block">{it.kind === "file" ? formatBytes(it.size) : ""}</span>
      <span className="text-muted-foreground hidden truncate text-xs md:block">{full ? relativeDay(it.updated_at) : ""}</span>
      <span className="flex justify-end">
        {hasMenu && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${it.name}`} className="opacity-60 group-hover:opacity-100 data-popup-open:opacity-100" />}
            >
              <MoreHorizontalIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              {it.is_placeholder && it.can.upload && !archived && <MenuItem icon={<UploadIcon />} onClick={() => onAction("fill")}>Upload document</MenuItem>}
              {it.kind === "file" && !it.is_placeholder && <MenuItem icon={<ClipboardCheckIcon />} onClick={() => onAction("review")}>Review</MenuItem>}
              {(it.can.download || it.kind === "folder") && <MenuItem icon={<DownloadIcon />} onClick={() => onAction("download")}>Download{it.kind === "folder" ? " as zip" : ""}</MenuItem>}
              {manage && (
                <>
                  <DropdownMenuSeparator />
                  <MenuItem icon={<PencilIcon />} onClick={() => onAction("rename")}>Rename</MenuItem>
                  <MenuItem icon={<FolderInputIcon />} onClick={() => onAction("move")}>Move</MenuItem>
                  {it.kind === "file" && <MenuItem icon={<TagIcon />} onClick={() => onAction("type")}>Document type</MenuItem>}
                  <MenuItem icon={<UserCheckIcon />} onClick={() => onAction("assignees")}>{it.kind === "file" ? "Assign for review" : "Assign its files for review"}</MenuItem>
                  <MenuItem icon={<KeyRoundIcon />} onClick={() => onAction("access")}>Access</MenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" className="gap-2.5" onClick={() => onAction("delete")}>
                    <Trash2Icon className="size-3.5" /> Delete
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </span>
    </li>
  );
}

function MenuItem({ icon, children, onClick }: { icon: ReactNode; children: ReactNode; onClick: () => void }) {
  return (
    <DropdownMenuItem className="gap-2.5 [&_svg]:size-3.5" onClick={onClick}>
      {icon}
      {children}
    </DropdownMenuItem>
  );
}

function SetupState({ canUpload, canManage, onFiles, onFolder, onIndex }: { canUpload: boolean; canManage: boolean; onFiles: () => void; onFolder: () => void; onIndex: () => void }) {
  if (!canUpload) {
    return <EmptyState scene="documents" title="Nothing shared with you yet" description="When the other side adds documents you can see, they appear here." />;
  }
  const cards = [
    { icon: UploadIcon, title: "Upload documents", body: "Drop in files: PDF, Word, Excel, images and email. Assign types and reviewers as you go.", action: onFiles, show: true },
    { icon: FolderUpIcon, title: "Upload folders", body: "Bring a whole folder structure across with everything inside it, hierarchy kept.", action: onFolder, show: true },
    { icon: FileSpreadsheetIcon, title: "Import an index", body: "Lay out the room from an existing index spreadsheet. Each line becomes a folder or a placeholder.", action: onIndex, show: canManage },
  ].filter((c) => c.show);
  return (
    <section className="nx-rise flex flex-col gap-6 py-6">
      <div className="flex flex-col gap-1.5">
        <h2 className="font-heading text-[2rem]/[1.05] tracking-[-0.01em]">Set up the data room</h2>
        <p className="text-muted-foreground max-w-xl text-sm text-pretty">Choose how to fill it. You can mix all three, and nothing is visible to the other side until a team is given access.</p>
      </div>
      <ul className="grid gap-px overflow-hidden rounded-xl border bg-[var(--border)] md:grid-cols-3">
        {cards.map((c, i) => (
          <li key={c.title} className="bg-background nx-rise" style={{ ["--nx-delay" as string]: `${80 + i * 50}ms` }}>
            <button onClick={c.action} className="group hover:bg-muted/50 flex h-full w-full flex-col gap-4 p-6 text-left transition-colors">
              <span className="bg-primary/[0.07] text-primary-text group-hover:bg-primary group-hover:text-primary-foreground grid size-10 place-items-center rounded-lg transition-colors duration-200">
                <c.icon className="size-[1.1rem]" />
              </span>
              <span className="flex flex-col gap-1">
                <span className="text-sm font-medium">{c.title}</span>
                <span className="text-muted-foreground text-sm/relaxed text-pretty">{c.body}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
