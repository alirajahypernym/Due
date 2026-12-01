"use client";

import { BookCopyIcon, CalendarClockIcon, FileStackIcon, ListOrderedIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { SetForm } from "@/components/knowledge/dialogs";
import { EmptyState } from "@/components/nx/empty-state";
import { ListSkeleton } from "@/components/nx/list-skeleton";
import { PersonStack } from "@/components/nx/person-avatar";
import { SearchField } from "@/components/nx/search-field";
import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/dataroom";
import { ago } from "@/lib/format";
import { KIND_META, type Kind, useSets } from "@/lib/knowledge";
import { cn } from "@/lib/utils";

const TABS: { id: Kind; icon: typeof FileStackIcon }[] = [
  { id: "document-sets", icon: FileStackIcon },
  { id: "questionnaire-sets", icon: ListOrderedIcon },
];

function Knowledge() {
  const sp = useSearchParams();
  const router = useRouter();
  const kind: Kind = sp.get("kind") === "questionnaire-sets" ? "questionnaire-sets" : "document-sets";
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const { data, isLoading, error } = useSets(kind, q);
  const meta = KIND_META[kind];

  return (
    <div className="flex flex-col gap-8">
      <header className="nx-rise flex flex-col gap-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <h1 className="font-heading text-[2.4rem]/[0.95] tracking-[-0.01em]">Knowledge</h1>
            <p className="text-muted-foreground max-w-xl text-sm">Your organization&apos;s reusable material, kept once and versioned, then attached to any project.</p>
          </div>
          <Button className="h-8 px-3 text-sm" onClick={() => setCreating(true)}><PlusIcon data-icon="inline-start" /> New {meta.one}</Button>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-b">
          {TABS.map((t) => (
            <button key={t.id} type="button" onClick={() => router.replace(t.id === "document-sets" ? "/knowledge" : `/knowledge?kind=${t.id}`, { scroll: false })} aria-current={kind === t.id ? "page" : undefined} className={cn("-mb-px flex items-center gap-2 border-b-2 px-1 pb-2.5 text-sm transition-colors", kind === t.id ? "border-foreground text-foreground font-medium" : "text-muted-foreground hover:text-foreground border-transparent")}>
              <t.icon className="size-4" /> {KIND_META[t.id].title}
            </button>
          ))}
        </div>
      </header>
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-3">
          <SearchField value={q} onValueChange={setQ} label={`Search ${meta.title.toLowerCase()}`} className="sm:w-64" />
          <p className="text-muted-foreground text-sm">{meta.blurb}</p>
        </div>
        {isLoading ? (
          <ListSkeleton rows={4} />
        ) : error ? (
          <EmptyState scene="broken" title="Knowledge isn't available to you" description={error.message} />
        ) : !data?.length ? (
          <EmptyState scene="documents" title={q ? "Nothing matches" : `No ${meta.title.toLowerCase()} yet`} description={meta.blurb} action={!q ? <Button className="h-8 px-3 text-sm" onClick={() => setCreating(true)}><PlusIcon data-icon="inline-start" /> New {meta.one}</Button> : undefined} />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {data.map((s, i) => (
              <li key={s.id} className="nx-rise" style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}>
                <Link href={`/knowledge/${kind}/${s.id}`} className="hover-lift bg-card group flex h-full flex-col gap-3 rounded-xl border p-4">
                  <div className="flex items-start gap-3">
                    <span className="bg-primary/[0.07] text-primary-text grid size-9 shrink-0 place-items-center rounded-lg"><BookCopyIcon className="size-4" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 font-medium text-pretty">{s.name}</p>
                      <p className="text-muted-foreground line-clamp-2 text-sm">{s.description || "No description"}</p>
                    </div>
                    <span className="ref text-muted-foreground text-xs">v{s.version}</span>
                  </div>
                  <div className="text-muted-foreground mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    <span>{kind === "document-sets" ? `${s.file_count ?? 0} files` : `${s.question_count ?? 0} questions`}</span>
                    <span>{s.links as number} project{s.links === 1 ? "" : "s"}</span>
                    {s.review_date && (
                      <span className={cn("inline-flex items-center gap-1", s.review_due && "text-[oklch(0.55_0.14_65)] font-medium")}>
                        <CalendarClockIcon className="size-3" /> {s.review_due ? "Review due" : `Review ${new Date(s.review_date).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`}
                      </span>
                    )}
                    <span>Updated {ago(s.updated_at)}</span>
                    {s.owners.length > 0 && <PersonStack people={s.owners} max={3} className="ml-auto" />}
                  </div>
                  {kind === "document-sets" && s.size ? <span className="sr-only">{formatBytes(s.size)}</span> : null}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
      <SetForm kind={kind} open={creating} onOpenChange={setCreating} />
    </div>
  );
}

export default function KnowledgePage() {
  return (
    <Suspense>
      <Knowledge />
    </Suspense>
  );
}
