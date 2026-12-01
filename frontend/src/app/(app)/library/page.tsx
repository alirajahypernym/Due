"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CopyIcon, MoreHorizontalIcon, PencilIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormAlert, SubmitButton } from "@/components/form";
import { ChoiceSelect } from "@/components/nx/choice-select";
import { DialogCancel } from "@/components/nx/dialog-cancel";
import { EmptyState } from "@/components/nx/empty-state";
import { ListSkeleton } from "@/components/nx/list-skeleton";
import { SearchField } from "@/components/nx/search-field";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/nx/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { useActiveOrg } from "@/lib/queries";
import type { Question } from "@/lib/review";
import { formErrors } from "@/lib/use-form-error";
import { cn } from "@/lib/utils";

const TYPE_LABEL: Record<string, string> = {
  BOOL: "Yes/No", SHORT_TEXT: "Short text", LONG_TEXT: "Long text", NUMBER: "Number", CURRENCY: "Currency", DATE: "Date",
  ADDRESS: "Address", SINGLE_CHOICE: "Single choice", MULTI_CHOICES: "Multiple choice", ENTITY: "Entity", DOCUMENT: "Document", FILE: "File", COLLECTION: "Collection",
};
const SCOPE_LABEL: Record<string, string> = { DOCUMENT_REVIEW: "Document review", PROJECT_DETAILS: "Project details", DEFINED_TERM: "Defined term" };

export default function QuestionBank() {
  const { data: org } = useActiveOrg();
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [scope, setScope] = useState("");
  const [source, setSource] = useState("");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Question | null>(null);
  const [removing, setRemoving] = useState<Question | null>(null);
  const qc = useQueryClient();
  const duplicate = useMutation({
    mutationFn: (x: Question) => api.post<Question>(`/library/questions/${x.id}/duplicate`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["library", "questions"] }); toast.success("Copied to your library"); },
  });
  const remove = useMutation({
    mutationFn: (x: Question) => api.delete(`/library/questions/${x.id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["library", "questions"] }); toast.success("Question deleted"); setRemoving(null); },
  });
  const params = new URLSearchParams({ page: String(page), page_size: "25" });
  if (q) params.set("q", q);
  if (type) params.set("type", type);
  if (scope) params.set("scope", scope);
  if (source) params.set("source", source);
  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["library", "questions", params.toString()],
    queryFn: () => api.get<{ results: Question[]; total: number }>(`/library/questions?${params}`),
    placeholderData: (p) => p,
  });
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / 25));
  const isManager = org?.role === "OWNER" || org?.role === "ADMIN";

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <SearchField value={q} onValueChange={(v) => { setQ(v); setPage(1); }} label="Search questions" className="sm:w-64" />
        <ChoiceSelect size="compact" value={type} onValueChange={(v) => { setType(v); setPage(1); }} options={[{ value: "", label: "Any type" }, ...Object.entries(TYPE_LABEL).map(([value, label]) => ({ value, label }))]} label="Type" className="w-36" />
        <ChoiceSelect size="compact" value={scope} onValueChange={(v) => { setScope(v); setPage(1); }} options={[{ value: "", label: "Anywhere" }, ...Object.entries(SCOPE_LABEL).map(([value, label]) => ({ value, label }))]} label="Asked in" className="w-40" />
        <ChoiceSelect size="compact" value={source} onValueChange={(v) => { setSource(v); setPage(1); }} options={[{ value: "", label: "All sources" }, { value: "system", label: "Due library" }, { value: "mine", label: "Your organization" }]} label="Source" className="w-40" />
        <span className="text-muted-foreground ml-auto text-sm">{data?.total ?? 0} questions</span>
        {isManager && (
          <Button className="h-8 px-3 text-sm" onClick={() => setCreating(true)}>
            <PlusIcon data-icon="inline-start" /> New question
          </Button>
        )}
      </div>
      {isLoading ? (
        <ListSkeleton rows={8} />
      ) : !data?.results.length ? (
        <EmptyState scene="search" title="No questions match" description="Try other words or clear the filters." />
      ) : (
        <ul className={cn("-mx-3 flex flex-col transition-opacity", isFetching && "opacity-70")}>
          {data.results.map((x) => (
            <li key={x.id} className={cn("hover:bg-muted/60 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4 rounded-lg px-3 py-3 transition-colors", isManager ? "md:grid-cols-[minmax(0,1fr)_8rem_9rem_6rem_2rem]" : "md:grid-cols-[minmax(0,1fr)_8rem_9rem_6rem]")}>
              <div className="min-w-0">
                <p className="text-sm font-medium text-pretty">{x.text}</p>
                {x.description && <p className="text-muted-foreground mt-0.5 line-clamp-2 text-sm">{x.description}</p>}
                {x.choices.length > 0 && <p className="text-muted-foreground mt-1 truncate text-xs">{x.choices.map((c) => c.name).join(" · ")}</p>}
              </div>
              <span className="text-sm">{TYPE_LABEL[x.type]}</span>
              <span className="text-muted-foreground hidden text-sm md:block">{SCOPE_LABEL[x.scope]}</span>
              <span className="hidden md:block">
                <span className={cn("rounded-full px-2 py-0.5 text-xs", x.system ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary-text")}>{x.system ? "Due" : "Yours"}</span>
              </span>
              {isManager && (
                <DropdownMenu>
                  <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${x.text.slice(0, 40)}`} />}><MoreHorizontalIcon /></DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-44">
                    {!x.system && <DropdownMenuItem onClick={() => setEditing(x)}><PencilIcon /> Edit</DropdownMenuItem>}
                    <DropdownMenuItem onClick={() => duplicate.mutate(x)}><CopyIcon /> {x.system ? "Copy to your library" : "Duplicate"}</DropdownMenuItem>
                    {!x.system && <DropdownMenuItem variant="destructive" onClick={() => setRemoving(x)}><Trash2Icon /> Delete</DropdownMenuItem>}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="text-muted-foreground flex items-center justify-end gap-3 text-sm">
        <span>Page {page} of {pages}</span>
        <Button variant="outline" className="h-7 px-2.5 text-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
        <Button variant="outline" className="h-7 px-2.5 text-sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
      </div>
      <QuestionDialog open={creating} onOpenChange={setCreating} />
      {editing && <QuestionDialog open editing={editing} onOpenChange={(o) => !o && setEditing(null)} />}
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title="Delete this question?"
        description="Templates that use it stop asking it. Answers already given are kept."
        confirmLabel="Delete question"
        pending={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing)}
      />
    </div>
  );
}

function QuestionDialog({ open, onOpenChange, editing }: { open: boolean; onOpenChange: (o: boolean) => void; editing?: Question }) {
  const qc = useQueryClient();
  const [form, setForm] = useState(editing ? { text: editing.text, description: editing.description, type: editing.type, scope: editing.scope } : { text: "", description: "", type: "BOOL", scope: "DOCUMENT_REVIEW" });
  const [choices, setChoices] = useState<string[]>(editing?.choices.length ? editing.choices.map((c) => c.name) : ["", ""]);
  const isChoice = form.type === "SINGLE_CHOICE" || form.type === "MULTI_CHOICES";
  const create = useMutation({
    mutationFn: () => editing
      ? api.patch(`/library/questions/${editing.id}`, { text: form.text, description: form.description, scope: form.scope, ...(isChoice ? { choices } : {}) })
      : api.post("/library/questions", { ...form, choices: isChoice ? choices : [] }),
    meta: { silent: true },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["library", "questions"] });
      toast.success(editing ? "Question saved" : "Question added to your library");
      onOpenChange(false);
      setForm({ text: "", description: "", type: "BOOL", scope: "DOCUMENT_REVIEW" });
      setChoices(["", ""]);
    },
  });
  const { fields, message } = formErrors(create.error);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-5 sm:max-w-lg">
        <DialogHeader className="gap-1">
          <DialogTitle className="text-lg">{editing ? "Edit question" : "New question"}</DialogTitle>
          <DialogDescription className="text-sm">{editing ? "Answers already given keep their place; options you keep keep their answers." : "It joins your organization\u2019s library and can be used in your templates."}</DialogDescription>
        </DialogHeader>
        <form noValidate className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
          <FormAlert message={message} />
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Question</span>
            <Textarea autoFocus value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} className="min-h-16 text-sm md:text-sm" aria-invalid={!!fields.text} />
            {fields.text && <span className="text-destructive text-xs">{fields.text}</span>}
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Guidance <span className="text-muted-foreground font-normal">Optional</span></span>
            <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="min-h-12 text-sm md:text-sm" />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Answer type</span>
              <ChoiceSelect disabled={!!editing} value={form.type} onValueChange={(v) => setForm({ ...form, type: v })} options={Object.entries(TYPE_LABEL).filter(([v]) => v !== "COLLECTION").map(([value, label]) => ({ value, label }))} label="Answer type" className="h-9 w-full" />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Asked in</span>
              <ChoiceSelect value={form.scope} onValueChange={(v) => setForm({ ...form, scope: v })} options={Object.entries(SCOPE_LABEL).map(([value, label]) => ({ value, label }))} label="Asked in" className="h-9 w-full" />
            </div>
          </div>
          {isChoice && (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">Options</span>
              {choices.map((c, i) => (
                <div key={i} className="flex gap-1.5">
                  <input value={c} onChange={(e) => setChoices((all) => all.map((x, j) => (j === i ? e.target.value : x)))} placeholder={`Option ${i + 1}`} className="border-input bg-input/20 focus-visible:border-ring focus-visible:ring-ring/30 h-9 flex-1 rounded-md border px-3 text-sm outline-none focus-visible:ring-2" />
                  <Button type="button" variant="ghost" size="icon" aria-label="Remove option" disabled={choices.length <= 2} onClick={() => setChoices((all) => all.filter((_, j) => j !== i))}><XIcon /></Button>
                </div>
              ))}
              {fields.choices && <span className="text-destructive text-xs">{fields.choices}</span>}
              <Button type="button" variant="ghost" className="text-muted-foreground h-7 w-fit px-2 text-sm" onClick={() => setChoices((a) => [...a, ""])}><PlusIcon data-icon="inline-start" /> Add option</Button>
            </div>
          )}
          <DialogFooter className="items-center">
            <DialogCancel disabled={create.isPending} />
            <SubmitButton pending={create.isPending} disabled={!form.text.trim()} className="h-8">{editing ? "Save" : "Add question"}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
