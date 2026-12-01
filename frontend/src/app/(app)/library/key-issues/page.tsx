"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CopyIcon, MoreHorizontalIcon, PencilIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormAlert, SubmitButton, TextField } from "@/components/form";
import { ChoiceSelect } from "@/components/nx/choice-select";
import { ConfirmDialog } from "@/components/nx/confirm-dialog";
import { DialogCancel } from "@/components/nx/dialog-cancel";
import { ListSkeleton } from "@/components/nx/list-skeleton";
import { SearchField } from "@/components/nx/search-field";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { useActiveOrg } from "@/lib/queries";
import { LEVEL_TONE, type Question } from "@/lib/review";
import { formErrors } from "@/lib/use-form-error";
import { cn } from "@/lib/utils";

type Level = "LOW" | "MEDIUM" | "HIGH";
type Condition = { question_id: string; question: string; answer: string | null };
type K = {
  id: string; title: string; content: string; recommendation_title: string; recommendation: string; risk_rating: Level; system: boolean;
  document_types: string[]; document_type_ids: string[]; conditions: Condition[];
};
type Form = { id?: string; title: string; content: string; recommendation_title: string; recommendation: string; risk_rating: Level; document_type_ids: string[]; conditions: Condition[] };
const BLANK: Form = { title: "", content: "", recommendation_title: "", recommendation: "", risk_rating: "MEDIUM", document_type_ids: [], conditions: [] };
const answerLabel = (a: string | null) => (a === "true" ? "Yes" : a === "false" ? "No" : a);

export default function KeyIssuesPage() {
  const qc = useQueryClient();
  const { data: org } = useActiveOrg();
  const isManager = org?.role === "OWNER" || org?.role === "ADMIN";
  const [q, setQ] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [removing, setRemoving] = useState<K | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ["library", "key-issues", q], queryFn: () => api.get<K[]>(`/library/key-issues${q ? `?q=${encodeURIComponent(q)}` : ""}`), placeholderData: (p) => p });
  const invalidate = () => qc.invalidateQueries({ queryKey: ["library", "key-issues"] });
  const duplicate = useMutation({ mutationFn: (k: K) => api.post(`/library/key-issues/${k.id}/duplicate`), onSuccess: () => { invalidate(); toast.success("Copied to your library"); } });
  const remove = useMutation({ mutationFn: (k: K) => api.delete(`/library/key-issues/${k.id}`), onSuccess: () => { invalidate(); toast.success("Key issue deleted"); setRemoving(null); } });

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <SearchField value={q} onValueChange={setQ} label="Search rules" className="sm:w-64" />
        <span className="text-muted-foreground ml-auto text-sm">{data?.length ?? 0} rules</span>
        {isManager && <Button className="h-8 px-3 text-sm" onClick={() => setForm({ ...BLANK })}><PlusIcon data-icon="inline-start" /> New key issue</Button>}
      </div>
      {isLoading ? (
        <ListSkeleton rows={6} />
      ) : (
        <ul className="flex flex-col divide-y">
          {data?.map((k) => (
            <li key={k.id} className={cn("grid gap-x-8 gap-y-2 py-4", isManager ? "md:grid-cols-[minmax(0,1fr)_20rem_2rem]" : "md:grid-cols-[minmax(0,1fr)_20rem]")}>
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  {k.title.replace(/^\[|\]$/g, "")}{" "}
                  <span className={cn("ml-1 rounded-full px-1.5 py-px text-[0.7rem] font-medium", LEVEL_TONE[k.risk_rating])}>{k.risk_rating.toLowerCase()}</span>
                  {!k.system && <span className="bg-primary/10 text-primary-text ml-1.5 rounded-full px-1.5 py-px text-[0.7rem]">Yours</span>}
                </p>
                <p className="text-muted-foreground mt-1 text-sm text-pretty">{k.content}</p>
                {k.recommendation && (
                  <p className="mt-2 text-sm"><span className="font-medium">{k.recommendation_title}:</span> <span className="text-muted-foreground">{k.recommendation}</span></p>
                )}
              </div>
              <div className="flex flex-col gap-1.5 text-xs">
                <span className="text-muted-foreground">{k.document_types.length ? `Applies to ${k.document_types.join(", ")}` : "Not tied to a document type"}</span>
                {k.conditions.length > 0 && (
                  <ul className="bg-muted/50 flex flex-col gap-1 rounded-md p-2.5">
                    <li className="text-muted-foreground">Suggested when</li>
                    {k.conditions.map((c, i) => (
                      <li key={i} className="text-pretty">
                        {i > 0 && <span className="text-muted-foreground">and </span>}“{c.question}” is <span className="font-medium">{answerLabel(c.answer)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {isManager && (
                <DropdownMenu>
                  <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${k.title}`} />}><MoreHorizontalIcon /></DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-44">
                    {!k.system && <DropdownMenuItem onClick={() => setForm({ id: k.id, title: k.title, content: k.content, recommendation_title: k.recommendation_title, recommendation: k.recommendation, risk_rating: k.risk_rating, document_type_ids: k.document_type_ids, conditions: k.conditions })}><PencilIcon /> Edit</DropdownMenuItem>}
                    <DropdownMenuItem onClick={() => duplicate.mutate(k)}><CopyIcon /> {k.system ? "Copy to your library" : "Duplicate"}</DropdownMenuItem>
                    {!k.system && <DropdownMenuItem variant="destructive" onClick={() => setRemoving(k)}><Trash2Icon /> Delete</DropdownMenuItem>}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </li>
          ))}
        </ul>
      )}
      {form && <KeyIssueDialog form={form} setForm={setForm} onSaved={invalidate} />}
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title="Delete this key issue?"
        description="It stops being suggested. Risks already raised from it stay in their registers."
        confirmLabel="Delete key issue"
        pending={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing)}
      />
    </div>
  );
}

function KeyIssueDialog({ form, setForm, onSaved }: { form: Form; setForm: (f: Form | null) => void; onSaved: () => void }) {
  const types = useQuery({ queryKey: ["library", "document-types"], queryFn: () => api.get<{ id: string; name: string }[]>("/library/document-types"), staleTime: 300_000 });
  const save = useMutation({
    mutationFn: () => {
      const body = { ...form, id: undefined, conditions: form.conditions.map((c) => ({ question_id: c.question_id, answer: c.answer })) };
      return form.id ? api.patch(`/library/key-issues/${form.id}`, body) : api.post("/library/key-issues", body);
    },
    meta: { silent: true },
    onSuccess: () => { onSaved(); toast.success(form.id ? "Key issue saved" : "Key issue added"); setForm(null); },
  });
  const { fields, message } = formErrors(save.error);
  const set = (patch: Partial<Form>) => setForm({ ...form, ...patch });
  const toggleType = (id: string) => set({ document_type_ids: form.document_type_ids.includes(id) ? form.document_type_ids.filter((x) => x !== id) : [...form.document_type_ids, id] });

  return (
    <Dialog open onOpenChange={(o) => !o && setForm(null)}>
      <DialogContent className="gap-5 sm:max-w-2xl">
        <DialogHeader className="gap-1">
          <DialogTitle className="text-lg">{form.id ? "Edit key issue" : "New key issue"}</DialogTitle>
          <DialogDescription className="text-sm">Suggested in a project&apos;s risk register when a reviewed document&apos;s answers match every condition.</DialogDescription>
        </DialogHeader>
        <form noValidate className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto pr-1" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <FormAlert message={message} />
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
            <TextField label="Title" value={form.title} onChange={(e) => set({ title: e.target.value })} error={fields.title} autoFocus />
            <div className="flex flex-col gap-1.5"><span className="text-sm font-medium">Risk rating</span><ChoiceSelect value={form.risk_rating} onValueChange={(v) => set({ risk_rating: v as Level })} options={[{ value: "LOW", label: "Low" }, { value: "MEDIUM", label: "Medium" }, { value: "HIGH", label: "High" }]} label="Risk rating" className="h-9 w-full" /></div>
          </div>
          <label className="flex flex-col gap-1.5"><span className="text-sm font-medium">What the issue is</span><Textarea value={form.content} onChange={(e) => set({ content: e.target.value })} className="min-h-16 text-sm md:text-sm" /></label>
          <div className="grid gap-4 sm:grid-cols-[14rem_minmax(0,1fr)]">
            <TextField label="Recommendation heading" value={form.recommendation_title} onChange={(e) => set({ recommendation_title: e.target.value })} placeholder="e.g. Request consent" />
            <label className="flex flex-col gap-1.5"><span className="text-sm font-medium">Recommendation</span><Textarea value={form.recommendation} onChange={(e) => set({ recommendation: e.target.value })} className="min-h-9 text-sm md:text-sm" /></label>
          </div>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-sm font-medium">Applies to document types <span className="text-muted-foreground font-normal">Leave empty for any</span></legend>
            <div className="grid max-h-36 grid-cols-1 gap-x-4 gap-y-1.5 overflow-y-auto rounded-md border p-2.5 sm:grid-cols-2">
              {(types.data ?? []).map((t) => (
                <label key={t.id} className="flex items-center gap-2 text-sm"><Checkbox aria-label={t.name} checked={form.document_type_ids.includes(t.id)} onCheckedChange={() => toggleType(t.id)} /><span className="truncate">{t.name}</span></label>
              ))}
            </div>
            {fields.document_type_ids && <p className="text-destructive text-xs">{fields.document_type_ids}</p>}
          </fieldset>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-sm font-medium">Suggest when</legend>
            {form.conditions.map((c, i) => (
              <ConditionRow key={i} c={c} onChange={(n) => set({ conditions: form.conditions.map((x, j) => (j === i ? n : x)) })} onRemove={() => set({ conditions: form.conditions.filter((_, j) => j !== i) })} />
            ))}
            {fields.conditions && <p className="text-destructive text-xs">{fields.conditions}</p>}
            <QuestionPicker onPick={(qn) => set({ conditions: [...form.conditions, { question_id: qn.id, question: qn.text, answer: qn.type === "BOOL" ? "true" : qn.choices[0]?.name ?? "" }] })} />
          </fieldset>
          <DialogFooter className="items-center"><DialogCancel disabled={save.isPending} /><SubmitButton pending={save.isPending} disabled={!form.title.trim()} className="h-8">{form.id ? "Save" : "Add key issue"}</SubmitButton></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ConditionRow({ c, onChange, onRemove }: { c: Condition; onChange: (c: Condition) => void; onRemove: () => void }) {
  const { data: q } = useQuery({ queryKey: ["library", "question", c.question_id], queryFn: async () => (await api.get<{ results: Question[] }>(`/library/questions?q=${encodeURIComponent(c.question.slice(0, 80))}&page_size=20`)).results.find((x) => x.id === c.question_id) ?? null, staleTime: 300_000 });
  const options = q?.type === "BOOL" ? [{ value: "true", label: "Yes" }, { value: "false", label: "No" }] : q && q.choices.length ? q.choices.map((x) => ({ value: x.name, label: x.name })) : null;
  return (
    <div className="bg-muted/40 grid items-center gap-2 rounded-md p-2 sm:grid-cols-[minmax(0,1fr)_11rem_2rem]">
      <span className="text-sm text-pretty">“{c.question}” is</span>
      {options ? (
        <ChoiceSelect value={c.answer ?? ""} onValueChange={(v) => onChange({ ...c, answer: v })} options={options} label="Answer" className="h-8 w-full text-sm" />
      ) : (
        <input value={c.answer ?? ""} onChange={(e) => onChange({ ...c, answer: e.target.value })} aria-label="Answer" placeholder="Answer" className="border-input bg-background h-8 rounded-md border px-2.5 text-sm" />
      )}
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove condition" onClick={onRemove}><XIcon /></Button>
    </div>
  );
}

function QuestionPicker({ onPick }: { onPick: (q: Question) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const { data } = useQuery({ queryKey: ["library", "questions", "pick", q], queryFn: () => api.get<{ results: Question[] }>(`/library/questions?scope=DOCUMENT_REVIEW&page_size=12${q ? `&q=${encodeURIComponent(q)}` : ""}`), enabled: open, placeholderData: (p) => p });
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button type="button" variant="ghost" className="text-muted-foreground h-8 w-fit px-2 text-sm" />}><PlusIcon data-icon="inline-start" /> Add a condition</PopoverTrigger>
      <PopoverContent align="start" className="w-96 p-2">
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a review question" aria-label="Find a review question" className="border-input mb-2 h-8 w-full rounded-md border px-2.5 text-sm" />
        <ul className="flex max-h-64 flex-col overflow-y-auto">
          {(data?.results ?? []).filter((x) => x.type !== "COLLECTION").map((x) => (
            <li key={x.id}><button type="button" className="hover:bg-muted w-full rounded px-2 py-1.5 text-left text-sm" onClick={() => { onPick(x); setOpen(false); setQ(""); }}>{x.text}</button></li>
          ))}
          {data && !data.results.length && <li className="text-muted-foreground px-2 py-1.5 text-sm">No questions match.</li>}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
