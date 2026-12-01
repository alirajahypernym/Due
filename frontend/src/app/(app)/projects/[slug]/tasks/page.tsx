"use client";

import { ArchiveIcon, KanbanSquareIcon, ListIcon, PlusIcon } from "lucide-react";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { EmptyState } from "@/components/nx/empty-state";
import { ListSkeleton } from "@/components/nx/list-skeleton";
import { SearchField } from "@/components/nx/search-field";
import { PersonStack } from "@/components/nx/person-avatar";
import { Board } from "@/components/tasks/board";
import { NewTask } from "@/components/tasks/new-task";
import { DueChip, LinkCounts, PriorityBars, TaskStatusBadge } from "@/components/tasks/parts";
import { TaskSheet } from "@/components/tasks/task-sheet";
import { Button } from "@/components/ui/button";
import { useProject } from "@/lib/queries";
import { PRIORITIES, STATUSES, type TaskPriority, type TaskStatus, useTasks } from "@/lib/tasks";
import { cn } from "@/lib/utils";

function Tasks() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { data: project } = useProject(slug);
  const open = params.get("open") ? Number(params.get("open")) : null;
  const view = params.get("view") === "list" ? "list" : "board";
  const [q, setQ] = useState("");
  const [mine, setMine] = useState(params.get("assignee") === "me");
  const [priority, setPriority] = useState<TaskPriority | "">("");
  const [archived, setArchived] = useState(false);
  const [creating, setCreating] = useState<TaskStatus | null>(null);

  const qp = new URLSearchParams();
  if (q) qp.set("q", q);
  if (mine) qp.set("assignee", "me");
  if (priority) qp.set("priority", priority);
  if (archived) qp.set("archived", "1");
  const params_ = qp.toString();
  const { data, isLoading } = useTasks(slug, params_);
  const tasks = data?.results ?? [];

  const setParam = (k: string, v: string | null) => {
    const sp = new URLSearchParams(params.toString());
    if (v === null) sp.delete(k);
    else sp.set(k, v);
    router.push(`${pathname}${sp.toString() ? `?${sp}` : ""}`, { scroll: false });
  };
  const filtered = q || mine || priority;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <SearchField value={q} onValueChange={setQ} label="Search tasks" className="sm:w-60" />
        <Button variant="ghost" aria-pressed={mine} onClick={() => setMine((m) => !m)} className={cn("h-8 px-2.5 text-sm", mine ? "bg-primary/10 text-primary-text" : "text-muted-foreground")}>Assigned to me</Button>
        <div className="flex items-center gap-0.5" role="group" aria-label="Priority">
          {PRIORITIES.map((p) => (
            <button key={p.id} type="button" aria-pressed={priority === p.id} onClick={() => setPriority((x) => (x === p.id ? "" : p.id))} className={cn("rounded-md px-2 py-1.5 transition-colors", priority === p.id ? "bg-muted" : "hover:bg-muted/60")} title={p.label}>
              <PriorityBars priority={p.id} />
            </button>
          ))}
        </div>
        <Button variant="ghost" aria-pressed={archived} onClick={() => setArchived((a) => !a)} className={cn("h-8 px-2.5 text-sm", archived ? "bg-muted text-foreground" : "text-muted-foreground")}><ArchiveIcon data-icon="inline-start" /> Archived</Button>
        <div className="ml-auto flex items-center gap-2">
          <div className="bg-muted flex rounded-lg p-0.5" role="tablist" aria-label="View">
            {([["board", KanbanSquareIcon, "Board"], ["list", ListIcon, "List"]] as const).map(([id, Icon, label]) => (
              <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => setParam("view", id === "board" ? null : id)} className={cn("flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm transition-colors", view === id ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground")}>
                <Icon className="size-3.5" /> {label}
              </button>
            ))}
          </div>
          {data?.can_create && !archived && <Button className="h-8 px-3 text-sm" onClick={() => setCreating("TODO")} disabled={project?.is_archived}><PlusIcon data-icon="inline-start" /> New task</Button>}
        </div>
      </div>

      {isLoading ? (
        <ListSkeleton rows={5} />
      ) : !tasks.length && !filtered && !archived ? (
        <EmptyState
          scene="clear"
          title="No tasks yet"
          description="Break the deal into tasks: who does what by when. Link the documents, requests and risks each one is about."
          action={data?.can_create ? <Button className="h-8 px-3 text-sm" onClick={() => setCreating("TODO")}><PlusIcon data-icon="inline-start" /> New task</Button> : undefined}
        />
      ) : view === "board" && !archived ? (
        <Board project={slug} tasks={tasks} queryKey={["tasks", slug, params_]} onOpen={(n) => setParam("open", String(n))} onCreate={setCreating} canCreate={!!data?.can_create && !project?.is_archived} />
      ) : !tasks.length ? (
        <EmptyState scene="list" compact title={archived ? "No archived tasks" : "No tasks match"} description={archived ? "Archived tasks keep their number and can be restored." : "Try a different search or filter."} />
      ) : (
        <ul className="-mx-3 flex flex-col">
          {STATUSES.flatMap((s) => tasks.filter((t) => t.status === s.id)).map((t) => (
            <li key={t.id}>
              <button type="button" onClick={() => setParam("open", String(t.number))} className="hover:bg-muted/50 grid w-full grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors lg:grid-cols-[3rem_minmax(0,1fr)_9rem_4.5rem_7.5rem_6rem_5rem]">
                <span className="ref text-muted-foreground text-xs">#{t.number}</span>
                <span className="min-w-0 truncate text-sm font-medium">{t.title}</span>
                <TaskStatusBadge status={t.status} />
                <span className="hidden lg:block"><PriorityBars priority={t.priority} /></span>
                <span className="hidden lg:block"><DueChip date={t.due_date} done={t.status === "DONE"} /></span>
                <span className="hidden lg:block"><LinkCounts task={t} /></span>
                <span className="hidden justify-end lg:flex">{t.assignees.length > 0 && <PersonStack people={t.assignees} max={3} />}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {project && <TaskSheet project={slug} slug={project.slug} number={open} onClose={() => setParam("open", null)} />}
      <NewTask project={slug} status={creating} onClose={() => setCreating(null)} onCreated={(n) => setParam("open", String(n))} />
    </div>
  );
}

export default function TasksPage() {
  return (
    <Suspense>
      <Tasks />
    </Suspense>
  );
}
