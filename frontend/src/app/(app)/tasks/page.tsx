"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { Kpi } from "@/components/dashboard/kpi";
import { EmptyState } from "@/components/nx/empty-state";
import { ListSkeleton } from "@/components/nx/list-skeleton";
import { PersonStack } from "@/components/nx/person-avatar";
import { DueChip, PriorityBars, TaskStatusBadge } from "@/components/tasks/parts";
import { Button } from "@/components/ui/button";
import { useTaskOverview } from "@/lib/tasks";
import { cn } from "@/lib/utils";

const VIEWS = [
  { id: "open", label: "Open", params: "status=TODO,IN_PROGRESS,IN_REVIEW" },
  { id: "mine", label: "Assigned to me", params: "assignee=me&status=TODO,IN_PROGRESS,IN_REVIEW" },
  { id: "overdue", label: "Overdue", params: "due=overdue" },
  { id: "review", label: "Ready for review", params: "status=IN_REVIEW" },
  { id: "done", label: "Done", params: "status=DONE" },
  { id: "all", label: "Everything", params: "" },
] as const;
const PAGE = 25;

function Overview() {
  const sp = useSearchParams();
  const router = useRouter();
  const view = VIEWS.find((v) => v.id === sp.get("view")) ?? VIEWS[0];
  const [page, setPage] = useState(1);
  const { data, isLoading } = useTaskOverview(view.params);
  const s = data?.stats;
  const rows = data?.results ?? [];
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const shown = rows.slice((page - 1) * PAGE, page * PAGE);
  const go = (id: string) => { setPage(1); router.replace(id === "open" ? "/tasks" : `/tasks?view=${id}`, { scroll: false }); };

  return (
    <div className="flex flex-col gap-8">
      <header className="nx-rise flex flex-col gap-1.5">
        <h1 className="font-heading text-[2.4rem]/[0.95] tracking-[-0.01em]">Tasks</h1>
        <p className="text-muted-foreground text-sm">Everything you can see across your projects, soonest first.</p>
      </header>
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Task figures">
        <Kpi index={0} label="Assigned to you" value={s?.mine ?? 0} sub="Still open" href="/tasks?view=mine" color="var(--viz-1)" />
        <Kpi index={1} label="Overdue" value={s?.overdue ?? 0} sub="Past their due date" href="/tasks?view=overdue" color="var(--viz-4)" />
        <Kpi index={2} label="Due this week" value={s?.due_week ?? 0} sub="In the next 7 days" color="var(--viz-3)" />
        <Kpi index={3} label="Ready for review" value={s?.IN_REVIEW ?? 0} sub={`${s?.DONE ?? 0} done of ${s?.total ?? 0}`} href="/tasks?view=review" color="var(--viz-2)" />
      </section>
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Show">
          {VIEWS.map((v) => (
            <button key={v.id} type="button" role="tab" aria-selected={view.id === v.id} onClick={() => go(v.id)} className={cn("rounded-full px-3 py-1 text-sm transition-colors", view.id === v.id ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
              {v.label}
            </button>
          ))}
        </div>
        {isLoading ? (
          <ListSkeleton rows={6} />
        ) : !rows.length ? (
          <EmptyState scene="clear" title={view.id === "overdue" ? "Nothing is overdue" : view.id === "mine" ? "Nothing on your plate" : "No tasks here"} description="Tasks live inside projects. Open a project's Tasks tab to plan the work." action={<Button variant="outline" className="h-8 px-3 text-sm" nativeButton={false} render={<Link href="/projects" />}>Go to projects</Button>} />
        ) : (
          <>
            <div className="text-muted-foreground hidden grid-cols-[3.5rem_minmax(0,1fr)_11rem_9rem] gap-3 border-b px-3 pb-2 text-xs lg:grid xl:grid-cols-[3.5rem_minmax(0,1fr)_11rem_9rem_4.5rem_7.5rem_5rem]">
              <span>#</span><span>Task</span><span>Project</span><span>Status</span><span className="hidden xl:block">Priority</span><span className="hidden xl:block">Due</span><span className="hidden text-right xl:block">People</span>
            </div>
            <ul className="-mx-0 flex flex-col">
              {shown.map((t) => (
                <li key={t.id}>
                  <Link href={`/projects/${t.project!.slug}/tasks?open=${t.number}`} className="hover:bg-muted/50 grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-3 py-2.5 transition-colors lg:grid-cols-[3.5rem_minmax(0,1fr)_11rem_9rem] xl:grid-cols-[3.5rem_minmax(0,1fr)_11rem_9rem_4.5rem_7.5rem_5rem]">
                    <span className="ref text-muted-foreground text-xs">#{t.number}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{t.title}</span>
                      <span className="text-muted-foreground block truncate text-xs lg:hidden">{t.project!.name}</span>
                    </span>
                    <span className="text-muted-foreground hidden truncate text-sm lg:block">{t.project!.name}</span>
                    <TaskStatusBadge status={t.status} />
                    <span className="hidden xl:block"><PriorityBars priority={t.priority} /></span>
                    <span className="hidden xl:block"><DueChip date={t.due_date} done={t.status === "DONE"} /></span>
                    <span className="hidden justify-end xl:flex">{t.assignees.length > 0 && <PersonStack people={t.assignees} max={3} />}</span>
                  </Link>
                </li>
              ))}
            </ul>
            {pages > 1 && (
              <div className="flex items-center justify-between pt-2 text-sm">
                <span className="text-muted-foreground">{(page - 1) * PAGE + 1}–{Math.min(page * PAGE, rows.length)} of {rows.length}</span>
                <div className="flex gap-1">
                  <Button variant="ghost" className="h-8 px-2.5" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                  <Button variant="ghost" className="h-8 px-2.5" disabled={page === pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}

export default function TasksOverviewPage() {
  return (
    <Suspense>
      <Overview />
    </Suspense>
  );
}
