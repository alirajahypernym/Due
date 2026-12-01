"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeftIcon, FileDownIcon } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { ChoiceSelect } from "@/components/nx/choice-select";
import { EmptyState } from "@/components/nx/empty-state";
import { ListSkeleton } from "@/components/nx/list-skeleton";
import { PersonAvatar } from "@/components/nx/person-avatar";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { downloadFile, roomBase } from "@/lib/dataroom";
import { relativeDay } from "@/lib/format";
import { useProject } from "@/lib/queries";
import { cn } from "@/lib/utils";

type Row = {
  id: number;
  action: "uploaded" | "viewed" | "downloaded" | "deleted" | "restored";
  item_name: string;
  item_kind: string;
  folder_path: string;
  count: number;
  duration_seconds: number | null;
  actor: { id: string | null; name: string; email: string };
  created_at: string;
};

const ACTION_TONE: Record<Row["action"], string> = {
  uploaded: "bg-primary/10 text-primary-text",
  viewed: "bg-muted text-muted-foreground",
  downloaded: "bg-[oklch(0.62_0.15_65/0.12)] text-[oklch(0.5_0.13_60)] dark:text-warning",
  deleted: "bg-destructive/10 text-destructive",
  restored: "bg-[oklch(0.627_0.194_149/0.12)] text-[oklch(0.45_0.14_150)] dark:text-success",
};

function duration(s: number | null) {
  if (!s) return "";
  if (s < 60) return `${s}s open`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min open` : `${(m / 60).toFixed(1)} h open`;
}

export default function ActivityPage() {
  const { slug } = useParams<{ slug: string }>();
  const { data: project } = useProject(slug);
  const [action, setAction] = useState("");
  const [page, setPage] = useState(1);
  const size = 25;
  const { data, isLoading, error } = useQuery({
    queryKey: ["room", slug, "activity", action, page],
    queryFn: () => api.get<{ results: Row[]; total: number }>(`${roomBase(slug)}/activity?page=${page}&page_size=${size}${action ? `&action=${action}` : ""}`),
    placeholderData: (p) => p,
  });
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / size));

  if (project && !project.access?.is_manager) {
    return <EmptyState scene="lost" title="For project managers" description="Only project managers can see who opened, downloaded or changed documents." />;
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <Button nativeButton={false} render={<Link href={`/projects/${slug}/data-room`} />} variant="ghost" className="text-muted-foreground hover:text-foreground h-7 px-2 text-sm">
          <ArrowLeftIcon data-icon="inline-start" /> Data room
        </Button>
        <h2 className="text-base font-medium">Activity log</h2>
        <div className="ml-auto flex items-center gap-2">
          <ChoiceSelect
            size="compact"
            value={action}
            onValueChange={(v) => {
              setAction(v);
              setPage(1);
            }}
            options={[
              { value: "", label: "All actions" },
              { value: "uploaded", label: "Uploaded" },
              { value: "viewed", label: "Viewed" },
              { value: "downloaded", label: "Downloaded" },
              { value: "deleted", label: "Deleted" },
              { value: "restored", label: "Restored" },
            ]}
            label="Filter by action"
            className="w-36"
          />
          <Button
            variant="outline"
            className="h-7 px-2.5 text-sm"
            onClick={() => downloadFile(`${roomBase(slug)}/activity/export${action ? `?action=${action}` : ""}`, "activity.xlsx").catch((e) => toast.error(e.message))}
          >
            <FileDownIcon data-icon="inline-start" /> Export
          </Button>
        </div>
      </div>
      {isLoading ? (
        <ListSkeleton rows={6} />
      ) : error ? (
        <EmptyState scene="broken" title="The log couldn't load" description={error.message} />
      ) : !data?.results.length ? (
        <EmptyState scene="list" title="No activity yet" description="Uploads, views, downloads and deletions show up here as they happen." />
      ) : (
        <>
          <ul className="-mx-3 flex flex-col">
            {data.results.map((r, i) => (
              <li
                key={r.id}
                className="nx-rise hover:bg-muted/60 grid grid-cols-[2rem_minmax(0,1fr)] items-center gap-3 rounded-md px-3 py-2.5 transition-colors md:grid-cols-[2rem_minmax(0,1fr)_7rem_9rem]"
                style={{ ["--nx-delay" as string]: `${i * 15}ms` }}
              >
                <PersonAvatar name={r.actor.name} size="sm" personId={r.actor.id} />
                <span className="min-w-0">
                  <span className="block truncate text-sm">
                    <span className="font-medium">{r.actor.name}</span>{" "}
                    <span className="text-muted-foreground">{r.action}</span> {r.item_name}
                    {r.count > 1 && <span className="text-muted-foreground"> ({r.count} items)</span>}
                  </span>
                  <span className="text-muted-foreground block truncate text-xs">
                    {r.folder_path || "Top level"}
                    {r.duration_seconds ? ` · ${duration(r.duration_seconds)}` : ""}
                  </span>
                </span>
                <span className="hidden md:block">
                  <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize", ACTION_TONE[r.action])}>{r.action}</span>
                </span>
                <span className="text-muted-foreground hidden text-right text-xs md:block">{relativeDay(r.created_at)}</span>
              </li>
            ))}
          </ul>
          <div className="text-muted-foreground flex items-center justify-end gap-3 text-sm">
            <span>
              Page {page} of {pages} · {data.total} entries
            </span>
            <Button variant="outline" className="h-7 px-2.5 text-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Previous
            </Button>
            <Button variant="outline" className="h-7 px-2.5 text-sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>
              Next
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
