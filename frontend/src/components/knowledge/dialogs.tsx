"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { DatePicker } from "@/components/date-picker";
import { FormAlert, SubmitButton, TextField } from "@/components/form";
import { ChoiceSelect } from "@/components/nx/choice-select";
import { DialogCancel } from "@/components/nx/dialog-cancel";
import { FieldTrigger, MultiPick, PeopleLine } from "@/components/requests/parts";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { KIND_META, type Kind, type KnowledgeSetDetail, useAttachable, useOwners } from "@/lib/knowledge";
import { formErrors } from "@/lib/use-form-error";

/** Create a set, or edit one's details (name, description, owners, review date). */
export function SetForm({ kind, set, open, onOpenChange }: { kind: Kind; set?: KnowledgeSetDetail; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const router = useRouter();
  const { data: people } = useOwners();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [review, setReview] = useState<Date | null>(null);
  const [owners, setOwners] = useState<string[]>([]);
  useEffect(() => {
    if (!open) return;
    setName(set?.name ?? "");
    setDescription(set?.description ?? "");
    setReview(set?.review_date ? parseISO(set.review_date) : null);
    setOwners(set?.owners.map((o) => o.id) ?? []);
  }, [open, set]);
  const save = useMutation({
    mutationFn: () => {
      const body = { name, description, review_date: review ? format(review, "yyyy-MM-dd") : null, ...(set || owners.length ? { owner_ids: owners } : {}) };
      return set ? api.patch<KnowledgeSetDetail>(`/knowledge/${kind}/${set.id}`, body) : api.post<KnowledgeSetDetail>(`/knowledge/${kind}`, body);
    },
    meta: { silent: true },
    onSuccess: (s) => {
      qc.invalidateQueries({ queryKey: ["knowledge", kind] });
      onOpenChange(false);
      if (!set) router.push(`/knowledge/${kind}/${s.id}`);
      else toast.success("Saved");
    },
  });
  const { fields, message } = formErrors(save.error);
  const one = KIND_META[kind].one;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-5 sm:max-w-lg">
        <DialogHeader className="gap-1">
          <DialogTitle className="text-lg">{set ? `Edit ${one}` : `New ${one}`}</DialogTitle>
          <DialogDescription className="text-sm">{KIND_META[kind].blurb}</DialogDescription>
        </DialogHeader>
        <form noValidate className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <FormAlert message={fields.name ? null : message} />
          <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} error={fields.name} autoFocus placeholder={kind === "document-sets" ? "Standard company policies" : "Modern slavery SAQ"} />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="set-desc" className="text-sm font-medium">Description <span className="text-muted-foreground font-normal">(optional)</span></label>
            <Textarea id="set-desc" value={description} onChange={(e) => setDescription(e.target.value)} className="min-h-16 text-sm md:text-sm" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Next review</span>
              <DatePicker selected={review} onSelect={setReview} placeholder="No review date" className="h-9 w-full justify-start text-sm" />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Owners</span>
              <div className="rounded-md border px-3 py-0.5">
                <MultiPick label="Owners" value={owners} onChange={setOwners} options={(people ?? []).map((p) => ({ id: p.id, label: p.name, hint: p.email, avatar: p.name }))} trigger={<FieldTrigger editable><PeopleLine people={(people ?? []).filter((p) => owners.includes(p.id))} empty={set ? "Nobody" : "You"} /></FieldTrigger>} />
              </div>
            </div>
          </div>
          <DialogFooter className="items-center"><DialogCancel disabled={save.isPending} /><SubmitButton pending={save.isPending} disabled={!name.trim()} className="h-8">{set ? "Save" : `Create ${one}`}</SubmitButton></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Attach a set to a project: copy files into its data room, or raise its questions as requests. */
export function AttachDialog({ kind, set, open, onOpenChange }: { kind: Kind; set: KnowledgeSetDetail; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const router = useRouter();
  const { data: projects } = useAttachable();
  const { data: vendors } = useQuery({ queryKey: ["vendors", ""], queryFn: () => api.get<{ id: string; name: string }[]>("/vendors"), enabled: open && kind === "questionnaire-sets" });
  const [project, setProject] = useState("");
  const [vendor, setVendor] = useState("");
  const linked = new Set(set.links.map((l) => l.project.id));
  const eligible = (projects ?? []).filter((p) => (kind === "document-sets" ? p.documents && !linked.has(p.id) : p.requests));
  useEffect(() => { if (open) { setProject(""); setVendor(""); attach.reset(); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { attach.reset(); }, [project, vendor]); // eslint-disable-line react-hooks/exhaustive-deps
  const attach = useMutation({
    mutationFn: (again: boolean = false) => api.post<{ copied?: number; created?: number; unmatched_categories?: string[]; project?: { slug: string } }>(`/knowledge/${kind}/${set.id}/attach`, { project_id: project, ...(vendor ? { vendor_id: vendor } : {}), ...(again ? { again: true } : {}) }),
    meta: { silent: true },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["knowledge", kind] });
      onOpenChange(false);
      const p = eligible.find((x) => x.id === project)!;
      if (kind === "document-sets") toast.success(`Copied ${r.copied} file${r.copied === 1 ? "" : "s"} into ${p.name}`, { action: { label: "Open data room", onClick: () => router.push(`/projects/${p.slug}/data-room`) } });
      else toast.success(`Raised ${r.created} requests in ${p.name}`, { description: r.unmatched_categories?.length ? `No matching category for: ${r.unmatched_categories.join(", ")}` : undefined, action: { label: "Open requests", onClick: () => router.push(`/projects/${p.slug}/requests`) } });
    },
  });
  const { message, code } = formErrors(attach.error);
  const repeat = code === "already_sent";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-5 sm:max-w-md">
        <DialogHeader className="gap-1">
          <DialogTitle className="text-lg">Attach to a project</DialogTitle>
          <DialogDescription className="text-sm">
            {kind === "document-sets"
              ? `Copies the ${set.files?.length ?? 0} current files into a “${set.name}” folder in the project's data room. Nothing is uploaded again.`
              : `Raises ${set.questions?.length ?? 0} requests in the project, optionally sent to one vendor.`}
          </DialogDescription>
        </DialogHeader>
        <FormAlert message={message} />
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Project</span>
          <ChoiceSelect value={project} onValueChange={setProject} label="Project" className="h-9 w-full" options={[{ value: "", label: eligible.length ? "Choose a project" : "No project you can attach to" }, ...eligible.map((p) => ({ value: p.id, label: p.name }))]} />
        </div>
        {kind === "questionnaire-sets" && (
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Send to vendor <span className="text-muted-foreground font-normal">(optional)</span></span>
            <ChoiceSelect value={vendor} onValueChange={setVendor} label="Vendor" className="h-9 w-full" options={[{ value: "", label: "No vendor" }, ...(vendors ?? []).map((v) => ({ value: v.id, label: v.name }))]} />
          </div>
        )}
        <DialogFooter className="items-center"><DialogCancel disabled={attach.isPending} /><SubmitButton pending={attach.isPending} disabled={!project} className="h-8" onClick={() => attach.mutate(repeat)}>{repeat ? "Send again" : "Attach"}</SubmitButton></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
