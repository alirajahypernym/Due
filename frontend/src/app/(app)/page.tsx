"use client";

import { ArrowRightIcon, PlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { StatusDonut, RiskPanel, TrendChart } from "@/components/dashboard/charts";
import { DashboardFilters, type RangeKey } from "@/components/dashboard/filters";
import { Kpi, MiniRing } from "@/components/dashboard/kpi";
import { Deadlines, Feed, NeedsYou } from "@/components/dashboard/lists";
import { ProjectProgress } from "@/components/dashboard/project-progress";
import { CreateProjectDialog } from "@/components/projects/create-project-dialog";
import { PROJECT_KINDS } from "@/components/projects/kinds";
import { EmptyState } from "@/components/nx/empty-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { sum, useDashboard } from "@/lib/dashboard";
import { useActiveOrg, useMe } from "@/lib/queries";
import type { RfiStatus } from "@/lib/rfi";
import type { ProjectKind } from "@/lib/types";

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return "Working late";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

export default function HomePage() {
  const router = useRouter();
  const { data: me } = useMe();
  const { data: org } = useActiveOrg();
  const [range, setRange] = useState<RangeKey>("12w");
  const [projects, setProjects] = useState<string[]>([]);
  const [focus, setFocus] = useState<RfiStatus | null>(null);
  const [creating, setCreating] = useState<ProjectKind | null>(null);
  const { data, isLoading, isFetching } = useDashboard(range, projects);
  const canCreate = org?.role !== "CLIENT" && org?.role !== "VENDOR";
  const firstName = me?.name.split(" ")[0] ?? "";

  const one = data?.projects.length === 1 ? data.projects[0].slug : null;
  /** A single project drills straight into its page; several drill into the table. */
  const drill = (path: string) => (one ? `/projects/${one}/${path}` : "#progress");
  const pickStatus = (s: RfiStatus) => {
    if (one) return router.push(`/projects/${one}/requests?status=${s}`);
    setFocus(s);
    document.getElementById("progress")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const t = data?.totals;
  const prev = data?.trend.previous ?? {};
  const empty = data && data.all_projects.length === 0;

  return (
    <div className="flex max-w-7xl flex-col gap-8">
      <header className="nx-rise flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-col gap-2">
          <p className="text-muted-foreground text-sm">{new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}</p>
          <h1 className="font-heading text-[2.4rem]/[1.02] tracking-[-0.015em] text-balance md:text-[3.2rem]/[0.98]">
            {greeting()}, {firstName}.
            {t && !empty && <span className="text-muted-foreground"> {t.requests_overdue ? `${t.requests_overdue} overdue, ${t.requests_open} open.` : `${t.requests_open} requests open.`}</span>}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {!empty && <DashboardFilters data={data} projects={projects} onProjects={(v) => { setProjects(v); setFocus(null); }} range={range} onRange={setRange} fetching={isFetching && !isLoading} />}
          {canCreate && (
            <Button className="h-8 px-3 text-sm active:scale-[0.97]" onClick={() => setCreating("MA")}>
              <PlusIcon data-icon="inline-start" /> New project
            </Button>
          )}
        </div>
      </header>

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-40 rounded-xl" />)}
          <Skeleton className="h-80 rounded-xl md:col-span-2 xl:col-span-3" />
          <Skeleton className="h-80 rounded-xl" />
        </div>
      ) : empty ? (
        <EmptyState scene="documents" title="No projects yet" description={canCreate ? "Start one below. Your dashboard fills in as requests, documents and risks arrive." : "When someone adds you to a project, its progress shows up here."} />
      ) : data && t ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi index={0} label="Open requests" value={t.requests_open} href={drill("requests?status=IN_PROGRESS")} spark={data.trend.raised} delta={{ now: sum(data.trend.raised), before: prev.raised ?? 0 }} deltaGood="neutral" sub={<>{sum(data.trend.raised)} raised in the last {data.range.weeks} weeks</>} />
            <Kpi index={1} label="Overdue" value={t.requests_overdue} href={drill("requests")} color="var(--destructive)" sub={t.requests_overdue ? "Past their due date and not approved" : "Everything is on time"}>
              <div className="flex h-9 items-end gap-[2px]" aria-hidden>
                {data.projects.map((p) => (
                  <span key={p.id} title={`${p.name}: ${p.requests_overdue}`} className="flex-1 rounded-[3px] transition-[height] duration-500" style={{ height: `${Math.max(8, t.requests_overdue ? (p.requests_overdue / t.requests_overdue) * 100 : 8)}%`, background: p.requests_overdue ? "var(--destructive)" : "var(--viz-rest)" }} />
                ))}
              </div>
            </Kpi>
            <Kpi index={2} label="Documents reviewed" value={t.reviewed} suffix={`/ ${t.documents}`} href={drill("review?status=TO_REVIEW")} spark={data.trend.reviewed} color="var(--viz-3)" delta={{ now: sum(data.trend.reviewed), before: prev.reviewed ?? 0 }} sub={
              <span className="flex items-center gap-2"><MiniRing value={t.documents ? t.reviewed / t.documents : 0} /> {t.documents ? Math.round((t.reviewed / t.documents) * 100) : 0}% done, {t.in_review} in progress</span>
            } />
            <Kpi index={3} label="Open risks" value={t.risks_open} href={drill("risks?status=OPEN,IN_PROGRESS")} spark={data.trend.risks} color="var(--viz-2)" delta={{ now: sum(data.trend.risks), before: prev.risks ?? 0 }} deltaGood="down" sub={<span className={t.risks_high ? "text-destructive" : undefined}>{t.risks_high} rated high</span>} />
          </div>

          <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr] xl:grid-cols-3">
            <TrendChart data={data} />
            <StatusDonut data={data} onPick={pickStatus} />
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <div className="min-w-0 xl:col-span-2"><ProjectProgress rows={data.projects} focus={focus} onClearFocus={() => setFocus(null)} /></div>
            <RiskPanel data={data} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-[1.4fr_1fr_1fr]">
            <NeedsYou data={data} />
            <Deadlines data={data} />
            <Feed data={data} />
          </div>
        </>
      ) : null}

      {canCreate && (
        <section aria-labelledby="start" className="flex flex-col gap-3">
          <div className="rule-lead flex items-baseline justify-between pb-3">
            <h2 id="start" className="text-base font-medium">Start a project</h2>
            <span className="text-muted-foreground text-xs">Choose what you need to get done</span>
          </div>
          <ol className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
            {PROJECT_KINDS.map((k, i) => (
              <li key={k.kind} className="border-b">
                <button type="button" onClick={() => setCreating(k.kind)} className="group flex w-full items-center gap-4 py-3.5 text-left">
                  <span className="ref text-muted-foreground group-hover:text-primary-text text-xs transition-colors duration-200">{String(i + 1).padStart(2, "0")}</span>
                  <span className="font-heading flex-1 text-[1.3rem]/none transition-transform duration-300 ease-[var(--ease-out)] group-hover:translate-x-1">{k.title}</span>
                  <span className="bg-muted text-muted-foreground group-hover:bg-primary group-hover:text-primary-foreground grid size-7 shrink-0 place-items-center rounded-full transition-[background-color,color,transform] duration-200 group-hover:-rotate-45">
                    <ArrowRightIcon className="size-3.5" />
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}

      <CreateProjectDialog open={creating !== null} onOpenChange={(o) => !o && setCreating(null)} initialKind={creating ?? "MA"} />
    </div>
  );
}
