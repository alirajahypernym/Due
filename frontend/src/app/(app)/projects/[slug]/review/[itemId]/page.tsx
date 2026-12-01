"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, CheckCircle2Icon, RotateCcwIcon, ShieldAlertIcon } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { toast } from "sonner";

import { Checklist } from "@/components/review/checklist";
import { DocumentOptionsProvider } from "@/components/review/document-options";
import { DocumentPane } from "@/components/review/document-pane";
import { EmptyState } from "@/components/nx/empty-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { type ReviewData, STATUS_LABEL, STATUS_TONE, type Suggestion, useReview } from "@/lib/review";
import { cn } from "@/lib/utils";


export default function ReviewPage() {
  const { slug, itemId } = useParams<{ slug: string; itemId: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const { data, error, isLoading } = useReview(slug, itemId);
  const key = ["review", slug, itemId];

  const save = useCallback(
    async (questionId: string, value: unknown, row = "") => {
      const prev = qc.getQueryData<ReviewData>(key);
      qc.setQueryData<ReviewData>(key, (d) => (d ? { ...d, values: { ...d.values, [`${row}:${questionId}`]: value }, item: { ...d.item, review_status: d.item.review_status === "TO_REVIEW" ? "IN_PROGRESS" : d.item.review_status } } : d));
      try {
        await api.put(`/projects/${slug}/reviews/${itemId}`, { question_id: questionId, row, value });
      } catch (e) {
        qc.setQueryData(key, prev);
        throw e;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [qc, slug, itemId],
  );

  const [found, setFound] = useState<Suggestion[] | null>(null);
  const complete = useMutation({
    mutationFn: (reopen: boolean) => api.post<{ review_status: string; suggestions: Suggestion[] }>(`/projects/${slug}/reviews/${itemId}`, reopen ? { reopen: true } : {}),
    onSuccess: (r, reopen) => {
      qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ["reviews", slug] });
      if (reopen) return toast.success("Review reopened");
      const mine = r.suggestions.filter((s) => s.item.id === itemId);
      setFound(mine);
      toast.success("Review complete", {
        description: mine.length ? `${mine.length} risk${mine.length === 1 ? "" : "s"} suggested for the register.` : "No risks were triggered by the answers.",
        action: mine.length ? { label: "Open register", onClick: () => router.push(`/projects/${slug}/risks`) } : undefined,
      });
    },
  });

  if (error) return <EmptyState scene="lost" title="This document can't be reviewed" description={error.message} action={<Button variant="outline" className="h-8 px-3 text-sm" nativeButton={false} render={<Link href={`/projects/${slug}/review`} />}>All reviews</Button>} />;
  if (isLoading || !data) return <div className="grid gap-4 lg:grid-cols-2"><Skeleton className="h-[70svh]" /><Skeleton className="h-[70svh]" /></div>;

  const status = data.item.review_status;
  return (
    <DocumentOptionsProvider project={slug}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="ghost" nativeButton={false} render={<Link href={`/projects/${slug}/review`} />} className="text-muted-foreground hover:text-foreground h-7 px-2 text-sm">
            <ArrowLeftIcon data-icon="inline-start" /> Reviews
          </Button>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-medium">{data.item.name}</h2>
            <p className="text-muted-foreground truncate text-xs">{data.item.document_type?.name ?? "No document type: using the general checklist"}</p>
          </div>
          <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", STATUS_TONE[status])}>{STATUS_LABEL[status]}</span>
          {data.can_complete &&
            (status === "REVIEWED" ? (
              <Button variant="outline" className="h-8 px-3 text-sm" disabled={complete.isPending} onClick={() => complete.mutate(true)}>
                <RotateCcwIcon data-icon="inline-start" /> Reopen
              </Button>
            ) : (
              <Button className="h-8 px-3 text-sm" disabled={complete.isPending} onClick={() => complete.mutate(false)}>
                <CheckCircle2Icon data-icon="inline-start" /> Complete review
              </Button>
            ))}
        </div>

        {found && found.length > 0 && (
          <div className="nx-rise border-warning/30 bg-warning/[0.06] flex items-start gap-3 rounded-lg border px-4 py-3">
            <ShieldAlertIcon className="text-warning mt-0.5 size-4 shrink-0" />
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-medium">The answers point to {found.length} risk{found.length === 1 ? "" : "s"}</p>
              <ul className="text-muted-foreground mt-1 list-disc pl-4">
                {found.slice(0, 4).map((s) => <li key={s.key_issue.id}>{s.key_issue.title.replace(/^\[|\]$/g, "")}</li>)}
              </ul>
            </div>
            <Button variant="outline" className="h-7 px-2.5 text-sm" nativeButton={false} render={<Link href={`/projects/${slug}/risks`} />}>Review in register</Button>
          </div>
        )}

        <div className="grid min-h-0 gap-4 lg:h-[calc(100svh-15rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <div className="min-h-0 overflow-y-auto pr-1">
            {data.sections.length === 0 ? (
              <EmptyState scene="list" title="No checklist for this document" description="Set a document type in the data room, or choose the project's review templates in Settings." compact />
            ) : (
              <Checklist sections={data.sections} questions={data.questions} values={data.values} disabled={!data.can_answer} save={save} />
            )}
            {!data.can_answer && <p className="text-muted-foreground mt-3 text-xs">You can read this review, but only your organization&apos;s reviewers can answer it.</p>}
          </div>
          <div className="h-[70svh] min-h-0 overflow-hidden rounded-xl border lg:h-auto">
            <DocumentPane project={slug} item={data.item} />
          </div>
        </div>
      </div>
    </DocumentOptionsProvider>
  );
}
