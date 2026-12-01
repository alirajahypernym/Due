"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { ChevronDownIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { ChoiceSelect } from "@/components/nx/choice-select";
import { ConfirmDialog } from "@/components/nx/confirm-dialog";
import { MultiPick } from "@/components/requests/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { api } from "@/lib/api";
import { KINDS, type TemplateDetail } from "@/lib/builder";

type Opt = { id: string; name: string };

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="text-muted-foreground text-xs/relaxed">{hint}</span>}
    </div>
  );
}

function Picked({ names, empty }: { names: string[]; empty: string }) {
  return (
    <span className="hover:border-foreground/20 flex min-h-9 w-full items-center gap-2 rounded-md border px-3 py-1.5 text-left text-sm transition-colors">
      <span className={names.length ? "flex-1" : "text-muted-foreground flex-1"}>{names.length ? names.join(", ") : empty}</span>
      <ChevronDownIcon className="text-muted-foreground size-3.5 shrink-0" />
    </span>
  );
}

export function TemplateSettings({ open, onOpenChange, template, editable, onSaved, onDeleted }: { open: boolean; onOpenChange: (o: boolean) => void; template: TemplateDetail; editable: boolean; onSaved: (t: TemplateDetail) => void; onDeleted: () => void }) {
  const { data: types } = useQuery({ queryKey: ["library", "document-types"], queryFn: () => api.get<Opt[]>("/library/document-types"), enabled: open });
  const { data: chapters } = useQuery({ queryKey: ["library", "chapters"], queryFn: () => api.get<Opt[]>("/library/chapters"), enabled: open });
  const [kind, setKind] = useState(template.kind);
  const [docTypes, setDocTypes] = useState(template.document_type_ids);
  const [chapterIds, setChapterIds] = useState(template.chapter_ids);
  const [priority, setPriority] = useState(String(template.priority));
  const [deleting, setDeleting] = useState(false);
  useEffect(() => {
    if (open) {
      setKind(template.kind);
      setDocTypes(template.document_type_ids);
      setChapterIds(template.chapter_ids);
      setPriority(String(template.priority));
    }
  }, [open, template]);
  const save = useMutation({
    mutationFn: () => api.patch<TemplateDetail>(`/library/templates/${template.id}`, { kind, document_type_ids: docTypes, chapter_ids: chapterIds, priority: Number(priority) || 0 }),
    onSuccess: (t) => { onSaved(t); toast.success("Settings saved"); onOpenChange(false); },
    onError: (e) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/library/templates/${template.id}`),
    onSuccess: () => { toast.success("Template deleted"); onDeleted(); },
    onError: (e) => toast.error(e.message),
  });
  const typeName = (id: string) => types?.find((t) => t.id === id)?.name ?? "";
  const chapterName = (id: string) => chapters?.find((c) => c.id === id)?.name ?? "";
  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent className="flex w-full flex-col gap-0 sm:max-w-md">
          <SheetHeader className="border-b">
            <SheetTitle>Template settings</SheetTitle>
            <SheetDescription>Where this template is used.</SheetDescription>
          </SheetHeader>
          <fieldset disabled={!editable} className="flex flex-1 flex-col gap-6 overflow-y-auto p-5">
            <Field label="What it's for">
              <ChoiceSelect value={kind} onValueChange={setKind} options={KINDS} label="Template kind" disabled={!editable} />
            </Field>
            <Field label="Reviews these document types" hint="A document of one of these types is reviewed against this template, and the review becomes a report section.">
              <MultiPick label="Document types" value={docTypes} onChange={setDocTypes} disabled={!editable} options={(types ?? []).map((t) => ({ id: t.id, label: t.name }))} trigger={<Picked names={docTypes.map(typeName).filter(Boolean)} empty="None" />} />
            </Field>
            <Field label="Report chapter" hint="Where its sections sit in the report. Without one, the document type decides.">
              <MultiPick label="Chapters" value={chapterIds} onChange={setChapterIds} disabled={!editable} options={(chapters ?? []).map((c) => ({ id: c.id, label: c.name }))} trigger={<Picked names={chapterIds.map(chapterName).filter(Boolean)} empty="Decided by document type" />} />
            </Field>
            <Field label="Priority" hint="When several templates review the same document type, higher priority comes first.">
              <Input type="number" min={-100} max={100} value={priority} onChange={(e) => setPriority(e.target.value)} className="h-9 w-28" />
            </Field>
            {editable && (
              <div className="mt-auto border-t pt-5">
                <Button variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive h-8 px-2 text-sm" onClick={() => setDeleting(true)}>Delete template</Button>
              </div>
            )}
          </fieldset>
          {editable && (
            <SheetFooter className="border-t">
              <Button onClick={() => save.mutate()} disabled={save.isPending}>Save settings</Button>
            </SheetFooter>
          )}
        </SheetContent>
      </Sheet>
      <ConfirmDialog open={deleting} onOpenChange={setDeleting} title={`Delete "${template.name}"?`} description="Projects that use it stop using it. Answers already given stay on their documents." confirmLabel="Delete template" pending={remove.isPending} onConfirm={() => remove.mutate()} />
    </>
  );
}
