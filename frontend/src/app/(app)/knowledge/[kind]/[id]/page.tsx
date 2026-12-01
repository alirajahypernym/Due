"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ChevronRightIcon,
  DownloadIcon,
  FileDownIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  FolderSyncIcon,
  HistoryIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
  UnlinkIcon,
  UploadCloudIcon,
  WaypointsIcon,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { AttachDialog, SetForm } from "@/components/knowledge/dialogs";
import { ConfirmDialog } from "@/components/nx/confirm-dialog";
import { EmptyState } from "@/components/nx/empty-state";
import { ErrorScreen } from "@/components/nx/error-screen";
import { PersonStack } from "@/components/nx/person-avatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, api } from "@/lib/api";
import { downloadFile, formatBytes, triggerDownload } from "@/lib/dataroom";
import { ago } from "@/lib/format";
import { KIND_META, type Kind, type KnowledgeSetDetail, type Question, useSet } from "@/lib/knowledge";
import { cn } from "@/lib/utils";
import { useTitle } from "@/lib/use-title";

const ease = [0.23, 1, 0.32, 1] as const;

function csrf() {
  return decodeURIComponent(document.cookie.match(/(?:^|; )due_csrf=([^;]*)/)?.[1] ?? "");
}

export default function SetPage() {
  const { kind: rawKind, id } = useParams<{ kind: string; id: string }>();
  const kind: Kind = rawKind === "questionnaire-sets" ? "questionnaire-sets" : "document-sets";
  const router = useRouter();
  const qc = useQueryClient();
  const { data: set, isLoading, error } = useSet(kind, id);
  useTitle(set?.name, KIND_META[kind].title);
  const [editing, setEditing] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const del = useMutation({
    mutationFn: () => api.delete(`/knowledge/${kind}/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["knowledge", kind] }); toast.success("Set deleted"); router.push(kind === "document-sets" ? "/knowledge" : `/knowledge?kind=${kind}`); },
  });

  if (error) return <div className="py-16"><ErrorScreen scene="lost" title="We can't find this set" description="It may have been deleted, or it belongs to another organization." homeHref="/knowledge" homeLabel="All knowledge" /></div>;
  if (isLoading || !set) return <div className="flex flex-col gap-4"><Skeleton className="h-4 w-40" /><Skeleton className="h-9 w-80" /><Skeleton className="mt-6 h-64 w-full" /></div>;

  const meta = KIND_META[kind];
  return (
    <div className="flex flex-col gap-8">
      <header className="nx-rise flex flex-col gap-4">
        <nav aria-label="Breadcrumb" className="text-muted-foreground flex items-center gap-1 text-sm">
          <Link href={kind === "document-sets" ? "/knowledge" : `/knowledge?kind=${kind}`} className="hover:text-foreground transition-colors">{meta.title}</Link>
          <ChevronRightIcon className="size-3.5 opacity-60" />
          <span className="text-foreground truncate">{set.name}</span>
        </nav>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-heading text-[2.4rem]/[0.95] tracking-[-0.01em]">{set.name}</h1>
            {set.description && <p className="text-muted-foreground mt-2 max-w-2xl text-sm">{set.description}</p>}
            <p className="text-muted-foreground mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span className="ref">Version {set.version}</span>
              <span>Updated {ago(set.updated_at)}</span>
              {set.review_date && <span className={cn(set.review_due && "text-[oklch(0.55_0.14_65)] font-medium")}>{set.review_due ? "Review due" : "Next review"} {new Date(set.review_date).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}</span>}
              {set.owners.length > 0 && <span className="inline-flex items-center gap-1.5">Owners <PersonStack people={set.owners} max={4} /></span>}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {set.can_edit && <Button variant="ghost" className="text-muted-foreground h-8 px-2.5 text-sm" onClick={() => setEditing(true)}><PencilIcon data-icon="inline-start" /> Edit details</Button>}
            <Button className="h-8 px-3 text-sm" onClick={() => setAttaching(true)} disabled={kind === "document-sets" ? !set.files?.length : !set.questions?.length}><WaypointsIcon data-icon="inline-start" /> Attach to project</Button>
            {set.can_edit && (
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="More" />}><MoreHorizontalIcon /></DropdownMenuTrigger>
                <DropdownMenuContent align="end"><DropdownMenuItem variant="destructive" className="gap-2.5" onClick={() => setDeleting(true)}><Trash2Icon className="size-3.5" /> Delete set</DropdownMenuItem></DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>
      </header>
      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <main className="min-w-0">{kind === "document-sets" ? <Files set={set} /> : <Questions set={set} />}</main>
        <UsedIn kind={kind} set={set} />
      </div>
      <SetForm kind={kind} set={set} open={editing} onOpenChange={setEditing} />
      <AttachDialog kind={kind} set={set} open={attaching} onOpenChange={setAttaching} />
      <ConfirmDialog open={deleting} onOpenChange={setDeleting} title={`Delete “${set.name}”?`} description="Projects keep what was already copied or raised. The set leaves the library for everyone." word="delete" confirmLabel="Delete set" pending={del.isPending} onConfirm={() => del.mutate()} />
    </div>
  );
}

// -- document sets -----------------------------------------------------------------

type Up = { key: string; name: string; progress: number; error?: string };

function Files({ set }: { set: KnowledgeSetDetail }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [ups, setUps] = useState<Up[]>([]);
  const [over, setOver] = useState(false);
  const [history, setHistory] = useState(false);
  const base = `/knowledge/document-sets/${set.id}`;
  const refresh = () => qc.invalidateQueries({ queryKey: ["knowledge", "document-sets"] });

  const send = async (f: File) => {
    const key = `${f.name}-${f.size}-${Math.random()}`;
    const patch = (p: Partial<Up>) => setUps((u) => u.map((x) => (x.key === key ? { ...x, ...p } : x)));
    setUps((u) => [...u, { key, name: f.name, progress: 0 }]);
    try {
      const start = await api.post<{ file_id: string; upload: { url: string; headers: Record<string, string> } }>(`${base}/uploads`, { name: f.name, size: f.size, content_type: f.type || "application/octet-stream" });
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", start.upload.url);
        Object.entries(start.upload.headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));
        xhr.upload.onprogress = (e) => e.lengthComputable && patch({ progress: e.loaded / e.total });
        xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error("The storage refused the file.")));
        xhr.onerror = () => reject(new Error("The upload was interrupted."));
        xhr.send(f);
      });
      await api.post(`${base}/uploads/${start.file_id}/complete`);
      setUps((u) => u.filter((x) => x.key !== key));
      refresh();
    } catch (e) {
      patch({ error: e instanceof Error ? e.message : "Upload failed" });
    }
  };
  const sendAll = (files: FileList | File[]) => Array.from(files).forEach((f) => void send(f));
  const remove = useMutation({ mutationFn: (fid: string) => api.delete(`${base}/files/${fid}`), onSuccess: () => { refresh(); toast.success("File removed from the set"); } });
  const download = async (fid: string, name: string) => {
    try {
      const { url } = await api.get<{ url: string }>(`${base}/files/${fid}`);
      triggerDownload(url, name);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The download failed.");
    }
  };
  const files = set.files ?? [];

  return (
    <section
      className="flex flex-col gap-4"
      onDragOver={(e) => { if (!set.can_edit) return; e.preventDefault(); setOver(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setOver(false); }}
      onDrop={(e) => { if (!set.can_edit) return; e.preventDefault(); setOver(false); sendAll(e.dataTransfer.files); }}
    >
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium">Files <span className="text-muted-foreground font-normal">{files.length} · {formatBytes(set.size ?? 0)}</span></h2>
        {set.can_edit && (
          <>
            <Button variant="ghost" className="text-muted-foreground h-8 px-2.5 text-sm" onClick={() => input.current?.click()}><UploadCloudIcon data-icon="inline-start" /> Upload files</Button>
            <input ref={input} type="file" multiple hidden onChange={(e) => { if (e.target.files) sendAll(e.target.files); e.target.value = ""; }} />
          </>
        )}
      </div>
      <div className={cn("relative rounded-xl border transition-colors", over && "border-primary bg-primary/[0.04]")}>
        {over && <div className="text-primary-text pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-xl text-sm font-medium">Drop to add to the set</div>}
        <AnimatePresence initial={false}>
          {ups.map((u) => (
            <motion.div key={u.key} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2, ease }} className="overflow-hidden border-b">
              <div className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <FileTextIcon className="text-muted-foreground size-4" />
                <span className="min-w-0 flex-1 truncate">{u.name}</span>
                {u.error ? <span className="text-destructive text-xs">{u.error}</span> : (
                  <span className="bg-muted h-1 w-28 overflow-hidden rounded-full"><span className="bg-primary block h-full origin-left transition-transform duration-150" style={{ transform: `scaleX(${u.progress})` }} /></span>
                )}
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
        {!files.length && !ups.length ? (
          <EmptyState scene="documents" compact title="No files yet" description={set.can_edit ? "Drop files here or upload them. A file with the same name as an existing one becomes its new version." : "The set's owners haven't added files yet."} />
        ) : (
          <ul className="divide-y">
            {files.map((f) => (
              <li key={f.id} className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 md:grid-cols-[minmax(0,1fr)_5rem_3rem_9rem_4.5rem]">
                <span className="flex min-w-0 items-center gap-2.5 text-sm"><FileTextIcon className="text-muted-foreground size-4 shrink-0" /><span className="truncate">{f.name}</span></span>
                <span className="text-muted-foreground hidden text-xs tabular-nums md:block">{formatBytes(f.size)}</span>
                <span className="ref text-muted-foreground hidden text-xs md:block">v{f.version}</span>
                <span className="text-muted-foreground hidden truncate text-xs md:block">{f.uploaded_by.name.split(" ")[0]} · {ago(f.created_at)}</span>
                <span className="flex justify-end gap-0.5">
                  <Button variant="ghost" size="icon-sm" aria-label={`Download ${f.name}`} onClick={() => download(f.id, f.name)}><DownloadIcon /></Button>
                  {set.can_edit && <Button variant="ghost" size="icon-sm" aria-label={`Remove ${f.name}`} className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onClick={() => remove.mutate(f.id)}><Trash2Icon /></Button>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {!!set.history?.length && (
        <div>
          <button type="button" onClick={() => setHistory((h) => !h)} className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-xs transition-colors" aria-expanded={history}><HistoryIcon className="size-3.5" /> Earlier versions ({set.history.length})</button>
          <AnimatePresence initial={false}>
            {history && (
              <motion.ul initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22, ease }} className="mt-2 flex flex-col gap-1 overflow-hidden">
                {set.history.map((h) => (
                  <li key={h.id} className="text-muted-foreground flex items-center gap-2 text-xs">
                    <span className="ref">v{h.version}</span><span className="truncate">{h.name}</span>
                    <span className="ml-auto">{h.deleted_at ? `removed ${ago(h.deleted_at)}` : `replaced ${ago(h.replaced_at!)}`}</span>
                    <Button variant="ghost" size="icon-sm" aria-label={`Download ${h.name} version ${h.version}`} onClick={() => download(h.id, h.name)}><DownloadIcon /></Button>
                  </li>
                ))}
              </motion.ul>
            )}
          </AnimatePresence>
        </div>
      )}
    </section>
  );
}

// -- questionnaire sets -----------------------------------------------------------

const MAP: [keyof Question, string[]][] = [["question", ["question", "request", "item"]], ["details", ["detail", "description", "guidance", "note"]], ["category", ["category", "section", "topic"]], ["priority", ["priority", "importance"]]];
const PRI = { "": "—", LOW: "Low", MEDIUM: "Medium", HIGH: "High" } as const;

function Questions({ set }: { set: KnowledgeSetDetail }) {
  const qc = useQueryClient();
  const [rows, setRows] = useState<Question[]>(set.questions ?? []);
  const [source, setSource] = useState(set.source_name ?? "");
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { setRows(set.questions ?? []); setSource(set.source_name ?? ""); }, [set.questions, set.source_name]);
  const dirty = JSON.stringify(rows) !== JSON.stringify(set.questions ?? []);
  const save = useMutation({
    mutationFn: () => api.patch(`/knowledge/questionnaire-sets/${set.id}`, { questions: rows, source_name: source }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["knowledge", "questionnaire-sets"] }); toast.success(`Saved as version ${set.version + 1}`); },
  });
  const importSheet = async (f: File) => {
    const fd = new FormData();
    fd.append("file", f);
    try {
      const res = await fetch("/api/v1/knowledge/questionnaire-sets/parse", { method: "POST", body: fd, credentials: "same-origin", headers: { "X-CSRFToken": csrf() } });
      const sheet = await res.json();
      if (!res.ok) throw new ApiError(res.status, sheet.code, sheet.message);
      const idx = MAP.map(([k, words]) => [k, (sheet.headers as string[]).findIndex((h) => words.some((w) => h.toLowerCase().includes(w)))] as const);
      if (idx[0][1] < 0) throw new Error("We couldn't find a “Question” column. Use the template's headings.");
      const out = (sheet.rows as string[][]).map((r) => Object.fromEntries(idx.map(([k, i]) => {
        const v = i >= 0 ? (r[i] ?? "").trim() : "";
        return [k, k === "priority" ? (({ high: "HIGH", h: "HIGH", medium: "MEDIUM", m: "MEDIUM", low: "LOW", l: "LOW" } as Record<string, string>)[v.toLowerCase()] ?? "") : v];
      })) as unknown as Question).filter((q) => q.question);
      setRows(out);
      setSource(f.name);
      toast.success(`${out.length} questions read from ${f.name}`, { description: "Review them, then save to make a new version." });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The file couldn't be read.");
    }
  };
  const edit = (i: number, p: Partial<Question>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...p } : x)));

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-medium">Questions <span className="text-muted-foreground font-normal">{rows.length}{source ? ` · from ${source}` : ""}</span></h2>
        <div className="flex gap-1">
          <Button variant="ghost" className="text-muted-foreground h-8 px-2.5 text-sm" onClick={() => downloadFile("/knowledge/questionnaire-sets/template", "questionnaire-template.xlsx").catch((e) => toast.error(e.message))}><FileDownIcon data-icon="inline-start" /> Template</Button>
          {set.can_edit && (
            <>
              <Button variant="ghost" className="text-muted-foreground h-8 px-2.5 text-sm" onClick={() => file.current?.click()}><FileSpreadsheetIcon data-icon="inline-start" /> Import spreadsheet</Button>
              <input ref={file} type="file" accept=".xlsx,.csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importSheet(f); e.target.value = ""; }} />
            </>
          )}
        </div>
      </div>
      {!rows.length ? (
        <EmptyState scene="list" compact title="No questions yet" description={set.can_edit ? "Import a spreadsheet (download the template for its headings) or add questions one by one." : "The set's owners haven't added questions yet."} action={set.can_edit ? <Button variant="outline" className="h-8 px-3 text-sm" onClick={() => setRows([{ question: "", details: "", category: "", priority: "" }])}><PlusIcon data-icon="inline-start" /> Add a question</Button> : undefined} />
      ) : (
        <ol className="flex flex-col divide-y rounded-xl border">
          {rows.map((r, i) => (
            <li key={i} className="group grid grid-cols-[2rem_minmax(0,1fr)_auto] items-start gap-3 px-3 py-3">
              <span className="ref text-muted-foreground pt-2 text-xs tabular-nums">{i + 1}</span>
              {set.can_edit ? (
                <div className="flex min-w-0 flex-col gap-1.5">
                  <Input value={r.question} onChange={(e) => edit(i, { question: e.target.value })} aria-label={`Question ${i + 1}`} className="h-8 text-sm" placeholder="The question" />
                  <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-1.5 md:grid-cols-[minmax(0,1fr)_11rem_7rem]">
                    <Input value={r.details} onChange={(e) => edit(i, { details: e.target.value })} aria-label={`Details for question ${i + 1}`} className="col-span-2 h-7 text-xs md:col-span-1" placeholder="Details (optional)" />
                    <Input value={r.category} onChange={(e) => edit(i, { category: e.target.value })} aria-label={`Category for question ${i + 1}`} className="h-7 text-xs" placeholder="Category" />
                    <select value={r.priority} onChange={(e) => edit(i, { priority: e.target.value as Question["priority"] })} aria-label={`Priority for question ${i + 1}`} className="border-input bg-background h-7 rounded-md border px-2 text-xs">
                      {Object.entries(PRI).map(([v, l]) => <option key={v} value={v}>{v ? l : "No priority"}</option>)}
                    </select>
                  </div>
                </div>
              ) : (
                <div className="min-w-0">
                  <p className="text-sm">{r.question}</p>
                  <p className="text-muted-foreground text-xs">{[r.details, r.category, r.priority && PRI[r.priority]].filter(Boolean).join(" · ")}</p>
                </div>
              )}
              {set.can_edit && <Button variant="ghost" size="icon-sm" aria-label={`Remove question ${i + 1}`} className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onClick={() => setRows((x) => x.filter((_, j) => j !== i))}><Trash2Icon /></Button>}
            </li>
          ))}
        </ol>
      )}
      {set.can_edit && rows.length > 0 && (
        <Button variant="ghost" className="text-muted-foreground w-fit h-8 px-2.5 text-sm" onClick={() => setRows((r) => [...r, { question: "", details: "", category: "", priority: "" }])}><PlusIcon data-icon="inline-start" /> Add a question</Button>
      )}
      <AnimatePresence>
        {dirty && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }} transition={{ duration: 0.22, ease }} className="bg-foreground text-background sticky bottom-4 z-10 flex items-center gap-3 self-center rounded-full py-1.5 pr-1.5 pl-4 text-sm shadow-lg">
            Unsaved changes
            <Button variant="ghost" className="text-background/70 hover:text-background h-7 px-2.5 text-sm hover:bg-white/10" onClick={() => { setRows(set.questions ?? []); setSource(set.source_name ?? ""); }}>Discard</Button>
            <Button className="h-7 rounded-full px-3 text-sm" disabled={save.isPending} onClick={() => save.mutate()}>Save version {set.version + 1}</Button>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

// -- where it's used ---------------------------------------------------------------

function UsedIn({ kind, set }: { kind: Kind; set: KnowledgeSetDetail }) {
  const qc = useQueryClient();
  const [detaching, setDetaching] = useState<string | null>(null);
  const act = useMutation({
    mutationFn: ({ action, project }: { action: "sync" | "detach"; project: string }) => api.post<{ copied?: number }>(`/knowledge/${kind}/${set.id}/${action}`, { project_id: project }),
    onSuccess: (r, v) => {
      qc.invalidateQueries({ queryKey: ["knowledge", kind] });
      setDetaching(null);
      toast.success(v.action === "sync" ? `Copied ${r.copied} new file${r.copied === 1 ? "" : "s"}` : "Detached. The folder is in the data room's trash.");
    },
  });
  const target = set.links.find((l) => l.project.id === detaching);
  return (
    <aside className="flex flex-col gap-3 border-t pt-6 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-8">
      <h2 className="text-sm font-medium">Used in</h2>
      {!set.links.length ? (
        <p className="text-muted-foreground text-sm">{kind === "document-sets" ? "Not attached to any project yet." : "Not sent to any project yet."}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {set.links.map((l, i) => (
            <li key={`${l.project.id}-${i}`} className="bg-muted/40 flex flex-col gap-1.5 rounded-lg px-3 py-2.5">
              <div className="flex items-center gap-2">
                <Link href={kind === "document-sets" ? `/projects/${l.project.slug}/data-room${l.folder_id ? `?folder=${l.folder_id}` : ""}` : `/projects/${l.project.slug}/requests`} className="truncate text-sm font-medium hover:underline">{l.project.name}</Link>
                <span className="ref text-muted-foreground ml-auto text-xs">v{l.version}</span>
              </div>
              <p className="text-muted-foreground text-xs">
                {kind === "document-sets" ? `Attached ${ago(l.attached_at)}` : `${l.created} requests ${l.vendor ? `to ${l.vendor} ` : ""}${ago(l.attached_at)}`}
              </p>
              {kind === "document-sets" && (
                <div className="flex items-center gap-1">
                  {l.outdated && <span className="text-[oklch(0.55_0.14_65)] text-xs font-medium">Newer files in the set</span>}
                  <span className="ml-auto flex gap-0.5">
                    {l.outdated && <Button variant="ghost" className="h-7 px-2 text-xs" disabled={act.isPending} onClick={() => act.mutate({ action: "sync", project: l.project.id })}><FolderSyncIcon data-icon="inline-start" /> Copy new files</Button>}
                    <Button variant="ghost" className="text-muted-foreground hover:text-destructive h-7 px-2 text-xs" onClick={() => setDetaching(l.project.id)}><UnlinkIcon data-icon="inline-start" /> Detach</Button>
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog open={!!detaching} onOpenChange={(o) => !o && setDetaching(null)} title={`Detach from ${target?.project.name ?? "the project"}?`} description="The set's folder moves to the project's data room trash, where a manager can restore it. Reviews of those files stay." confirmLabel="Detach" pending={act.isPending} onConfirm={() => detaching && act.mutate({ action: "detach", project: detaching })} />
    </aside>
  );
}
