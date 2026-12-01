"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BellIcon, ChevronDownIcon, FileDownIcon, FileSpreadsheetIcon, LayoutTemplateIcon, MessageSquareIcon, MoreHorizontalIcon, PaperclipIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/nx/confirm-dialog";
import { EmptyState } from "@/components/nx/empty-state";
import { ListSkeleton } from "@/components/nx/list-skeleton";
import { PersonStack } from "@/components/nx/person-avatar";
import { SearchField } from "@/components/nx/search-field";
import { ImportDialog } from "@/components/requests/import-dialog";
import { NewRequestDialog } from "@/components/requests/new-request";
import { MultiPick, PrioritySignal, StatusBadge } from "@/components/requests/parts";
import { TemplateDialog } from "@/components/requests/template-dialog";
import { Ticket } from "@/components/requests/ticket";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Questionnaires } from "@/components/requests/questionnaires";
import { api } from "@/lib/api";
import { downloadFile } from "@/lib/dataroom";
import { relativeDay } from "@/lib/format";
import { type RfiStatus, STATUS_META, rfiBase, useRfiCategories, useRfiPeople, useRfis } from "@/lib/rfi";
import { cn } from "@/lib/utils";

const ease = [0.23, 1, 0.32, 1] as const;
const ORDER: RfiStatus[] = ["NOT_STARTED", "IN_PROGRESS", "COMPLETED", "APPROVED"];

function Requests() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const qc = useQueryClient();
  const open = params.get("open") ? Number(params.get("open")) : null;
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<RfiStatus | "">(() => (ORDER.includes(params.get("status") as RfiStatus) ? (params.get("status") as RfiStatus) : ""));
  const [priority, setPriority] = useState<string[]>([]);
  const [category, setCategory] = useState<string[]>([]);
  const [mine, setMine] = useState(params.get("assignee") === "me");
  const [order, setOrder] = useState<"number" | "-number" | "updated">("number");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [dialog, setDialog] = useState<"new" | "import" | "template" | "delete" | "remind" | null>(null);
  const { data: cats } = useRfiCategories(slug);
  const { data: people } = useRfiPeople(slug);

  const qp = new URLSearchParams({ page: String(page), page_size: "50", order });
  if (q) qp.set("q", q);
  if (status) qp.set("status", status);
  if (priority.length) qp.set("priority", priority.join(","));
  if (category.length) qp.set("category", category.join(","));
  if (mine) qp.set("assignee", "me");
  const { data, isLoading, isFetching } = useRfis(slug, qp.toString());
  const rows = data?.results ?? [];
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / 50));

  const openTicket = (n: number | null) => {
    const sp = new URLSearchParams(params.toString());
    if (n === null) sp.delete("open");
    else sp.set("open", String(n));
    router.push(`${pathname}${sp.toString() ? `?${sp}` : ""}`, { scroll: false });
  };

  const bulk = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.post<{ changed?: number; reminded?: number; skipped?: number; without_assignees?: number }>(`${rfiBase(slug)}/bulk`, { numbers: [...selected], ...body }),
    onSuccess: (r, v) => {
      qc.invalidateQueries({ queryKey: ["rfis", slug] });
      setDialog(null);
      if (v.action === "remind") toast.success(`Reminded ${r.reminded} ${r.reminded === 1 ? "person" : "people"}`, { description: r.skipped ? `${r.skipped} reminded in the last 24 hours were skipped.` : undefined });
      else toast.success(`Updated ${r.changed} request${r.changed === 1 ? "" : "s"}`);
      if (v.action === "delete") setSelected(new Set()); // QA M2: selection never sticks to new rows
    },
  });
  const selectedRows = rows.filter((r) => selected.has(r.number));
  const reminderPeople = [...new Map(selectedRows.flatMap((r) => r.assignees).map((p) => [p.id, p])).values()];
  const filtered = !!(q || status || priority.length || category.length || mine);
  const total = data ? Object.values(data.counts).reduce((a, b) => a + b, 0) : 0;

  return (
    <div className="flex flex-col gap-5">
      <Questionnaires project={slug} />
      {/* Status ledger: counts double as filters */}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-[var(--border)] md:grid-cols-5">
        {[{ key: "" as const, label: "All requests", n: total }, ...ORDER.map((s) => ({ key: s, label: STATUS_META[s].label, n: data?.counts[s] ?? 0 }))].map((s) => (
          <button key={s.key || "all"} onClick={() => { setStatus(s.key); setPage(1); }} aria-pressed={status === s.key} className={cn("bg-background flex flex-col gap-1.5 px-4 py-3.5 text-left transition-colors", status === s.key ? "bg-primary/[0.04]" : "hover:bg-muted/50")}>
            <span className="flex items-center gap-1.5 text-xs">
              {s.key ? <span className={cn("size-1.5 rounded-full", STATUS_META[s.key].dot)} /> : null}
              <span className={status === s.key ? "text-foreground font-medium" : "text-muted-foreground"}>{s.label}</span>
            </span>
            <span className={cn("font-heading text-[2rem]/none", status === s.key && "text-primary-text")}>{s.n}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <SearchField value={q} onValueChange={(v) => { setQ(v); setPage(1); }} label="Search requests and answers" className="sm:w-64" />
        <button onClick={() => setMine((m) => !m)} aria-pressed={mine} className={cn("h-7 rounded-full border px-3 text-xs transition-colors", mine ? "border-primary/30 bg-primary/8 text-primary-text" : "text-muted-foreground hover:text-foreground border-dashed border-foreground/25")}>Assigned to me</button>
        <MultiPick inline label="Priority" value={priority} onChange={(v) => { setPriority(v); setPage(1); }} options={[{ id: "HIGH", label: "High" }, { id: "MEDIUM", label: "Medium" }, { id: "LOW", label: "Low" }, { id: "NONE", label: "No priority" }]} trigger={<span className={cn("inline-flex h-7 items-center gap-1 rounded-full border px-3 text-xs transition-colors", priority.length ? "border-primary/30 bg-primary/8 text-primary-text" : "text-muted-foreground hover:text-foreground border-dashed border-foreground/25")}>Priority{priority.length ? `: ${priority.length}` : ""} <ChevronDownIcon className="size-3" /></span>} />
        <MultiPick inline label="Category" value={category} onChange={(v) => { setCategory(v); setPage(1); }} groups={(cats ?? []).map((c) => ({ label: c.name, options: [{ id: c.id, label: `All of ${c.name}` }, ...c.subcategories.map((s) => ({ id: s.id, label: s.name }))] }))} trigger={<span className={cn("inline-flex h-7 items-center gap-1 rounded-full border px-3 text-xs transition-colors", category.length ? "border-primary/30 bg-primary/8 text-primary-text" : "text-muted-foreground hover:text-foreground border-dashed border-foreground/25")}>Category{category.length ? `: ${category.length}` : ""} <ChevronDownIcon className="size-3" /></span>} />
        {filtered && <Button variant="ghost" className="text-muted-foreground h-7 px-2 text-xs" onClick={() => { setQ(""); setStatus(""); setPriority([]); setCategory([]); setMine(false); }}>Clear filters</Button>}
        <div className="ml-auto flex items-center gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" className="text-muted-foreground hover:text-foreground h-7 px-2 text-xs" />}>
              {order === "number" ? "Oldest first" : order === "-number" ? "Newest first" : "Recently updated"} <ChevronDownIcon data-icon="inline-end" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setOrder("number")}>Oldest first</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setOrder("-number")}>Newest first</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setOrder("updated")}>Recently updated</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="More request actions" />}><MoreHorizontalIcon /></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {data?.can_create && (
                <>
                  <DropdownMenuItem className="gap-2.5" onClick={() => setDialog("import")}><FileSpreadsheetIcon className="size-3.5" /> Import from a spreadsheet</DropdownMenuItem>
                  <DropdownMenuItem className="gap-2.5" onClick={() => setDialog("template")}><LayoutTemplateIcon className="size-3.5" /> Send a questionnaire</DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem className="gap-2.5" onClick={() => downloadFile(`${rfiBase(slug)}/export`, "requests.xlsx").catch((e) => toast.error(e.message))}><FileDownIcon className="size-3.5" /> Export to Excel</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {data?.can_create && (
            <Button className="h-8 px-3 text-sm" onClick={() => setDialog("new")}><PlusIcon data-icon="inline-start" /> New request</Button>
          )}
        </div>
      </div>

      <AnimatePresence initial={false}>
        {selected.size > 0 && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.18, ease }} className="overflow-hidden">
            <div className="bg-ink text-sidebar-foreground flex flex-wrap items-center gap-1 rounded-xl px-3 py-1.5 text-sm" style={{ background: "var(--ink)" }}>
              <span className="mr-2 font-medium">{selected.size} selected</span>
              {data?.manages_all && (
                <>
                  <Button variant="ghost" className="h-7 px-2 text-sm text-white/80 hover:bg-white/10 hover:text-white" onClick={() => setDialog("remind")}><BellIcon data-icon="inline-start" /> Remind</Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger render={<Button variant="ghost" className="h-7 px-2 text-sm text-white/80 hover:bg-white/10 hover:text-white" />}>Set status <ChevronDownIcon data-icon="inline-end" /></DropdownMenuTrigger>
                    <DropdownMenuContent>{ORDER.slice(0, 3).map((s) => <DropdownMenuItem key={s} onClick={() => bulk.mutate({ action: "status", value: s })}><StatusBadge status={s} /></DropdownMenuItem>)}</DropdownMenuContent>
                  </DropdownMenu>
                  <DropdownMenu>
                    <DropdownMenuTrigger render={<Button variant="ghost" className="h-7 px-2 text-sm text-white/80 hover:bg-white/10 hover:text-white" />}>Set priority <ChevronDownIcon data-icon="inline-end" /></DropdownMenuTrigger>
                    <DropdownMenuContent>{(["HIGH", "MEDIUM", "LOW", ""] as const).map((p) => <DropdownMenuItem key={p || "none"} onClick={() => bulk.mutate({ action: "priority", value: p })}><PrioritySignal priority={p} withLabel /></DropdownMenuItem>)}</DropdownMenuContent>
                  </DropdownMenu>
                  <MultiPick inline label="Assign to" value={[]} onChange={(ids) => bulk.mutate({ action: "assignee_ids", value: ids })} options={(people?.people ?? []).map((p) => ({ id: p.id, label: p.name, avatar: p.name }))} trigger={<span className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-sm text-white/80 hover:bg-white/10 hover:text-white">Assign <ChevronDownIcon className="size-3.5" /></span>} />
                  <Button variant="ghost" className="h-7 px-2 text-sm text-[oklch(0.75_0.15_25)] hover:bg-white/10" onClick={() => setDialog("delete")}><Trash2Icon data-icon="inline-start" /> Delete</Button>
                </>
              )}
              <Button variant="ghost" size="icon-sm" className="ml-auto text-white/70 hover:bg-white/10 hover:text-white" aria-label="Clear selection" onClick={() => setSelected(new Set())}><XIcon /></Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {isLoading ? (
        <ListSkeleton rows={6} />
      ) : rows.length === 0 ? (
        <EmptyState
          scene={filtered ? "search" : "inbox"}
          title={filtered ? "No requests match" : "No requests yet"}
          description={filtered ? "Try other words or clear the filters." : "Ask the other side for documents or information. Every answer stays on its request."}
          action={!filtered && data?.can_create ? <Button className="h-8 px-3 text-sm" onClick={() => setDialog("new")}><PlusIcon data-icon="inline-start" /> New request</Button> : null}
        />
      ) : (
        <div>
          <div className="text-muted-foreground grid grid-cols-[1.5rem_3rem_minmax(0,1fr)_auto] items-center gap-x-3 border-b px-3 pb-2 text-xs md:grid-cols-[1.5rem_3rem_minmax(0,1fr)_7.5rem_5rem_6rem_7rem]">
            <Checkbox aria-label="Select all" checked={selected.size > 0 && selected.size === rows.length} indeterminate={selected.size > 0 && selected.size < rows.length} onCheckedChange={(v) => setSelected(v ? new Set(rows.map((r) => r.number)) : new Set())} />
            <span>#</span><span>Request</span><span className="hidden md:block">Status</span><span className="hidden md:block">Priority</span><span className="hidden md:block">Assignees</span><span className="hidden text-right md:block">Updated</span>
          </div>
          <ul className={cn("flex flex-col transition-opacity", isFetching && "opacity-70")}>
            {rows.map((r, i) => (
              <li key={r.id} className={cn("nx-rise group grid grid-cols-[1.5rem_3rem_minmax(0,1fr)_auto] items-start gap-x-3 border-b px-3 py-3 transition-colors last:border-0 md:grid-cols-[1.5rem_3rem_minmax(0,1fr)_7.5rem_5rem_6rem_7rem]", selected.has(r.number) ? "bg-primary/[0.05]" : "hover:bg-muted/50")} style={{ ["--nx-delay" as string]: `${Math.min(i, 12) * 16}ms` }}>
                <Checkbox className="mt-0.5" aria-label={`Select request ${r.number}`} checked={selected.has(r.number)} onCheckedChange={(v) => setSelected((s) => { const n = new Set(s); if (v) n.add(r.number); else n.delete(r.number); return n; })} />
                <span className="ref text-muted-foreground pt-0.5 text-xs">#{r.number}</span>
                {/* QA M8: the request text opens the request */}
                <button type="button" onClick={() => openTicket(r.number)} className="min-w-0 text-left outline-none focus-visible:underline">
                  <span className="group-hover:text-primary-text line-clamp-2 text-sm font-medium transition-colors">{r.question}</span>
                  <span className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    {r.vendor && <span className="bg-muted rounded px-1.5 py-px text-foreground">{r.vendor.name}</span>}
                    {r.categories.slice(0, 2).map((c) => <span key={c.id}>{c.name}</span>)}
                    {!!r.answer_count && <span className="inline-flex items-center gap-1"><MessageSquareIcon className="size-3" /> {r.answer_count}</span>}
                    {r.documents.length > 0 && <span className="inline-flex items-center gap-1"><PaperclipIcon className="size-3" /> {r.documents.length}</span>}
                    <span className="md:hidden"><StatusBadge status={r.status} /></span>
                  </span>
                </button>
                <span className="hidden pt-0.5 md:block"><StatusBadge status={r.status} /></span>
                <span className="hidden pt-0.5 md:block"><PrioritySignal priority={r.priority} /></span>
                <span className="hidden md:block">{r.assignees.length ? <PersonStack people={r.assignees.map((a) => ({ name: a.name, id: a.id }))} max={3} /> : <span className="text-muted-foreground text-xs">Unassigned</span>}</span>
                <span className="text-muted-foreground hidden pt-0.5 text-right text-xs md:block">{relativeDay(r.updated_at)}</span>
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <div className="text-muted-foreground flex items-center justify-end gap-3 pt-3 text-sm">
              <span>Page {page} of {pages} · {data?.total} requests</span>
              <Button variant="outline" className="h-7 px-2.5 text-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
              <Button variant="outline" className="h-7 px-2.5 text-sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
            </div>
          )}
        </div>
      )}

      <NewRequestDialog project={slug} open={dialog === "new"} onOpenChange={(o) => setDialog(o ? "new" : null)} onCreated={(n) => openTicket(n)} />
      <ImportDialog project={slug} open={dialog === "import"} onOpenChange={(o) => setDialog(o ? "import" : null)} />
      <TemplateDialog project={slug} open={dialog === "template"} onOpenChange={(o) => setDialog(o ? "template" : null)} />
      <ConfirmDialog open={dialog === "delete"} onOpenChange={(o) => !o && setDialog(null)} title={`Delete ${selected.size} request${selected.size === 1 ? "" : "s"}?`} description={<ul className="mt-1 list-disc pl-4">{selectedRows.slice(0, 5).map((r) => <li key={r.id}><span className="ref">#{r.number}</span> {r.question.slice(0, 80)}</li>)}{selectedRows.length > 5 && <li>and {selectedRows.length - 5} more</li>}</ul>} word="delete" confirmLabel="Delete" pending={bulk.isPending} onConfirm={() => bulk.mutate({ action: "delete" })} />
      <ConfirmDialog open={dialog === "remind"} onOpenChange={(o) => !o && setDialog(null)} destructive={false} title="Send a reminder?" description={reminderPeople.length ? <>Email {reminderPeople.map((p) => p.name).join(", ")} about the open requests among the {selected.size} selected. Each person gets at most one reminder a day.</> : "None of the selected requests has an assignee to remind."} confirmLabel={reminderPeople.length ? `Remind ${reminderPeople.length}` : "Nothing to send"} pending={bulk.isPending} onConfirm={() => reminderPeople.length && bulk.mutate({ action: "remind" })} />
      <Ticket project={slug} number={open} onClose={() => openTicket(null)} />
    </div>
  );
}

export default function RequestsPage() {
  return (
    <Suspense>
      <Requests />
    </Suspense>
  );
}
