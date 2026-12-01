"use client";

import { ChevronDownIcon, FileTextIcon, FolderIcon, MessagesSquareIcon, ShieldAlertIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";

import { DueRing } from "@/components/nx/due-ring";
import type { ProjectRow } from "@/lib/dashboard";
import { dueLabel } from "@/lib/format";
import { STATUS_META, type RfiStatus } from "@/lib/rfi";
import { cn } from "@/lib/utils";

const SEG: { key: RfiStatus; color: string }[] = [
  { key: "APPROVED", color: "var(--viz-3)" },
  { key: "COMPLETED", color: "var(--viz-4)" },
  { key: "IN_PROGRESS", color: "var(--viz-1)" },
  { key: "NOT_STARTED", color: "var(--viz-rest)" },
];
const ease = [0.23, 1, 0.32, 1] as const;

/** One row per project: overall progress, the request pipeline as a segmented
 * bar, review and risk counts. A row opens to its drill-downs. */
export function ProjectProgress({ rows, focus, onClearFocus }: { rows: ProjectRow[]; focus: RfiStatus | null; onClearFocus: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const sorted = focus ? [...rows].sort((a, b) => b.requests[focus] - a.requests[focus]) : rows;
  return (
    <section id="progress" className="nx-rise bg-card scroll-mt-6 rounded-xl border" style={{ ["--nx-delay" as string]: "240ms" }}>
      <header className="flex flex-wrap items-center gap-3 border-b px-5 py-4">
        <div className="flex-1">
          <h2 className="text-sm font-medium">Progress by project</h2>
          <p className="text-muted-foreground mt-0.5 text-xs">Approved requests and reviewed documents, out of all the work in each project</p>
        </div>
        {focus && (
          <button type="button" onClick={onClearFocus} className="bg-muted hover:bg-muted/70 inline-flex items-center gap-1.5 rounded-full py-1 pr-2 pl-2.5 text-xs transition-colors">
            Sorted by {STATUS_META[focus].label.toLowerCase()} <span aria-hidden>×</span>
          </button>
        )}
        <ul className="text-muted-foreground hidden flex-wrap gap-x-3 text-xs md:flex">
          {SEG.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5"><span className="size-2 rounded-[2px]" style={{ background: s.color, boxShadow: s.key === "NOT_STARTED" ? "inset 0 0 0 1px var(--border)" : undefined }} />{STATUS_META[s.key].label}</li>
          ))}
        </ul>
      </header>
      {rows.length === 0 ? (
        <p className="text-muted-foreground px-5 py-10 text-center text-sm">No projects in view.</p>
      ) : (
        <motion.ul layout className="divide-y">
          {sorted.map((p, i) => {
            const isOpen = open === p.id;
            const pct = p.progress === null ? null : Math.round(p.progress * 100);
            return (
              <motion.li layout="position" key={p.id} transition={{ duration: 0.3, ease }}>
                <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : p.id)} className="group hover:bg-muted/50 grid w-full grid-cols-[1fr_auto] items-center gap-x-5 gap-y-3 px-5 py-4 text-left transition-colors md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.6fr)_3.5rem_7.5rem_1rem]">
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="relative grid size-10 shrink-0 place-items-center">
                      <ProgressRing value={p.progress ?? 0} delay={i * 60} />
                      <span className="ref absolute text-[0.65rem] font-medium">{pct === null ? "–" : pct}</span>
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium transition-transform duration-200 ease-[var(--ease-out)] group-hover:translate-x-0.5">{p.name}</span>
                      <span className="text-muted-foreground block truncate text-xs">{p.documents} docs · {p.requests_total} {p.requests_total === 1 ? "request" : "requests"}</span>
                    </span>
                  </span>
                  <span className="col-span-2 flex min-w-0 flex-col gap-1.5 md:col-span-1">
                    <span className="flex h-2 gap-[2px] overflow-hidden rounded-full" role="img" aria-label={SEG.map((s) => `${STATUS_META[s.key].label} ${p.requests[s.key]}`).join(", ")}>
                      {p.requests_total === 0 ? (
                        <span className="bg-muted h-full flex-1 rounded-full" />
                      ) : (
                        SEG.filter((s) => p.requests[s.key]).map((s) => (
                          <span key={s.key} className={cn("nx-grow h-full rounded-[2px] transition-opacity", focus && focus !== s.key && "opacity-30")} style={{ width: `${(p.requests[s.key] / p.requests_total) * 100}%`, background: s.color, ["--nx-delay" as string]: `${300 + i * 60}ms` }} />
                        ))
                      )}
                    </span>
                    <span className="text-muted-foreground flex gap-3 text-xs whitespace-nowrap">
                      <span><span className="ref text-foreground">{p.requests.APPROVED}</span>/{p.requests_total} approved</span>
                      {p.requests_overdue > 0 && <span className="text-destructive">{p.requests_overdue} overdue</span>}
                      <span className="hidden sm:inline"><span className="ref text-foreground">{p.review.REVIEWED}</span>/{p.documents} reviewed</span>
                    </span>
                  </span>
                  <span className="hidden text-center md:block">
                    <span className={cn("ref block text-sm font-medium", p.risks_high > 0 && "text-destructive")}>{p.risks_open}</span>
                    <span className="text-muted-foreground text-[0.7rem]">{p.risks_high ? `${p.risks_high} high` : "risks"}</span>
                  </span>
                  <span className="hidden items-center gap-2 md:flex">
                    <DueRing daysLeft={p.days_left} size={18} />
                    <span className="text-muted-foreground text-xs whitespace-nowrap">{p.target_date ? dueLabel(p.target_date) : "No date"}</span>
                  </span>
                  <ChevronDownIcon className={cn("text-muted-foreground col-start-2 row-start-1 size-4 justify-self-end transition-transform duration-200 md:col-auto md:row-auto", isOpen && "rotate-180")} />
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25, ease }} className="overflow-hidden">
                      <div className="grid gap-2 px-5 pb-5 sm:grid-cols-2 lg:grid-cols-4">
                        <Drill href={`/projects/${p.slug}/requests${p.requests_overdue ? "" : "?status=IN_PROGRESS"}`} icon={MessagesSquareIcon} title="Requests" body={`${p.requests_total - p.requests.APPROVED} open, ${p.requests.COMPLETED} awaiting approval`} />
                        <Drill href={`/projects/${p.slug}/review?status=TO_REVIEW`} icon={FileTextIcon} title="Review" body={`${p.review.TO_REVIEW} to review, ${p.review.IN_PROGRESS} in progress`} />
                        <Drill href={`/projects/${p.slug}/risks?status=OPEN,IN_PROGRESS`} icon={ShieldAlertIcon} title="Risks" body={`${p.risks_open} open, ${p.risks_high} high`} />
                        <Drill href={`/projects/${p.slug}/data-room`} icon={FolderIcon} title="Data room" body={`${p.documents} documents${p.placeholders ? `, ${p.placeholders} placeholders` : ""}`} />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.li>
            );
          })}
        </motion.ul>
      )}
    </section>
  );
}

function Drill({ href, icon: Icon, title, body }: { href: string; icon: typeof FolderIcon; title: string; body: string }) {
  return (
    <Link href={href} className="group/d hover:border-foreground/15 hover:bg-muted/40 flex items-start gap-3 rounded-lg border p-3 transition-[background-color,border-color,transform] duration-200 active:scale-[0.98]">
      <span className="bg-muted text-muted-foreground group-hover/d:bg-primary group-hover/d:text-primary-foreground grid size-8 shrink-0 place-items-center rounded-md transition-colors duration-200"><Icon className="size-4" /></span>
      <span className="min-w-0">
        <span className="block text-sm font-medium">{title}</span>
        <span className="text-muted-foreground block text-xs">{body}</span>
      </span>
    </Link>
  );
}

function ProgressRing({ value, delay }: { value: number; delay: number }) {
  const r = 17;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 40 40" className="absolute inset-0 -rotate-90" aria-hidden>
      <circle cx="20" cy="20" r={r} fill="none" stroke="var(--viz-rest)" strokeWidth="3" />
      <circle cx="20" cy="20" r={r} fill="none" stroke="var(--viz-3)" strokeWidth="3" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value)} className="nx-draw" style={{ ["--nx-c" as string]: c, ["--nx-delay" as string]: `${200 + delay}ms` }} />
    </svg>
  );
}
