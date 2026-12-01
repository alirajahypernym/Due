"use client";

import { Building2Icon, CheckIcon, PlusIcon, UserIcon, XIcon } from "lucide-react";
import { useParams } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useEntities } from "@/lib/entities";
import { cn } from "@/lib/utils";

import { EntityDialog } from "./entity-dialog";

/** The answer to an ENTITY question: one or more of the project's entities. */
export function EntityPicker({ value, disabled, onChange }: { value: unknown; disabled: boolean; onChange: (ids: string[] | null) => void }) {
  const { slug } = useParams<{ slug: string }>();
  const { data } = useEntities(slug);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const ids = Array.isArray(value) ? (value as string[]) : [];
  const legacyText = typeof value === "string" && value ? value : null;
  const byId = new Map((data?.entities ?? []).map((e) => [e.id, e]));
  const set = (next: string[]) => onChange(next.length ? next : null);
  const toggle = (id: string) => set(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {legacyText && !ids.length && <span className="text-muted-foreground text-sm">Written as “{legacyText}”. Choose the entity instead.</span>}
      {ids.map((id) => {
        const e = byId.get(id);
        return (
          <span key={id} className="bg-muted inline-flex items-center gap-1.5 rounded-full py-0.5 pr-1 pl-2.5 text-sm">
            {e?.kind === "PERSON" ? <UserIcon className="size-3" /> : <Building2Icon className="size-3" />}
            {e?.name ?? "Removed entity"}
            {!disabled && <button type="button" aria-label={`Remove ${e?.name ?? "entity"}`} onClick={() => toggle(id)} className="hover:bg-background rounded-full p-0.5"><XIcon className="size-3" /></button>}
          </span>
        );
      })}
      {!disabled && (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger render={<Button type="button" variant="outline" className="h-7 rounded-full px-2.5 text-xs" />}><PlusIcon data-icon="inline-start" /> {ids.length ? "Add" : "Choose entities"}</PopoverTrigger>
          <PopoverContent align="start" className="w-72 p-1.5">
            <ul className="flex max-h-60 flex-col overflow-y-auto">
              {(data?.entities ?? []).map((e) => (
                <li key={e.id}>
                  <button type="button" onClick={() => toggle(e.id)} className="hover:bg-muted flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm">
                    <CheckIcon className={cn("size-3.5 shrink-0", ids.includes(e.id) ? "opacity-100" : "opacity-0")} />
                    <span className="min-w-0 flex-1 truncate">{e.name}</span>
                    <span className="text-muted-foreground text-xs">{e.kind_label}</span>
                  </button>
                </li>
              ))}
              {data && !data.entities.length && <li className="text-muted-foreground px-2 py-1.5 text-sm">No entities in this project yet.</li>}
            </ul>
            <Button type="button" variant="ghost" className="mt-1 h-8 w-full justify-start text-sm" onClick={() => { setOpen(false); setAdding(true); }}><PlusIcon data-icon="inline-start" /> Add an entity</Button>
          </PopoverContent>
        </Popover>
      )}
      <EntityDialog project={slug} open={adding} onOpenChange={setAdding} onSaved={(e) => set([...ids, e.id])} />
    </div>
  );
}
