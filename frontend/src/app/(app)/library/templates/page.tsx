"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRightIcon, CopyIcon, FileStackIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { ChoiceSelect } from "@/components/nx/choice-select";
import { ListSkeleton } from "@/components/nx/list-skeleton";
import { SearchField } from "@/components/nx/search-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { KINDS as BUILDER_KINDS, type TemplateDetail } from "@/lib/builder";
import { useActiveOrg } from "@/lib/queries";
import { cn } from "@/lib/utils";

type T = { id: string; name: string; kind: string; kind_label: string; system: boolean; document_types: string[]; chapters: string[]; pages: number };
const KINDS = [["", "All"], ["REVIEW", "Review summaries"], ["QUESTIONNAIRE", "Questionnaires"], ["RFI_LIST", "RFI lists"], ["DOCUMENT", "Documents"], ["REPORT", "Reports"]] as const;

export default function TemplatesPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { data: org } = useActiveOrg();
  const canEdit = org?.role === "OWNER" || org?.role === "ADMIN";
  const [kind, setKind] = useState("");
  const [source, setSource] = useState<"" | "system" | "mine">("");
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [newKind, setNewKind] = useState("REPORT");
  const { data, isLoading } = useQuery({ queryKey: ["library", "templates"], queryFn: () => api.get<T[]>("/library/templates") });
  const all = (data ?? []).filter((t) => (!source || (source === "system") === t.system) && (!q || t.name.toLowerCase().includes(q.toLowerCase())));
  const rows = all.filter((t) => !kind || t.kind === kind);
  const create = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.post<TemplateDetail>("/library/templates", body),
    onSuccess: (t) => { qc.invalidateQueries({ queryKey: ["library", "templates"] }); router.push(`/library/templates/${t.id}`); },
    onError: (e) => toast.error(e.message),
  });

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <SearchField value={q} onValueChange={setQ} label="Search templates" className="w-full sm:w-64" />
        <div role="radiogroup" aria-label="Source" className="bg-muted flex gap-0.5 rounded-md p-0.5 text-xs">
          {([["", "All"], ["mine", "Yours"], ["system", "Due library"]] as const).map(([v, l]) => (
            <button key={v} type="button" role="radio" aria-checked={source === v} onClick={() => setSource(v)} className={cn("rounded-[5px] px-2.5 py-1 transition-colors", source === v ? "bg-background font-medium shadow-xs" : "text-muted-foreground hover:text-foreground")}>{l}</button>
          ))}
        </div>
        {canEdit && <Button className="ml-auto h-8 text-sm active:scale-[0.97]" onClick={() => setCreating(true)}><PlusIcon data-icon="inline-start" /> New template</Button>}
      </div>
      <div className="flex flex-wrap gap-5 border-b">
        {KINDS.map(([v, l]) => (
          <button key={v} onClick={() => setKind(v)} className={cn("-mb-px border-b-2 pb-2.5 text-sm transition-colors", kind === v ? "border-foreground font-medium" : "text-muted-foreground hover:text-foreground border-transparent")}>
            {l} <span className="text-muted-foreground text-xs">{all.filter((t) => !v || t.kind === v).length}</span>
          </button>
        ))}
      </div>
      {isLoading ? (
        <ListSkeleton rows={8} />
      ) : rows.length === 0 ? (
        <p className="text-muted-foreground py-12 text-center text-sm">No templates match.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((t, i) => (
            <li key={t.id} className="nx-rise group hover-lift bg-card relative flex flex-col gap-3 rounded-lg border p-4 transition-[border-color] hover:border-foreground/15" style={{ ["--nx-delay" as string]: `${Math.min(i, 15) * 20}ms` }}>
              <Link href={`/library/templates/${t.id}`} className="absolute inset-0 rounded-lg focus-visible:ring-2 focus-visible:ring-ring/40 outline-none" aria-label={`Open ${t.name}`} />
              <div className="flex items-start gap-3">
                <span className={cn("grid size-8 shrink-0 place-items-center rounded-md transition-colors", t.system ? "bg-primary/[0.07] text-primary-text" : "bg-[oklch(0.627_0.194_149/0.12)] text-[oklch(0.45_0.14_150)] dark:text-success")}><FileStackIcon className="size-4" /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-pretty">{t.name}</p>
                  <p className="text-muted-foreground text-xs">{t.kind_label} · {t.pages} page{t.pages === 1 ? "" : "s"} · {t.system ? "Due library" : "Yours"}</p>
                </div>
                <ArrowRightIcon className="text-muted-foreground size-4 shrink-0 -translate-x-1 opacity-0 transition-[opacity,transform] duration-200 group-hover:translate-x-0 group-hover:opacity-100" />
              </div>
              {(t.document_types.length > 0 || t.chapters.length > 0) && (
                <p className="text-muted-foreground line-clamp-2 text-xs">
                  {t.document_types.length > 0 && <>Reviews: {t.document_types.join(", ")}</>}
                  {t.chapters.length > 0 && <> · Chapter: {t.chapters.join(", ")}</>}
                </p>
              )}
              {canEdit && (
                <button type="button" onClick={() => create.mutate({ from: t.id })} className="text-muted-foreground hover:text-foreground relative z-10 mt-auto inline-flex w-fit items-center gap-1.5 text-xs opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100">
                  <CopyIcon className="size-3" /> Make a copy
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New template</DialogTitle>
            <DialogDescription>Start from a blank page. To start from Due&apos;s, open one and make a copy.</DialogDescription>
          </DialogHeader>
          <form id="new-template" className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (name.trim()) create.mutate({ name, kind: newKind }); }}>
            <label className="flex flex-col gap-1.5 text-sm font-medium">Name<Input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={255} placeholder="Board report: share sale" /></label>
            <div className="flex flex-col gap-1.5 text-sm font-medium">What it&apos;s for<ChoiceSelect value={newKind} onValueChange={setNewKind} options={BUILDER_KINDS} label="Template kind" /></div>
          </form>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setCreating(false)}>Cancel</Button>
            <Button type="submit" form="new-template" disabled={!name.trim() || create.isPending}>Create and open</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
