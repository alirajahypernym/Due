"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckIcon, FileDownIcon, MessageSquareIcon, PlusIcon, SparklesIcon, XIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useParams, useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/nx/empty-state";
import { ListSkeleton } from "@/components/nx/list-skeleton";
import { PersonStack } from "@/components/nx/person-avatar";
import { SearchField } from "@/components/nx/search-field";
import { RiskSheet } from "@/components/review/risk-sheet";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { downloadFile } from "@/lib/dataroom";
import { longDate } from "@/lib/format";
import { useProject } from "@/lib/queries";
import { LEVEL_TONE, RISK_STATUS_TONE, type Risk, type Suggestion, useRisks } from "@/lib/review";
import { cn } from "@/lib/utils";

const FILTERS = [
  { key: "status", values: [["OPEN", "Open"], ["IN_PROGRESS", "In progress"], ["CLOSED", "Closed"]] },
  { key: "level", values: [["HIGH", "High"], ["MEDIUM", "Medium"], ["LOW", "Low"]] },
] as const;

export default function RisksPage() {
  const { slug } = useParams<{ slug: string }>();
  const qc = useQueryClient();
  const { data: project } = useProject(slug);
  const [q, setQ] = useState("");
  const search = useSearchParams();
  const [filters, setFilters] = useState<Record<string, string[]>>(() => ({ status: search.get("status")?.split(",").filter(Boolean) ?? [], level: search.get("level")?.split(",").filter(Boolean) ?? [] }));
  const [editing, setEditing] = useState<{ risk: Risk | null } | null>(null);
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  Object.entries(filters).forEach(([k, v]) => v.length && params.set(k, v.join(",")));
  const { data, isLoading, error } = useRisks(slug, params.toString());

  const act = useMutation({
    mutationFn: ({ s, action }: { s: Suggestion; action: "accept" | "dismiss" }) => api.post(`/projects/${slug}/risks/suggestions/${action}`, { key_issue_id: s.key_issue.id, item_id: s.item.id }),
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ["risks", slug] });
      toast.success(v.action === "accept" ? "Added to the register" : "Suggestion dismissed");
    },
  });

  if (error) return <EmptyState scene="lost" title="The risk register is for your own team" description={error.message} />;
  const archived = project?.is_archived;
  const toggle = (k: string, v: string) => setFilters((f) => ({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] }));

  return (
    <div className="flex flex-col gap-6">
      <section className="nx-rise flex flex-wrap items-end justify-between gap-6">
        <dl className="flex gap-10">
          {[
            { l: "risks in the register", v: data?.counts.total ?? 0 },
            { l: "still open", v: data?.counts.open ?? 0 },
            { l: "high and open", v: data?.counts.high ?? 0, tone: (data?.counts.high ?? 0) > 0 ? "text-destructive" : "" },
          ].map((m) => (
            <div key={m.l} className="flex flex-col gap-1">
              <dd className={cn("font-heading text-[2.4rem]/[0.95]", m.tone)}>{m.v}</dd>
              <dt className="text-muted-foreground text-sm">{m.l}</dt>
            </div>
          ))}
        </dl>
        <div className="flex items-center gap-2">
          <Button variant="ghost" className="text-muted-foreground hover:text-foreground h-8 px-2.5 text-sm" onClick={() => downloadFile(`/projects/${slug}/risks/export`, "risk-register.xlsx").catch((e) => toast.error(e.message))}>
            <FileDownIcon data-icon="inline-start" /> Export
          </Button>
          {!archived && (
            <Button className="h-8 px-3 text-sm" onClick={() => setEditing({ risk: null })}>
              <PlusIcon data-icon="inline-start" /> Add risk
            </Button>
          )}
        </div>
      </section>

      <AnimatePresence initial={false}>
        {!!data?.suggestions.length && !archived && (
          <motion.section initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <div className="border-primary/20 bg-primary/[0.03] rounded-xl border">
              <header className="flex items-center gap-2 px-4 pt-3.5 pb-2">
                <SparklesIcon className="text-primary-text size-4" />
                <h2 className="text-sm font-medium">Due suggests {data.suggestions.length} risk{data.suggestions.length === 1 ? "" : "s"} from the reviews</h2>
              </header>
              <ul className="flex flex-col px-2 pb-2">
                <AnimatePresence initial={false}>
                  {data.suggestions.map((s) => (
                    <motion.li key={`${s.key_issue.id}:${s.item.id}`} layout exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="hover:bg-background/70 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 rounded-lg px-2 py-2.5">
                      <div className="min-w-0">
                        <p className="text-sm font-medium">
                          {s.key_issue.title.replace(/^\[|\]$/g, "")}{" "}
                          <span className={cn("ml-1 rounded-full px-1.5 py-px text-[0.7rem] font-medium", LEVEL_TONE[s.key_issue.risk_rating])}>{s.key_issue.risk_rating.toLowerCase()}</span>
                        </p>
                        <p className="text-muted-foreground line-clamp-2 text-sm">{s.key_issue.content}</p>
                        <p className="text-muted-foreground mt-0.5 text-xs">From {s.item.name} · {s.item.document_type}</p>
                      </div>
                      <div className="flex gap-1">
                        <Button variant="ghost" className="text-muted-foreground h-7 px-2 text-xs" disabled={act.isPending} onClick={() => act.mutate({ s, action: "dismiss" })}>
                          <XIcon data-icon="inline-start" /> Dismiss
                        </Button>
                        <Button variant="outline" className="h-7 px-2.5 text-xs" disabled={act.isPending} onClick={() => act.mutate({ s, action: "accept" })}>
                          <CheckIcon data-icon="inline-start" /> Add to register
                        </Button>
                      </div>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      <div className="flex flex-wrap items-center gap-2">
        <SearchField value={q} onValueChange={setQ} label="Search risks" className="sm:w-56" />
        {FILTERS.map((f) =>
          f.values.map(([v, l]) => {
            const on = filters[f.key].includes(v);
            return (
              <button key={v} onClick={() => toggle(f.key, v)} aria-pressed={on} className={cn("h-7 rounded-full border px-3 text-xs transition-colors", on ? "border-primary/30 bg-primary/8 text-primary-text" : "text-muted-foreground border-dashed border-foreground/25 hover:text-foreground")}>
                {l}
              </button>
            );
          }),
        )}
      </div>

      {isLoading ? (
        <ListSkeleton rows={5} />
      ) : !data?.results.length ? (
        <EmptyState
          scene="clear"
          title={q || filters.status.length || filters.level.length ? "No risks match" : "No risks recorded yet"}
          description="Risks come from completed reviews, or add one by hand."
          action={!archived ? <Button className="h-8 px-3 text-sm" onClick={() => setEditing({ risk: null })}><PlusIcon data-icon="inline-start" /> Add risk</Button> : null}
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[56rem] text-sm">
            <thead>
              <tr className="text-muted-foreground border-b text-left text-xs">
                <th className="w-12 py-2 pl-3 font-normal">Ref</th>
                <th className="py-2 font-normal">Risk</th>
                <th className="w-32 py-2 font-normal">Category</th>
                <th className="w-24 py-2 font-normal">Level</th>
                <th className="w-28 py-2 font-normal">Status</th>
                <th className="w-28 py-2 font-normal">Owners</th>
                <th className="w-32 py-2 pr-3 font-normal">Review date</th>
              </tr>
            </thead>
            <tbody>
              {data.results.map((r, i) => (
                <tr key={r.id} onClick={() => setEditing({ risk: r })} className="nx-rise hover:bg-muted/60 cursor-pointer border-b transition-colors last:border-0" style={{ ["--nx-delay" as string]: `${Math.min(i, 12) * 18}ms` }}>
                  <td className="ref text-muted-foreground py-3 pl-3 align-top">#{r.reference}</td>
                  <td className="py-3 pr-4 align-top">
                    <p className="font-medium">{r.event || r.description.slice(0, 80)}</p>
                    {r.description && r.event && <p className="text-muted-foreground line-clamp-1">{r.description}</p>}
                    <p className="text-muted-foreground mt-0.5 flex items-center gap-2 text-xs">
                      {r.documents.length > 0 && <span>{r.documents.map((d) => d.name).join(", ")}</span>}
                      {r.comment_count > 0 && <span className="inline-flex items-center gap-1"><MessageSquareIcon className="size-3" /> {r.comment_count}</span>}
                    </p>
                  </td>
                  <td className="text-muted-foreground py-3 align-top">{r.category_label || "—"}</td>
                  <td className="py-3 align-top"><span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", LEVEL_TONE[r.risk_level])}>{r.risk_level_label}</span></td>
                  <td className="py-3 align-top"><span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", RISK_STATUS_TONE[r.status])}>{r.status_label}</span></td>
                  <td className="py-3 align-top">{r.owners.length ? <PersonStack people={r.owners.map((o) => ({ name: o.name, id: o.id }))} max={3} /> : <span className="text-muted-foreground">—</span>}</td>
                  <td className="text-muted-foreground py-3 pr-3 align-top">{r.review_date ? longDate(r.review_date) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <RiskSheet key={editing.risk?.id ?? "new"} project={slug} risk={editing.risk} open onOpenChange={(o) => !o && setEditing(null)} insuranceTypes={data?.insurance_types ?? []} canDelete={!!project?.access?.is_manager} />
      )}
    </div>
  );
}
