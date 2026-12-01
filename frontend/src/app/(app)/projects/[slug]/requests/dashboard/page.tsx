"use client";

import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useParams } from "next/navigation";

import { EmptyState } from "@/components/nx/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { longDate } from "@/lib/format";
import { rfiBase } from "@/lib/rfi";
import { cn } from "@/lib/utils";

type Row = { vendor: { id: string | null; name: string }; total: number; approved: number; response_rate: number; score: number | null; sent_at: string; due_date: string | null; status: "COMPLETED" | "IN_PROGRESS" | "NOT_STARTED"; risk_level: string };
type Dash = { overall_response_rate: number; vendors: Row[]; summary: Record<string, number> };

function Ring({ value }: { value: number }) {
  const reduce = useReducedMotion();
  const r = 54;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 128 128" className="size-36 -rotate-90" aria-hidden>
      <circle cx="64" cy="64" r={r} fill="none" stroke="currentColor" strokeWidth="10" className="text-muted" />
      <motion.circle cx="64" cy="64" r={r} fill="none" stroke="currentColor" strokeWidth="10" strokeLinecap="round" className="text-primary" strokeDasharray={c} initial={reduce ? false : { strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - value) }} transition={{ duration: 1.1, ease: [0.23, 1, 0.32, 1] }} />
    </svg>
  );
}

const STATUS = { COMPLETED: ["Completed", "text-[oklch(0.45_0.14_150)]"], IN_PROGRESS: ["In progress", "text-primary-text"], NOT_STARTED: ["Not started", "text-muted-foreground"] } as const;

export default function Dashboard() {
  const { slug } = useParams<{ slug: string }>();
  const { data, error } = useQuery({ queryKey: ["rfi-dashboard", slug], queryFn: () => api.get<Dash>(`${rfiBase(slug)}/dashboard`) });
  if (error) return <EmptyState scene="lost" title="For your own team" description={error.message} />;
  if (!data) return <Skeleton className="h-72 w-full" />;
  const s = data.summary;
  if (!data.vendors.length) return <EmptyState scene="list" title="Nothing sent yet" description="Send a questionnaire to a vendor from Requests, and their progress shows here." />;
  return (
    <div className="flex flex-col gap-10">
      <section className="grid items-center gap-10 md:grid-cols-[auto_minmax(0,1fr)]">
        <div className="relative grid place-items-center">
          <Ring value={data.overall_response_rate} />
          <div className="absolute inset-0 grid place-items-center text-center">
            <span><span className="font-heading block text-[2.4rem]/none">{Math.round(data.overall_response_rate * 100)}%</span><span className="text-muted-foreground text-xs">approved answers</span></span>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-10 gap-y-6 sm:grid-cols-4">
          {[
            ["Suppliers", s.suppliers, ""],
            ["Completed", s.completed, "text-[oklch(0.45_0.14_150)]"],
            ["In progress", s.in_progress, "text-primary-text"],
            ["Not started", s.not_started, ""],
            ["Low risk", s.low, ""],
            ["Medium risk", s.medium, "text-[oklch(0.55_0.14_65)]"],
            ["High risk", s.high, "text-destructive"],
          ].map(([l, n, tone]) => (
            <div key={l as string} className="flex flex-col gap-1 border-l pl-4">
              <dd className={cn("font-heading text-[2rem]/none", tone as string)}>{n as number}</dd>
              <dt className="text-muted-foreground text-xs">{l as string}</dt>
            </div>
          ))}
        </dl>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="rule-lead pb-3 text-base font-medium">By supplier</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[48rem] text-sm">
            <thead><tr className="text-muted-foreground border-b text-left text-xs"><th className="py-2 font-normal">Supplier</th><th className="py-2 font-normal">Requests</th><th className="py-2 font-normal">Response rate</th><th className="py-2 font-normal">Score</th><th className="py-2 font-normal">Sent</th><th className="py-2 font-normal">Status</th></tr></thead>
            <tbody>
              {data.vendors.map((v) => (
                <tr key={v.vendor.id ?? "none"} className="hover:bg-muted/50 border-b last:border-0">
                  <td className="py-3 font-medium">{v.vendor.id ? <Link className="hover:text-primary-text" href={`/projects/${slug}/requests/analysis?vendor=${v.vendor.id}`}>{v.vendor.name}</Link> : <span className="text-muted-foreground font-normal">{v.vendor.name}</span>}</td>
                  <td className="ref py-3">{v.approved}/{v.total}</td>
                  <td className="py-3">
                    <span className="flex items-center gap-2"><span className="bg-muted h-1.5 w-24 overflow-hidden rounded-full"><span className="bg-primary nx-grow block h-full" style={{ width: `${v.response_rate * 100}%` }} /></span><span className="ref text-xs">{Math.round(v.response_rate * 100)}%</span></span>
                  </td>
                  <td className="ref py-3">{v.score === null ? <span className="text-muted-foreground">Not assessed</span> : `${Math.round(v.score * 100)}%`}</td>
                  <td className="text-muted-foreground py-3">{longDate(v.sent_at)}</td>
                  <td className={cn("py-3 text-xs font-medium", STATUS[v.status][1])}>{STATUS[v.status][0]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
