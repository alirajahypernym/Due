"use client";

import { ChevronDownIcon, LayersIcon } from "lucide-react";

import { MultiPick } from "@/components/requests/parts";
import type { Dashboard } from "@/lib/dashboard";

import { Segmented } from "./chart-card";

export type RangeKey = "4w" | "12w" | "26w";

export function DashboardFilters({ data, projects, onProjects, range, onRange, fetching }: { data?: Dashboard; projects: string[]; onProjects: (v: string[]) => void; range: RangeKey; onRange: (r: RangeKey) => void; fetching: boolean }) {
  const all = data?.all_projects ?? [];
  const label = projects.length === 0 ? "All projects" : projects.length === 1 ? (all.find((p) => p.id === projects[0])?.name ?? "1 project") : `${projects.length} projects`;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <MultiPick inline label="Filter by project" value={projects} onChange={onProjects} options={all.map((p) => ({ id: p.id, label: p.name }))} trigger={
        <span className="bg-card hover:border-foreground/20 inline-flex h-8 items-center gap-2 rounded-md border px-2.5 text-sm transition-colors">
          <LayersIcon className="text-muted-foreground size-3.5" />
          <span className="max-w-48 truncate">{label}</span>
          <ChevronDownIcon className="text-muted-foreground size-3.5" />
        </span>
      } />
      {projects.length > 0 && (
        <button type="button" onClick={() => onProjects([])} className="text-muted-foreground hover:text-foreground text-xs underline-offset-4 hover:underline">Clear</button>
      )}
      <Segmented label="Time range" value={range} onChange={onRange} options={[{ value: "4w", label: "4 weeks" }, { value: "12w", label: "12 weeks" }, { value: "26w", label: "6 months" }]} />
      <span aria-live="polite" className="text-muted-foreground flex items-center gap-1.5 text-xs">
        <span className={`size-1.5 rounded-full transition-colors ${fetching ? "bg-primary animate-pulse" : "bg-[oklch(0.627_0.194_149)]"}`} />
        {fetching ? "Updating" : "Live"}
      </span>
    </div>
  );
}
