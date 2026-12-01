"use client";

import { ChevronDownIcon } from "lucide-react";
import type { ReactNode } from "react";

import { PersonAvatar } from "@/components/nx/person-avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PRIORITY_META, type Priority, type RfiStatus, STATUS_META } from "@/lib/rfi";
import type { Person } from "@/lib/types";
import { cn } from "@/lib/utils";

export function StatusBadge({ status, className }: { status: RfiStatus; className?: string }) {
  const m = STATUS_META[status];
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap", m.tone, className)}>
      <span className={cn("size-1.5 rounded-full", m.dot, status === "IN_PROGRESS" && "shadow-[0_0_0_3px_oklch(0.5574_0.1777_263.15/0.15)]")} />
      {m.label}
    </span>
  );
}

/** Three bars, filled by priority: readable at a glance without a pill. */
export function PrioritySignal({ priority, withLabel }: { priority: Priority; withLabel?: boolean }) {
  if (!priority) return withLabel ? <span className="text-muted-foreground text-xs">No priority</span> : <span className="text-muted-foreground/50 text-xs">—</span>;
  const m = PRIORITY_META[priority];
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs", m.tone)} title={`${m.label} priority`}>
      <span className="flex items-end gap-[2px]" aria-hidden>
        {[1, 2, 3].map((b) => (
          <span key={b} className={cn("w-[3px] rounded-[1px]", b <= m.bars ? "bg-current" : "bg-current opacity-20")} style={{ height: 3 + b * 3 }} />
        ))}
      </span>
      {withLabel ? m.label : <span className="sr-only">{m.label} priority</span>}
    </span>
  );
}

type Option = { id: string; label: string; hint?: string; avatar?: string };

/** A multi-pick menu that stays open while you pick. */
export function MultiPick({
  label,
  options,
  value,
  onChange,
  trigger,
  disabled,
  groups,
  inline,
}: {
  inline?: boolean;
  label: string;
  options?: Option[];
  groups?: { label: string; options: Option[] }[];
  value: string[];
  onChange: (v: string[]) => void;
  trigger: ReactNode;
  disabled?: boolean;
}) {
  const toggle = (id: string, on: boolean) => onChange(on ? [...value, id] : value.filter((v) => v !== id));
  const item = (o: Option) => (
    <DropdownMenuCheckboxItem key={o.id} checked={value.includes(o.id)} onCheckedChange={(c) => toggle(o.id, !!c)} closeOnClick={false} className="gap-2.5 py-1.5">
      {o.avatar !== undefined && <PersonAvatar name={o.avatar} size="xs" titled={false} />}
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-sm">{o.label}</span>
        {o.hint && <span className="text-muted-foreground truncate text-xs">{o.hint}</span>}
      </span>
    </DropdownMenuCheckboxItem>
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger disabled={disabled} render={<button type="button" aria-label={label} className={inline ? "inline-flex" : "w-full text-left disabled:cursor-default"} />}>
        {trigger}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-72 overflow-y-auto">
        {options?.map(item)}
        {groups?.map((g) => (
          <DropdownMenuGroup key={g.label}>
            <DropdownMenuLabel className="text-muted-foreground text-xs">{g.label}</DropdownMenuLabel>
            {g.options.map(item)}
          </DropdownMenuGroup>
        ))}
        {!options?.length && !groups?.length && <p className="text-muted-foreground p-3 text-sm">Nothing to pick yet.</p>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function PeopleLine({ people, empty }: { people: Person[]; empty: string }) {
  if (!people.length) return <span className="text-muted-foreground text-sm">{empty}</span>;
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {people.map((p) => (
        <span key={p.id} className="bg-muted inline-flex items-center gap-1.5 rounded-full py-0.5 pr-2.5 pl-0.5 text-xs">
          <PersonAvatar name={p.name} size="xs" titled={false} /> {p.name}
        </span>
      ))}
    </span>
  );
}

export function FieldTrigger({ children, editable }: { children: ReactNode; editable: boolean }) {
  return (
    <span className={cn("flex min-h-8 items-center justify-between gap-2 rounded-md px-2 py-1 -mx-2 transition-colors", editable && "hover:bg-muted")}>
      <span className="min-w-0 flex-1">{children}</span>
      {editable && <ChevronDownIcon className="text-muted-foreground size-3.5 shrink-0" />}
    </span>
  );
}

export function GhostButton(props: React.ComponentProps<typeof Button>) {
  return <Button variant="ghost" {...props} className={cn("text-muted-foreground hover:text-foreground h-7 px-2 text-sm", props.className)} />;
}
