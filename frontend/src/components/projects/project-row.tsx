"use client";

import { ArchiveIcon } from "lucide-react";
import Link from "next/link";

import { DueRing } from "@/components/nx/due-ring";
import { PersonStack } from "@/components/nx/person-avatar";
import { daysUntil, dueLabel, relativeDay } from "@/lib/format";
import type { Project } from "@/lib/types";
import { cn } from "@/lib/utils";

import { kindMeta } from "./kinds";

/** One project in a list: a grid row that is a single link. */
export function ProjectRow({ project, index = 0 }: { project: Project; index?: number }) {
  const meta = kindMeta(project.kind);
  const days = daysUntil(project.target_date);
  return (
    <li className="nx-rise" style={{ ["--nx-delay" as string]: `${Math.min(index, 8) * 35}ms` }}>
      <Link
        href={`/projects/${project.slug}`}
        className={cn(
          "group grid grid-cols-[2rem_minmax(0,1fr)] items-center gap-x-3 rounded-lg px-3 py-3 transition-colors duration-150",
          "hover:bg-muted md:grid-cols-[2rem_minmax(0,1fr)_9rem_7rem_11rem]",
          "focus-visible:ring-ring/40 outline-none focus-visible:ring-2",
        )}
      >
        {project.cover_url ? (
          // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link from the bucket
          <img src={project.cover_url} alt="" className="size-8 rounded-md object-cover" />
        ) : (
          <span className="bg-primary/[0.07] text-primary-text grid size-8 place-items-center rounded-md">
            <meta.icon className="size-4" />
          </span>
        )}
        <span className="min-w-0">
          <span className="flex items-center gap-2">
            <span className="truncate text-sm font-medium">{project.name}</span>
            {project.is_archived && (
              <span className="text-muted-foreground inline-flex items-center gap-1 rounded-full border px-1.5 text-[0.7rem]">
                <ArchiveIcon className="size-3" /> Archived
              </span>
            )}
          </span>
          <span className="text-muted-foreground block truncate text-sm">
            {project.transaction_type_label} · {meta.title}
          </span>
        </span>
        <span className="hidden items-center gap-2 text-sm md:flex">
          <DueRing daysLeft={days} />
          <span className={cn("truncate", days !== null && days < 0 ? "text-destructive" : "text-muted-foreground")}>
            {dueLabel(project.target_date)}
          </span>
        </span>
        <span className="hidden md:block">
          <PersonStack people={project.people.map((p) => ({ name: p.name, id: p.id }))} max={4} />
        </span>
        <span className="text-muted-foreground hidden truncate text-right text-xs md:block">
          {project.last_visited_at ? `Opened ${relativeDay(project.last_visited_at)}` : `Created ${relativeDay(project.created_at)}`}
        </span>
      </Link>
    </li>
  );
}
