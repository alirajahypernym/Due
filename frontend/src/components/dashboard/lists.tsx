"use client";

import { differenceInMinutes, format, parseISO } from "date-fns";
import { ArrowRightIcon, CheckIcon, FileUpIcon } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";

import { DueRing } from "@/components/nx/due-ring";
import type { Dashboard } from "@/lib/dashboard";
import { daysUntil, dueLabel } from "@/lib/format";
import { STATUS_META } from "@/lib/rfi";
import { cn } from "@/lib/utils";

/** "3d late", "today", "in 5d": short enough for a narrow column. */
const short = (d: number | null) => (d === null ? "" : d < 0 ? `${-d}d late` : d === 0 ? "today" : `in ${d}d`);
function since(iso: string) {
  const m = differenceInMinutes(new Date(), parseISO(iso));
  if (m < 60) return `${Math.max(1, m)}m`;
  if (m < 60 * 24) return `${Math.floor(m / 60)}h`;
  if (m < 60 * 24 * 7) return `${Math.floor(m / 1440)}d`;
  return format(parseISO(iso), "d MMM");
}

const LEVEL_DOT = { HIGH: "bg-destructive", MEDIUM: "bg-warning", LOW: "bg-primary" } as const;

function Panel({ title, sub, children, index = 0, className }: { title: string; sub?: string; children: React.ReactNode; index?: number; className?: string }) {
  return (
    <section className={cn("nx-rise bg-card flex min-w-0 flex-col rounded-xl border", className)} style={{ ["--nx-delay" as string]: `${300 + index * 60}ms` }}>
      <header className="px-5 pt-4 pb-3">
        <h2 className="text-sm font-medium">{title}</h2>
        {sub && <p className="text-muted-foreground mt-0.5 text-xs">{sub}</p>}
      </header>
      {children}
    </section>
  );
}

function Row({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <li>
      <Link href={href} className="group hover:bg-muted/60 flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors">
        {children}
        <ArrowRightIcon className="text-muted-foreground size-3.5 shrink-0 -translate-x-1 opacity-0 transition-[opacity,transform] duration-200 group-hover:translate-x-0 group-hover:opacity-100" />
      </Link>
    </li>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="text-muted-foreground px-5 pt-6 pb-10 text-center text-sm">{children}</p>;

/** What is waiting on the viewer, in three tabs. */
export function NeedsYou({ data }: { data: Dashboard }) {
  const tabs = [
    { key: "requests", label: "Requests", n: data.needs_you.requests.length },
    { key: "reviews", label: "Reviews", n: data.needs_you.reviews.length },
    { key: "risks", label: "Risks", n: data.needs_you.risks.length },
  ] as const;
  const [tab, setTab] = useState<(typeof tabs)[number]["key"]>("requests");
  return (
    <Panel title="Needs you" sub="Assigned to you or waiting on your approval" index={0} className="lg:col-span-2 xl:col-span-1">
      <div role="tablist" aria-label="Needs you" className="flex gap-1 border-b px-4">
        {tabs.map((t) => (
          <button key={t.key} role="tab" type="button" aria-selected={tab === t.key} onClick={() => setTab(t.key)} className={cn("relative flex items-center gap-1.5 px-2 pt-1 pb-2.5 text-sm transition-colors", tab === t.key ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
            {t.label}
            <span className={cn("ref rounded-full px-1.5 text-[0.7rem] transition-colors", tab === t.key ? "bg-primary text-primary-foreground" : "bg-muted")}>{t.n}</span>
            {tab === t.key && <motion.span layoutId="needs-underline" className="bg-foreground absolute inset-x-1 -bottom-px h-0.5 rounded-full" transition={{ type: "spring", duration: 0.35, bounce: 0.1 }} />}
          </button>
        ))}
      </div>
      <motion.div key={tab} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="p-2">
        {tab === "requests" &&
          (data.needs_you.requests.length ? (
            <ul>
              {data.needs_you.requests.map((r) => (
                <Row key={`${r.project.slug}-${r.number}`} href={`/projects/${r.project.slug}/requests?open=${r.number}`}>
                  <span className="ref text-muted-foreground w-10 shrink-0 text-xs">#{r.number}</span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-sm sm:line-clamp-1">{r.question}</span>
                    <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
                      <span className={cn("size-1.5 rounded-full", STATUS_META[r.status].dot)} /> {STATUS_META[r.status].label} · {r.project.name}
                    </span>
                  </span>
                  {r.due_date && <span className={cn("shrink-0 text-xs", r.overdue ? "text-destructive font-medium" : "text-muted-foreground")}>{dueLabel(r.due_date)}</span>}
                </Row>
              ))}
            </ul>
          ) : (
            <Empty>Nothing waiting on you. Nice.</Empty>
          ))}
        {tab === "reviews" &&
          (data.needs_you.reviews.length ? (
            <ul>
              {data.needs_you.reviews.map((r) => (
                <Row key={r.id} href={`/projects/${r.project.slug}/review/${r.id}`}>
                  <span className="bg-muted text-muted-foreground grid size-7 shrink-0 place-items-center rounded-md"><FileUpIcon className="size-3.5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{r.name}</span>
                    <span className="text-muted-foreground block truncate text-xs">{r.document_type ?? "No document type"} · {r.project.name}</span>
                  </span>
                  <span className="text-muted-foreground shrink-0 text-xs">{r.status === "IN_PROGRESS" ? "In progress" : "To review"}</span>
                </Row>
              ))}
            </ul>
          ) : (
            <Empty>No documents assigned to you for review.</Empty>
          ))}
        {tab === "risks" &&
          (data.needs_you.risks.length ? (
            <ul>
              {data.needs_you.risks.map((r) => (
                <Row key={r.id} href={`/projects/${r.project.slug}/risks?level=${r.level}`}>
                  <span className="ref text-muted-foreground w-10 shrink-0 text-xs">R-{r.reference}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{r.event}</span>
                    <span className="text-muted-foreground block truncate text-xs">{r.project.name}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5 text-xs"><span className={cn("size-1.5 rounded-full", LEVEL_DOT[r.level])} />{r.level[0] + r.level.slice(1).toLowerCase()}</span>
                </Row>
              ))}
            </ul>
          ) : (
            <Empty>No open risks owned by you.</Empty>
          ))}
      </motion.div>
    </Panel>
  );
}

/** Upcoming dates on a vertical rail, each with the Due ring. */
export function Deadlines({ data }: { data: Dashboard }) {
  const items = data.deadlines.slice(0, 7);
  return (
    <Panel title="Coming up" sub="Target dates and due requests" index={1}>
      {items.length ? (
        <ol className="relative px-2 pb-3">
          <span aria-hidden className="bg-border absolute top-4 bottom-6 left-[1.6rem] w-px" />
          {items.map((d, i) => {
            const days = daysUntil(d.date);
            return (
              <li key={`${d.kind}-${d.href}-${i}`}>
                <Link href={d.href} className="group hover:bg-muted/60 relative flex items-start gap-3 rounded-lg px-3 py-2 transition-colors">
                  <span className="bg-card relative z-10 mt-0.5 rounded-full p-0.5"><DueRing daysLeft={days} size={18} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{d.label}</span>
                    <span className="text-muted-foreground block truncate text-xs">{d.project.name}</span>
                  </span>
                  <span className={cn("shrink-0 text-right text-xs", days !== null && days < 0 ? "text-destructive font-medium" : "text-muted-foreground")}>
                    <span className="ref block">{format(parseISO(d.date), "d MMM")}</span>
                    <span className="block text-[0.7rem] opacity-80">{short(days)}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      ) : (
        <Empty>No dates coming up.</Empty>
      )}
    </Panel>
  );
}

/** The latest approvals and uploads. */
export function Feed({ data }: { data: Dashboard }) {
  return (
    <Panel title="Activity" sub="Latest approvals and uploads" index={2}>
      {data.feed.length ? (
        <ul className="px-2 pb-3">
          {data.feed.slice(0, 8).map((f, i) => (
            <li key={`${f.at}-${i}`}>
              <Link href={f.href} className="hover:bg-muted/60 flex items-start gap-3 rounded-lg px-3 py-2 transition-colors">
                <span className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-full", f.kind === "approved" ? "bg-[oklch(0.627_0.194_149/0.14)] text-[oklch(0.45_0.14_150)] dark:text-success" : "bg-primary/10 text-primary-text")}>
                  {f.kind === "approved" ? <CheckIcon className="size-3.5" /> : <FileUpIcon className="size-3" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{f.text}</span>
                  <span className="text-muted-foreground block truncate text-xs">{f.detail} · {f.project.name}</span>
                </span>
                <time dateTime={f.at} className="text-muted-foreground shrink-0 text-xs" title={format(parseISO(f.at), "d MMM yyyy, HH:mm")}>{since(f.at)}</time>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>No activity in this period.</Empty>
      )}
    </Panel>
  );
}
