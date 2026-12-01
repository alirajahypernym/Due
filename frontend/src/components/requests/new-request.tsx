"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { useState } from "react";
import { toast } from "sonner";

import { DatePicker } from "@/components/date-picker";
import { FormAlert, SubmitButton } from "@/components/form";
import { DialogCancel } from "@/components/nx/dialog-cancel";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import type { RoomItem } from "@/lib/dataroom";
import { type Priority, type Rfi, rfiBase, useRfiCategories, useRfiPeople } from "@/lib/rfi";
import { formErrors } from "@/lib/use-form-error";

import { FieldTrigger, MultiPick, PeopleLine, PrioritySignal } from "./parts";

export function NewRequestDialog({ project, open, onOpenChange, onCreated }: { project: string; open: boolean; onOpenChange: (o: boolean) => void; onCreated: (n: number) => void }) {
  const qc = useQueryClient();
  const blank = { question: "", details: "", assessment_criteria: "", priority: "" as Priority, assignee_ids: [] as string[], audience_team_ids: [] as string[], category_ids: [] as string[], document_ids: [] as string[], due: null as Date | null };
  const [f, setF] = useState(blank);
  const { data: people } = useRfiPeople(project);
  const { data: cats } = useRfiCategories(project);
  const { data: docs } = useQuery({ queryKey: ["reviews", project, "all"], queryFn: () => api.get<{ items: RoomItem[] }>(`/projects/${project}/reviews`), enabled: open });
  const create = useMutation({
    mutationFn: () => api.post<Rfi>(rfiBase(project), { ...f, due_date: f.due ? format(f.due, "yyyy-MM-dd") : null }),
    meta: { silent: true },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["rfis", project] });
      toast.success(`Request #${r.number} raised`);
      setF(blank); // QA M1: the form never keeps the last request's data
      onOpenChange(false);
      onCreated(r.number);
    },
  });
  const { fields, message } = formErrors(create.error);
  const err = message ?? (create.error && !Object.keys(fields).length ? create.error.message : null);
  const catLabel = (cats ?? []).flatMap((c) => [{ id: c.id, name: c.name }, ...c.subcategories.map((s) => ({ id: s.id, name: `${c.name} › ${s.name}` }))]);
  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) { setF(blank); create.reset(); } }}>
      <DialogContent className="max-h-[92svh] gap-0 overflow-hidden p-0 sm:max-w-4xl">
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle className="text-base">New request</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          onSubmit={(e) => { e.preventDefault(); create.mutate(); }}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); create.mutate(); } }}
          className="grid max-h-[calc(92svh-8rem)] overflow-y-auto md:grid-cols-[minmax(0,1fr)_17rem]"
        >
          <div className="flex flex-col gap-4 px-6 py-5">
            <FormAlert message={err} />
            <Textarea autoFocus value={f.question} onChange={(e) => setF({ ...f, question: e.target.value })} placeholder="What do you need from the other side?" aria-label="Request" aria-invalid={!!fields.question} className="font-heading min-h-20 resize-none border-0 bg-transparent p-0 text-[1.6rem]/tight shadow-none focus-visible:ring-0 md:text-[1.6rem]/tight dark:bg-transparent" />
            <Textarea value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} placeholder="Add details, context or the period it covers…" aria-label="Details" className="min-h-20 text-sm md:text-sm" />
            <label className="flex flex-col gap-1.5">
              <span className="text-muted-foreground text-xs">Assessment criteria</span>
              <Textarea value={f.assessment_criteria} onChange={(e) => setF({ ...f, assessment_criteria: e.target.value })} placeholder="What makes an answer acceptable? (optional)" className="min-h-14 text-sm md:text-sm" />
            </label>
          </div>
          <aside className="bg-muted/30 flex flex-col gap-4 border-t px-5 py-5 md:border-t-0 md:border-l">
            <div className="flex flex-col gap-1">
              <span className="text-muted-foreground text-xs">Priority</span>
              <div className="grid grid-cols-2 gap-1">
                {(["HIGH", "MEDIUM", "LOW", ""] as Priority[]).map((p) => (
                  <button key={p || "none"} type="button" aria-pressed={f.priority === p} onClick={() => setF({ ...f, priority: p })} className={`rounded-md border px-2 py-1.5 text-left transition-colors ${f.priority === p ? "border-primary/40 bg-primary/8" : "hover:border-foreground/20"}`}>
                    <PrioritySignal priority={p} withLabel />
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-muted-foreground text-xs">Assignees</span>
              <MultiPick label="Assignees" value={f.assignee_ids} onChange={(v) => setF({ ...f, assignee_ids: v })} options={(people?.people ?? []).map((p) => ({ id: p.id, label: p.name, hint: p.email, avatar: p.name }))} trigger={<FieldTrigger editable><PeopleLine people={(people?.people ?? []).filter((p) => f.assignee_ids.includes(p.id))} empty="Unassigned" /></FieldTrigger>} />
            </div>
            {!!people?.teams.length && (
              <div className="flex flex-col gap-1">
                <span className="text-muted-foreground text-xs">Shown to</span>
                <MultiPick label="Shown to teams" value={f.audience_team_ids} onChange={(v) => setF({ ...f, audience_team_ids: v })} options={people.teams.map((t) => ({ id: t.id, label: t.name }))} trigger={<FieldTrigger editable><span className="text-sm">{f.audience_team_ids.length ? people.teams.filter((t) => f.audience_team_ids.includes(t.id)).map((t) => t.name).join(", ") : "Only your team and assignees"}</span></FieldTrigger>} />
              </div>
            )}
            <div className="flex flex-col gap-1">
              <span className="text-muted-foreground text-xs">Categories</span>
              <MultiPick label="Categories" value={f.category_ids} onChange={(v) => setF({ ...f, category_ids: v })} groups={(cats ?? []).map((c) => ({ label: c.name, options: [{ id: c.id, label: `All of ${c.name}` }, ...c.subcategories.map((s) => ({ id: s.id, label: s.name }))] }))} trigger={<FieldTrigger editable><span className="text-sm">{f.category_ids.length ? catLabel.filter((c) => f.category_ids.includes(c.id)).map((c) => c.name).join(", ") : "None"}</span></FieldTrigger>} />
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-muted-foreground text-xs">Related documents ({f.document_ids.length})</span>
              <MultiPick label="Related documents" value={f.document_ids} onChange={(v) => setF({ ...f, document_ids: v })} options={(docs?.items ?? []).map((d) => ({ id: d.id, label: d.name, hint: d.document_type?.name }))} trigger={<FieldTrigger editable><span className="text-sm">{f.document_ids.length ? (docs?.items ?? []).filter((d) => f.document_ids.includes(d.id)).map((d) => d.name).join(", ") : "None"}</span></FieldTrigger>} />
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-muted-foreground text-xs">Due date</span>
              <DatePicker selected={f.due} onSelect={(d) => setF({ ...f, due: d })} placeholder="No due date" className="h-8 w-full justify-start text-sm" />
            </div>
          </aside>
        </form>
        <DialogFooter className="items-center border-t px-6 py-3">
          <span className="text-muted-foreground mr-auto hidden text-xs md:block">⌘ Enter to raise</span>
          <DialogCancel disabled={create.isPending} />
          <SubmitButton type="button" pending={create.isPending} disabled={!f.question.trim()} className="h-8" onClick={() => create.mutate()}>Raise request</SubmitButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
