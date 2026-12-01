"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Building2Icon, PencilIcon, PlusIcon, Trash2Icon, UserIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/nx/confirm-dialog";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { type Entity, entitiesKey, useEntities } from "@/lib/entities";

import { EntityDialog } from "./entity-dialog";

/** The parties to a project's deal, on its settings page. */
export function EntitiesSection({ project, disabled }: { project: string; disabled?: boolean }) {
  const qc = useQueryClient();
  const { data } = useEntities(project);
  const [editing, setEditing] = useState<Entity | null | undefined>(undefined);
  const [removing, setRemoving] = useState<Entity | null>(null);
  const remove = useMutation({
    mutationFn: (e: Entity) => api.delete(`/projects/${project}/entities/${e.id}`),
    onSuccess: (_r, e) => { qc.invalidateQueries({ queryKey: entitiesKey(project) }); toast.success(`${e.name} removed`); setRemoving(null); },
  });
  const rows = data?.entities ?? [];
  return (
    <div className="flex flex-col gap-3">
      {rows.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {rows.map((e) => (
            <li key={e.id} className="group flex items-center gap-3 px-3 py-2.5">
              {e.kind === "PERSON" ? <UserIcon className="text-muted-foreground size-4 shrink-0" /> : <Building2Icon className="text-muted-foreground size-4 shrink-0" />}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{e.name}{e.title && <span className="text-muted-foreground font-normal"> · {e.title}</span>}</p>
                <p className="text-muted-foreground truncate text-xs">{[e.kind_label, e.acting_role_label, e.abn && `ABN ${e.abn}`, e.company_number && `Company ${e.company_number}`, e.region_label].filter(Boolean).join(" · ")}</p>
              </div>
              {!disabled && (
                <span className="flex opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                  <Button variant="ghost" size="icon-sm" aria-label={`Edit ${e.name}`} onClick={() => setEditing(e)}><PencilIcon /></Button>
                  <Button variant="ghost" size="icon-sm" aria-label={`Remove ${e.name}`} onClick={() => setRemoving(e)}><Trash2Icon /></Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {!rows.length && <p className="text-muted-foreground text-sm">No entities yet. Reviewers can also add them while answering.</p>}
      {!disabled && <Button variant="outline" className="h-8 w-fit text-sm" onClick={() => setEditing(null)}><PlusIcon data-icon="inline-start" /> Add entity</Button>}
      <EntityDialog project={project} entity={editing ?? null} open={editing !== undefined} onOpenChange={(o) => !o && setEditing(undefined)} />
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={`Remove ${removing?.name ?? "this entity"}?`}
        description="Answers that name it show “an entity that was removed”."
        confirmLabel="Remove entity"
        pending={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing)}
      />
    </div>
  );
}
