"use client";

import { PlusIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { EmptyState } from "@/components/nx/empty-state";
import { ListSkeleton } from "@/components/nx/list-skeleton";
import { SearchField } from "@/components/nx/search-field";
import { CreateProjectDialog } from "@/components/projects/create-project-dialog";
import { ProjectRow } from "@/components/projects/project-row";
import { Button } from "@/components/ui/button";
import { useActiveOrg, useProjects } from "@/lib/queries";
import { cn } from "@/lib/utils";

function ProjectsPageInner() {
  const [search, setSearch] = useState("");
  const [archived, setArchived] = useState(false);
  const [creating, setCreating] = useState(useSearchParams().get("new") === "1");
  const { data: org } = useActiveOrg();
  const { data, isLoading, isFetching } = useProjects({ search, archived });
  const canCreate = org?.role !== "CLIENT" && org?.role !== "VENDOR";

  return (
    <div className="flex flex-col gap-6">
      <header className="nx-rise flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-heading text-[2.4rem]/[0.95] tracking-[-0.01em]">Projects</h1>
          <p className="text-muted-foreground text-sm">Every deal, review and questionnaire your organization runs.</p>
        </div>
        {canCreate && (
          <Button className="h-8 px-3 text-sm" onClick={() => setCreating(true)}>
            <PlusIcon data-icon="inline-start" /> New project
          </Button>
        )}
      </header>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b">
        <div role="tablist" aria-label="Project state" className="flex gap-5">
          {[
            { label: "Active", value: false },
            { label: "Archived", value: true },
          ].map((t) => (
            <button
              key={t.label}
              role="tab"
              aria-selected={archived === t.value}
              onClick={() => setArchived(t.value)}
              className={cn(
                "-mb-px border-b-2 pb-2.5 text-sm transition-colors",
                archived === t.value ? "border-foreground font-medium" : "text-muted-foreground hover:text-foreground border-transparent",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="ml-auto pb-2">
          <SearchField value={search} onValueChange={setSearch} label="Search projects" className="sm:w-64" />
        </div>
      </div>

      {isLoading ? (
        <ListSkeleton rows={5} />
      ) : data?.length ? (
        <ul className={cn("-mx-3 flex flex-col transition-opacity", isFetching && "opacity-70")}>
          {data.map((p, i) => (
            <ProjectRow key={p.id} project={p} index={i} />
          ))}
        </ul>
      ) : (
        <EmptyState
          scene={search ? "search" : "documents"}
          title={search ? "No projects match" : archived ? "Nothing archived" : "No projects yet"}
          description={
            search
              ? `Nothing is called “${search}”. Try another name or clear the search.`
              : archived
                ? "Archived projects stay readable here and can be restored."
                : "Create a project to open its data room and invite your team."
          }
          action={
            search ? (
              <Button variant="outline" className="h-8 px-3 text-sm" onClick={() => setSearch("")}>
                Clear the search
              </Button>
            ) : !archived && canCreate ? (
              <Button className="h-8 px-3 text-sm" onClick={() => setCreating(true)}>
                <PlusIcon data-icon="inline-start" /> New project
              </Button>
            ) : null
          }
        />
      )}

      <CreateProjectDialog open={creating} onOpenChange={setCreating} />
    </div>
  );
}

export default function ProjectsPage() {
  return (
    <Suspense>
      <ProjectsPageInner />
    </Suspense>
  );
}
