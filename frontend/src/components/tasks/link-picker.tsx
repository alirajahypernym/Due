"use client";

import { CheckIcon, InboxIcon, PaperclipIcon, ShieldAlertIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { SearchField } from "@/components/nx/search-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useRoomSearch } from "@/lib/dataroom";
import { useRisks } from "@/lib/review";
import { useRfis } from "@/lib/rfi";
import type { TaskDetail } from "@/lib/tasks";
import { cn } from "@/lib/utils";

type Tab = "documents" | "rfis" | "risks";
const TABS: { id: Tab; label: string; icon: typeof PaperclipIcon }[] = [
  { id: "documents", label: "Documents", icon: PaperclipIcon },
  { id: "rfis", label: "Requests", icon: InboxIcon },
  { id: "risks", label: "Risks", icon: ShieldAlertIcon },
];

export function LinkPicker({ project, task, open, onOpenChange, onSave, pending }: { project: string; task: TaskDetail; open: boolean; onOpenChange: (o: boolean) => void; onSave: (v: { document_ids: string[]; rfi_ids: string[]; risk_ids: string[] }) => void; pending: boolean }) {
  const [tab, setTab] = useState<Tab>("documents");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState({ documents: new Map<string, string>(), rfis: new Map<string, string>(), risks: new Map<string, string>() });
  useEffect(() => {
    if (open) {
      setSel({
        documents: new Map(task.documents.map((d) => [d.id, d.name])),
        rfis: new Map(task.rfis.map((r) => [r.id, `#${r.number} ${r.question}`])),
        risks: new Map(task.risks.map((r) => [r.id, `R${r.reference} ${r.event}`])),
      });
      setQ("");
    }
  }, [open, task]);
  const docs = useRoomSearch(project, tab === "documents" ? q : "");
  const rfis = useRfis(project, `page_size=50${q ? `&q=${encodeURIComponent(q)}` : ""}`);
  const risks = useRisks(project, "");

  const rows: { id: string; label: string; hint?: string }[] =
    tab === "documents"
      ? (docs.data?.items ?? []).filter((i) => i.kind === "file").map((i) => ({ id: i.id, label: i.name, hint: i.index }))
      : tab === "rfis"
        ? (rfis.data?.results ?? []).map((r) => ({ id: r.id, label: `#${r.number} ${r.question}`, hint: r.status_label }))
        : (risks.data?.results ?? []).filter((r) => !q || `${r.event} ${r.description}`.toLowerCase().includes(q.toLowerCase())).map((r) => ({ id: r.id, label: `R${r.reference} ${r.event || r.description}`, hint: r.risk_level.toLowerCase() }));

  const toggle = (id: string, label: string) =>
    setSel((s) => {
      const m = new Map(s[tab]);
      if (m.has(id)) m.delete(id);
      else m.set(id, label);
      return { ...s, [tab]: m };
    });

  const total = sel.documents.size + sel.rfis.size + sel.risks.size;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-4 sm:max-w-lg">
        <DialogHeader className="gap-1">
          <DialogTitle className="text-lg">Link to task #{task.number}</DialogTitle>
          <DialogDescription className="text-sm">Documents, requests and risks this task is about. People only see the links they can open.</DialogDescription>
        </DialogHeader>
        <div className="bg-muted flex rounded-lg p-0.5" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => { setTab(t.id); setQ(""); }} className={cn("flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-sm transition-colors", tab === t.id ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground")}>
              <t.icon className="size-3.5" /> {t.label}
              {sel[t.id].size > 0 && <span className="ref text-primary-text text-xs">{sel[t.id].size}</span>}
            </button>
          ))}
        </div>
        <SearchField value={q} onValueChange={setQ} label={`Search ${tab === "rfis" ? "requests" : tab}`} />
        <ul className="-mx-2 flex max-h-72 min-h-40 flex-col overflow-y-auto">
          {tab === "documents" && !q && <li className="text-muted-foreground px-2 py-8 text-center text-sm">Type to search the data room.</li>}
          {rows.map((r) => {
            const on = sel[tab].has(r.id);
            return (
              <li key={r.id}>
                <button type="button" onClick={() => toggle(r.id, r.label)} aria-pressed={on} className="hover:bg-muted/60 flex w-full items-center gap-3 rounded-md px-2 py-2 text-left text-sm transition-colors">
                  <span className={cn("grid size-4 shrink-0 place-items-center rounded border transition-colors", on ? "bg-primary border-primary text-white" : "border-foreground/25")}>{on && <CheckIcon className="size-3" />}</span>
                  <span className="min-w-0 flex-1 truncate">{r.label}</span>
                  {r.hint && <span className="ref text-muted-foreground text-xs">{r.hint}</span>}
                </button>
              </li>
            );
          })}
          {(tab !== "documents" || q) && rows.length === 0 && <li className="text-muted-foreground px-2 py-8 text-center text-sm">Nothing matches.</li>}
        </ul>
        <DialogFooter className="items-center sm:justify-between">
          <span className="text-muted-foreground text-xs">{total} linked</span>
          <Button className="h-8" disabled={pending} onClick={() => onSave({ document_ids: [...sel.documents.keys()], rfi_ids: [...sel.rfis.keys()], risk_ids: [...sel.risks.keys()] })}>Save links</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
