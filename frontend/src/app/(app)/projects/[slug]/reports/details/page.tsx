"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";

import { EmptyState } from "@/components/nx/empty-state";
import { Checklist } from "@/components/review/checklist";
import { DocumentOptionsProvider } from "@/components/review/document-options";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { reportsBase, useProjectDetails } from "@/lib/reports";

/** The project-level questions the report quotes: who the parties are, the
 * defined terms. Answered once, they fill every section that mentions them. */
export default function ProjectDetailsPage() {
  const { slug } = useParams<{ slug: string }>();
  const qc = useQueryClient();
  const { data, isLoading } = useProjectDetails(slug);
  const save = async (question_id: string, value: unknown, row = "") => {
    await api.put(`${reportsBase(slug)}/details`, { question_id, value, row });
    qc.setQueryData(["report-details", slug], (d: typeof data) => (d ? { ...d, values: { ...d.values, [`${row}:${question_id}`]: value } } : d));
    qc.invalidateQueries({ queryKey: ["report-section", slug] });
  };
  return (
    <DocumentOptionsProvider project={slug}>
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <Link href={`/projects/${slug}/reports`} className="text-muted-foreground hover:text-foreground inline-flex w-fit items-center gap-1.5 text-sm transition-colors">
          <ArrowLeftIcon className="size-3.5" /> Report
        </Link>
        <header className="nx-rise">
          <h2 className="font-heading text-[2rem]/none tracking-[-0.01em]">Project details</h2>
          <p className="text-muted-foreground mt-2 text-sm text-pretty">The facts the report quotes in many places, such as the target company and its defined terms. Answer them once here and every section that mentions them fills in.</p>
        </header>
        {isLoading ? (
          <Skeleton className="h-96 rounded-xl" />
        ) : !data?.sections.length ? (
          <EmptyState scene="list" title="No project details needed" description="The templates in this report don't ask anything about the project as a whole." />
        ) : (
          <div className="bg-card rounded-xl border px-5 py-2 sm:px-7">
            <Checklist sections={data.sections} questions={data.questions} values={data.values} disabled={!data.can_answer} save={save} />
          </div>
        )}
      </div>
    </DocumentOptionsProvider>
  );
}
