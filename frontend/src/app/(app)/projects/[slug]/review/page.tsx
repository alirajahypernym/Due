"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useState } from "react";

import { FileGlyph } from "@/components/dataroom/file-glyph";
import { EmptyState } from "@/components/nx/empty-state";
import { ListSkeleton } from "@/components/nx/list-skeleton";
import { PersonStack } from "@/components/nx/person-avatar";
import { api } from "@/lib/api";
import type { RoomItem } from "@/lib/dataroom";
import { relativeDay } from "@/lib/format";
import { type ReviewStatus, STATUS_LABEL, STATUS_TONE } from "@/lib/review";
import { cn } from "@/lib/utils";

type Row = RoomItem & { review_status: ReviewStatus; reviewed_at: string | null; path: string[] };

export default function ReviewQueue() {
  const { slug } = useParams<{ slug: string }>();
  const params = useSearchParams();
  const [mine, setMine] = useState(params.get("assigned") === "me");
  const [status, setStatus] = useState<ReviewStatus | "">(() => (params.get("status") as ReviewStatus | null) ?? "");
  const { data, isLoading } = useQuery({
    queryKey: ["reviews", slug, mine],
    queryFn: () => api.get<{ items: Row[]; counts: Record<ReviewStatus, number> }>(`/projects/${slug}/reviews${mine ? "?assigned=me" : ""}`),
  });
  const rows = (data?.items ?? []).filter((r) => !status || r.review_status === status);
  const total = data ? Object.values(data.counts).reduce((a, b) => a + b, 0) : 0;
  const reviewed = data?.counts.REVIEWED ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <section className="nx-rise flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-2.5">
          <p className="flex items-baseline gap-2">
            <span className="font-heading text-[2.4rem]/[0.95]">{reviewed}</span>
            <span className="text-muted-foreground text-sm">of {total} documents reviewed</span>
          </p>
          <div className="bg-muted flex h-1.5 w-72 max-w-full overflow-hidden rounded-full">
            {data && total > 0 && (
              <>
                <span className="nx-grow bg-[oklch(0.627_0.194_149)] h-full" style={{ width: `${(reviewed / total) * 100}%` }} />
                <span className="nx-grow bg-primary h-full" style={{ width: `${((data.counts.IN_PROGRESS ?? 0) / total) * 100}%` }} />
              </>
            )}
          </div>
        </div>
        <div role="tablist" className="bg-muted flex items-center gap-0.5 rounded-md p-0.5 text-sm">
          {[
            { l: "All documents", v: false },
            { l: "Assigned to me", v: true },
          ].map((t) => (
            <button key={t.l} role="tab" aria-selected={mine === t.v} onClick={() => setMine(t.v)} className={cn("rounded-[5px] px-3 py-1 transition-colors", mine === t.v ? "bg-background font-medium shadow-xs" : "text-muted-foreground hover:text-foreground")}>
              {t.l}
            </button>
          ))}
        </div>
      </section>

      <div className="flex gap-5 border-b">
        {(["", "TO_REVIEW", "IN_PROGRESS", "REVIEWED"] as const).map((s) => (
          <button key={s} onClick={() => setStatus(s)} className={cn("-mb-px border-b-2 pb-2.5 text-sm transition-colors", status === s ? "border-foreground font-medium" : "text-muted-foreground hover:text-foreground border-transparent")}>
            {s ? STATUS_LABEL[s] : "All"} <span className="text-muted-foreground text-xs">{s ? (data?.counts[s] ?? 0) : total}</span>
          </button>
        ))}
      </div>

      {isLoading ? (
        <ListSkeleton rows={5} />
      ) : rows.length === 0 ? (
        <EmptyState scene="documents" title={mine ? "Nothing assigned to you" : "No documents to review"} description={mine ? "When someone assigns you a document in the data room, it shows up here." : "Upload documents to the data room and give them a document type to review them against a checklist."} />
      ) : (
        <ul className="-mx-3 flex flex-col">
          {rows.map((r, i) => (
            <li key={r.id} className="nx-rise" style={{ ["--nx-delay" as string]: `${Math.min(i, 12) * 20}ms` }}>
              <Link href={`/projects/${slug}/review/${r.id}`} className="hover:bg-muted/70 grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-3 py-2.5 transition-colors md:grid-cols-[1.25rem_minmax(0,1fr)_14rem_6rem_7rem]">
                <FileGlyph name={r.name} contentType={r.content_type ?? null} className="text-muted-foreground size-[1.1rem]" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{r.name}</span>
                  <span className="text-muted-foreground block truncate text-xs">{r.path.length ? r.path.join(" / ") : "Top level"}</span>
                </span>
                <span className={cn("hidden truncate text-sm md:block", r.document_type ? "" : "text-muted-foreground")}>{r.document_type?.name ?? "No document type"}</span>
                <span className="hidden md:block">{r.assignees?.length ? <PersonStack people={r.assignees.map((a) => ({ name: a.name, id: a.id }))} max={3} /> : null}</span>
                <span className="flex flex-col items-end gap-0.5">
                  <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", STATUS_TONE[r.review_status])}>{STATUS_LABEL[r.review_status]}</span>
                  {r.reviewed_at && <span className="text-muted-foreground hidden text-[0.7rem] md:block">{relativeDay(r.reviewed_at)}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
