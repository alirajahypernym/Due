"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { FormAlert, SubmitButton, TextField } from "@/components/form";
import { ChoiceSelect } from "@/components/nx/choice-select";
import { DialogCancel } from "@/components/nx/dialog-cancel";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { type ActingRole, type Entity, type EntityKind, KIND_OPTIONS, REGION_OPTIONS, ROLE_OPTIONS, type Region, entitiesKey } from "@/lib/entities";
import { formErrors } from "@/lib/use-form-error";

type Form = { name: string; title: string; kind: EntityKind; acting_role: ActingRole; reg_address: string; region: Region; company_number: string; abn: string; arbn: string; trust_name: string; trust_abn: string };
const BLANK: Form = { name: "", title: "", kind: "ORGANIZATION", acting_role: "ACTING_ALONE", reg_address: "", region: "AU", company_number: "", abn: "", arbn: "", trust_name: "", trust_abn: "" };

/** Add or edit one of a project's entities. */
export function EntityDialog({ project, entity, open, onOpenChange, onSaved }: { project: string; entity?: Entity | null; open: boolean; onOpenChange: (o: boolean) => void; onSaved?: (e: Entity) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && <Body project={project} entity={entity} onClose={() => onOpenChange(false)} onSaved={onSaved} />}
    </Dialog>
  );
}

function Body({ project, entity, onClose, onSaved }: { project: string; entity?: Entity | null; onClose: () => void; onSaved?: (e: Entity) => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<Form>(entity ? { ...BLANK, ...Object.fromEntries(Object.keys(BLANK).map((k) => [k, entity[k as keyof Entity] ?? ""])) } as Form : BLANK);
  const save = useMutation({
    mutationFn: () => (entity ? api.patch<Entity>(`/projects/${project}/entities/${entity.id}`, f) : api.post<Entity>(`/projects/${project}/entities`, f)),
    meta: { silent: true },
    onSuccess: (e) => { qc.invalidateQueries({ queryKey: entitiesKey(project) }); toast.success(entity ? "Entity saved" : `${e.name} added`); onSaved?.(e); onClose(); },
  });
  const { fields, message } = formErrors(save.error);
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const org = f.kind === "ORGANIZATION";
  return (
    <DialogContent className="gap-5 sm:max-w-xl">
      <DialogHeader className="gap-1">
        <DialogTitle className="text-lg">{entity ? "Edit entity" : "Add an entity"}</DialogTitle>
        <DialogDescription className="text-sm">A party to this deal. Reviews pick entities by name, and reports can print their details.</DialogDescription>
      </DialogHeader>
      <form noValidate className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <FormAlert message={message} />
        <TextField label="Full legal name" value={f.name} onChange={set("name")} error={fields.name} autoFocus />
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5"><span className="text-sm font-medium">Type</span><ChoiceSelect value={f.kind} onValueChange={(v) => setF({ ...f, kind: v as EntityKind })} options={KIND_OPTIONS} label="Type" className="h-9 w-full" /></div>
          <div className="flex flex-col gap-1.5"><span className="text-sm font-medium">Acting as</span><ChoiceSelect value={f.acting_role} onValueChange={(v) => setF({ ...f, acting_role: v as ActingRole })} options={ROLE_OPTIONS} label="Acting as" className="h-9 w-full" /></div>
          <div className="flex flex-col gap-1.5"><span className="text-sm font-medium">Region</span><ChoiceSelect value={f.region} onValueChange={(v) => setF({ ...f, region: v as Region })} options={REGION_OPTIONS} label="Region" className="h-9 w-full" /></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Title" value={f.title} onChange={set("title")} placeholder={org ? "e.g. Landlord" : "e.g. Director"} />
          <TextField label="Registered address" value={f.reg_address} onChange={set("reg_address")} />
        </div>
        {org && (
          <div className="grid gap-4 sm:grid-cols-3">
            <TextField label="Company number" value={f.company_number} onChange={set("company_number")} />
            {f.region === "AU" && <TextField label="ABN" value={f.abn} onChange={set("abn")} />}
            {f.region === "AU" && <TextField label="ARBN" value={f.arbn} onChange={set("arbn")} />}
          </div>
        )}
        {f.acting_role === "ACTING_AS_TRUSTEE" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Trust name" value={f.trust_name} onChange={set("trust_name")} />
            <TextField label="Trust ABN" value={f.trust_abn} onChange={set("trust_abn")} />
          </div>
        )}
        <DialogFooter className="items-center"><DialogCancel disabled={save.isPending} /><SubmitButton pending={save.isPending} disabled={!f.name.trim()} className="h-8">{entity ? "Save" : "Add entity"}</SubmitButton></DialogFooter>
      </form>
    </DialogContent>
  );
}
