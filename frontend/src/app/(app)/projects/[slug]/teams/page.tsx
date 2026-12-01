"use client";

import { PlusIcon, ShieldCheckIcon } from "lucide-react";
import { useParams } from "next/navigation";
import { useState } from "react";

import { ListSkeleton } from "@/components/nx/list-skeleton";
import { PersonStack } from "@/components/nx/person-avatar";
import { TeamDialog } from "@/components/teams/team-dialog";
import { Button } from "@/components/ui/button";
import { useProject, useTeams } from "@/lib/queries";
import type { Team } from "@/lib/types";

const SIDE_LABEL = { SELL: "Sell-side", BUY: "Buy-side", NEUTRAL: "Neutral" } as const;

export default function TeamsPage() {
  const { slug } = useParams<{ slug: string }>();
  const { data: project } = useProject(slug);
  const { data: teams, isLoading } = useTeams(slug);
  const [open, setOpen] = useState<{ team: Team | null } | null>(null);
  const canManage = !!project?.access?.flags.includes("manageAllTeams") && !project?.is_archived;

  return (
    <div className="flex max-w-6xl flex-col gap-5">
      <div className="rule-lead flex items-baseline justify-between pb-3">
        <h2 className="text-base font-medium">Teams</h2>
        {canManage && (
          <Button className="h-8 px-3 text-sm" onClick={() => setOpen({ team: null })}>
            <PlusIcon data-icon="inline-start" /> New team
          </Button>
        )}
      </div>
      {isLoading ? (
        <ListSkeleton rows={3} />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {teams?.map((t, i) => (
            <li key={t.id} className="nx-rise" style={{ ["--nx-delay" as string]: `${i * 40}ms` }}>
              <button
                type="button"
                onClick={() => setOpen({ team: t })}
                className="hover:border-foreground/20 flex h-full w-full flex-col gap-4 rounded-lg border p-4 text-left transition-[border-color,transform,box-shadow] duration-200 ease-[var(--ease-out)] hover:-translate-y-px hover:shadow-[0_6px_18px_-10px_oklch(0.2_0.03_265/0.25)] active:translate-y-0"
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="flex flex-col gap-0.5">
                    <span className="flex items-center gap-1.5 text-sm font-medium">
                      {t.is_managers && <ShieldCheckIcon className="text-primary-text size-3.5" />}
                      {t.name}
                    </span>
                    <span className="text-muted-foreground text-xs">
                      {SIDE_LABEL[t.side]} · {t.is_managers ? "Full access" : `${t.flags.length} permission${t.flags.length === 1 ? "" : "s"}`}
                    </span>
                  </span>
                </span>
                <span className="mt-auto flex items-center justify-between">
                  {t.members.length ? (
                    <PersonStack people={t.members.map((m) => ({ name: m.name, id: m.id }))} max={5} />
                  ) : (
                    <span className="text-muted-foreground text-sm">No one yet</span>
                  )}
                  <span className="text-muted-foreground text-xs">
                    {t.members.length} {t.members.length === 1 ? "person" : "people"}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && project && (
        <TeamDialog
          key={open.team?.id ?? "new"}
          projectKey={slug}
          team={open.team ? (teams?.find((t) => t.id === open.team!.id) ?? open.team) : null}
          open
          onOpenChange={(o) => !o && setOpen(null)}
          canManage={canManage}
        />
      )}
    </div>
  );
}
