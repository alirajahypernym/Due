"use client";

import { parseISO } from "date-fns";
import { CalendarIcon, InboxIcon, MessageSquareIcon, PaperclipIcon, ShieldAlertIcon } from "lucide-react";

import { PersonStack } from "@/components/nx/person-avatar";
import { daysUntil } from "@/lib/format";
import { PRIORITIES, STATUSES, type Task, type TaskPriority, type TaskStatus } from "@/lib/tasks";
import { cn } from "@/lib/utils";

export function TaskStatusBadge({ status, className }: { status: TaskStatus; className?: string }) {
  const m = STATUSES.find((s) => s.id === status)!;
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap", className)}>
      <span className={cn("size-1.5 rounded-full", m.dot)} />
      {m.label}
    </span>
  );
}

export function PriorityBars({ priority, withLabel }: { priority: TaskPriority; withLabel?: boolean }) {
  const m = PRIORITIES.find((p) => p.id === priority)!;
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs", m.tone)} title={`${m.label} priority`}>
      <span className="flex items-end gap-[2px]" aria-hidden>
        {[1, 2, 3, 4].map((b) => (
          <span key={b} className={cn("w-[3px] rounded-[1px] bg-current", b > m.bars && "opacity-20")} style={{ height: 2 + b * 2.5 }} />
        ))}
      </span>
      {withLabel ? m.label : <span className="sr-only">{m.label} priority</span>}
    </span>
  );
}

export function DueChip({ date, done }: { date: string | null; done?: boolean }) {
  if (!date) return null;
  const days = daysUntil(date);
  const late = !done && days !== null && days < 0;
  const soon = !done && days !== null && days >= 0 && days <= 3;
  const label = parseISO(date).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs tabular-nums", late ? "text-destructive font-medium" : soon ? "text-[oklch(0.55_0.14_65)]" : "text-muted-foreground")}>
      <CalendarIcon className="size-3" />
      {late ? `${label} · late` : label}
    </span>
  );
}

export function LinkCounts({ task }: { task: Task }) {
  const { documents, rfis, risks } = task.links;
  const items = [
    { n: documents, icon: PaperclipIcon, label: "documents" },
    { n: rfis, icon: InboxIcon, label: "requests" },
    { n: risks, icon: ShieldAlertIcon, label: "risks" },
    { n: task.comment_count ?? 0, icon: MessageSquareIcon, label: "comments" },
  ].filter((i) => i.n > 0);
  if (!items.length) return null;
  return (
    <span className="text-muted-foreground flex items-center gap-2.5 text-xs">
      {items.map(({ n, icon: Icon, label }) => (
        <span key={label} className="inline-flex items-center gap-1" title={`${n} ${label}`}>
          <Icon className="size-3" />
          <span className="tabular-nums">{n}</span>
        </span>
      ))}
    </span>
  );
}

export function TaskCardBody({ task }: { task: Task }) {
  return (
    <>
      <span className="flex items-center gap-2">
        <span className="ref text-muted-foreground text-[0.7rem]">#{task.number}</span>
        <PriorityBars priority={task.priority} />
        <span className="ml-auto"><DueChip date={task.due_date} done={task.status === "DONE"} /></span>
      </span>
      <span className={cn("text-[0.8125rem]/snug font-medium text-pretty", task.status === "DONE" && "text-muted-foreground line-through decoration-foreground/25")}>{task.title}</span>
      {(task.assignees.length > 0 || task.links.documents + task.links.rfis + task.links.risks + (task.comment_count ?? 0) > 0) && (
        <span className="flex items-center justify-between gap-2">
          <LinkCounts task={task} />
          {task.assignees.length > 0 && <PersonStack people={task.assignees} max={3} className="ml-auto" />}
        </span>
      )}
    </>
  );
}
