"use client";

import { format, parseISO } from "date-fns";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import type { Dashboard } from "@/lib/dashboard";
import { sum } from "@/lib/dashboard";
import { STATUS_META, type RfiStatus } from "@/lib/rfi";
import { cn } from "@/lib/utils";

import { ChartCard, ChartTooltip, Segmented } from "./chart-card";
import { CountUp } from "./count-up";

const AXIS = { fontSize: 11, fill: "var(--muted-foreground)" };

type TrendKey = "requests" | "documents";
const TREND: Record<TrendKey, { a: { key: "raised" | "uploads"; label: string; color: string }; b: { key: "approved" | "reviewed"; label: string; color: string } }> = {
  requests: { a: { key: "raised", label: "Requests raised", color: "var(--viz-1)" }, b: { key: "approved", label: "Requests approved", color: "var(--viz-3)" } },
  documents: { a: { key: "uploads", label: "Documents uploaded", color: "var(--viz-1)" }, b: { key: "reviewed", label: "Documents reviewed", color: "var(--viz-3)" } },
};

/** Throughput: what came in against what got done, week by week. One axis,
 * two series of the same unit. */
export function TrendChart({ data }: { data: Dashboard }) {
  const [kind, setKind] = useState<TrendKey>("requests");
  const t = TREND[kind];
  const rows = data.range.labels.map((w, i) => ({ week: w, a: data.trend[t.a.key][i] ?? 0, b: data.trend[t.b.key][i] ?? 0 }));
  const legend = [t.a, t.b].map((s) => ({ ...s, total: sum(data.trend[s.key]) }));
  return (
    <ChartCard
      title="Throughput"
      sub={`Week by week, last ${data.range.weeks} weeks`}
      control={<Segmented label="Throughput series" value={kind} onChange={setKind} options={[{ value: "requests", label: "Requests" }, { value: "documents", label: "Documents" }]} />}
      table={
        <table className="w-full text-xs">
          <thead><tr className="text-muted-foreground border-b text-left"><th className="py-1.5 font-normal">Week of</th><th className="py-1.5 font-normal">{t.a.label}</th><th className="py-1.5 font-normal">{t.b.label}</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.week} className="border-b last:border-0"><td className="py-1">{format(parseISO(r.week), "d MMM")}</td><td className="ref py-1">{r.a}</td><td className="ref py-1">{r.b}</td></tr>)}</tbody>
        </table>
      }
      className="xl:col-span-2"
    >
      <div className="mb-3 flex flex-wrap gap-5">
        {legend.map((l) => (
          <span key={l.key} className="flex items-center gap-2 text-xs">
            <span className="h-0.5 w-4 rounded-full" style={{ background: l.color }} />
            <span className="text-muted-foreground">{l.label}</span>
            <span className="ref font-medium">{l.total}</span>
          </span>
        ))}
      </div>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart key={kind} data={rows} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
            <defs>
              {[t.a, t.b].map((s, i) => (
                <linearGradient key={s.key} id={`trend-${i}`} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor={s.color} stopOpacity={0.18} />
                  <stop offset="100%" stopColor={s.color} stopOpacity={0} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid vertical={false} stroke="var(--viz-grid)" />
            <XAxis dataKey="week" tickFormatter={(w) => format(parseISO(w), "d MMM")} tick={AXIS} tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis allowDecimals={false} tick={AXIS} tickLine={false} axisLine={false} width={40} />
            <Tooltip
              cursor={{ stroke: "var(--foreground)", strokeOpacity: 0.15, strokeWidth: 1 }}
              content={({ active, payload, label }) =>
                active && payload?.length ? (
                  <ChartTooltip title={`Week of ${format(parseISO(String(label)), "d MMM yyyy")}`} rows={[{ label: t.a.label, value: payload[0]?.value as number, color: t.a.color }, { label: t.b.label, value: payload[1]?.value as number, color: t.b.color }]} />
                ) : null
              }
            />
            <Area type="monotone" dataKey="a" stroke={t.a.color} strokeWidth={2} fill="url(#trend-0)" activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }} animationDuration={900} />
            <Area type="monotone" dataKey="b" stroke={t.b.color} strokeWidth={2} fill="url(#trend-1)" activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }} animationDuration={900} animationBegin={150} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

const STATUS_COLOR: Record<RfiStatus, string> = { NOT_STARTED: "var(--viz-rest)", IN_PROGRESS: "var(--viz-1)", COMPLETED: "var(--viz-4)", APPROVED: "var(--viz-3)" };
const ORDER: RfiStatus[] = ["APPROVED", "COMPLETED", "IN_PROGRESS", "NOT_STARTED"];

/** Requests by status: a share of a whole. Clicking a segment or its legend row
 * opens the requests of the only project in view, or the list of projects. */
export function StatusDonut({ data, onPick }: { data: Dashboard; onPick: (s: RfiStatus) => void }) {
  const [hover, setHover] = useState<RfiStatus | null>(null);
  const rows = ORDER.map((s) => ({ status: s, label: STATUS_META[s].label, value: data.requests_by_status[s] ?? 0 }));
  const total = sum(rows.map((r) => r.value));
  const shown = hover ? rows.find((r) => r.status === hover)! : null;
  return (
    <ChartCard title="Requests by status" sub="Click a status to see those requests" table={<table className="w-full text-xs"><tbody>{rows.map((r) => <tr key={r.status} className="border-b last:border-0"><td className="py-1.5">{r.label}</td><td className="ref py-1.5 text-right">{r.value}</td></tr>)}</tbody></table>} index={1}>
      {total === 0 ? (
        <p className="text-muted-foreground py-10 text-center text-sm">No requests yet.</p>
      ) : (
        <div className="flex flex-col items-center gap-5 sm:flex-row lg:flex-col 2xl:flex-row">
          <div className="relative size-44 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={rows} dataKey="value" nameKey="label" innerRadius="70%" outerRadius="100%" paddingAngle={1.5} cornerRadius={4} stroke="var(--card)" strokeWidth={2} startAngle={90} endAngle={-270} animationDuration={900} onMouseLeave={() => setHover(null)}>
                  {rows.map((r) => (
                    <Cell key={r.status} fill={STATUS_COLOR[r.status]} className="cursor-pointer outline-none transition-opacity duration-150" opacity={hover && hover !== r.status ? 0.35 : 1} onMouseEnter={() => setHover(r.status)} onClick={() => onPick(r.status)} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
              <span>
                <span className="font-heading block text-[2.2rem]/none"><CountUp value={shown ? shown.value : total} /></span>
                <span className="text-muted-foreground text-xs">{shown ? shown.label.toLowerCase() : "requests"}</span>
              </span>
            </div>
          </div>
          <ul className="flex w-full flex-col gap-0.5">
            {rows.map((r) => (
              <li key={r.status}>
                <button type="button" onMouseEnter={() => setHover(r.status)} onMouseLeave={() => setHover(null)} onClick={() => onPick(r.status)} className={cn("hover:bg-muted flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm transition-colors", hover === r.status && "bg-muted")}>
                  <span className="size-2.5 rounded-[3px]" style={{ background: STATUS_COLOR[r.status], boxShadow: r.status === "NOT_STARTED" ? "inset 0 0 0 1px var(--border)" : undefined }} />
                  <span className="flex-1 whitespace-nowrap">{r.label}</span>
                  <span className="ref text-muted-foreground text-xs">{total ? Math.round((r.value / total) * 100) : 0}%</span>
                  <span className="ref w-6 text-right font-medium">{r.value}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </ChartCard>
  );
}

const LEVEL = [
  { key: "HIGH", label: "High", color: "var(--destructive)" },
  { key: "MEDIUM", label: "Medium", color: "var(--viz-4)" },
  { key: "LOW", label: "Low", color: "var(--viz-1)" },
] as const;

/** Open risks: by level (status colors, labelled) and by category (one hue, sorted). */
export function RiskPanel({ data }: { data: Dashboard }) {
  const router = useRouter();
  const levels = LEVEL.map((l) => ({ ...l, value: data.risks.by_level[l.key] }));
  const total = sum(levels.map((l) => l.value));
  const go = () => {
    if (data.projects.length === 1) router.push(`/projects/${data.projects[0].slug}/risks`);
  };
  return (
    <ChartCard title="Open risks" sub={data.projects.length === 1 ? "Click to open the register" : "Across the projects in view"} index={2} table={<table className="w-full text-xs"><tbody>{[...levels.map((l) => [l.label, l.value] as const), ...data.risks.by_category.map((c) => [c.label, c.count] as const)].map(([l, v]) => <tr key={l} className="border-b last:border-0"><td className="py-1.5">{l}</td><td className="ref py-1.5 text-right">{v}</td></tr>)}</tbody></table>}>
      {total === 0 ? (
        <p className="text-muted-foreground py-10 text-center text-sm">No open risks.</p>
      ) : (
        <div className="flex flex-col gap-5">
          <div>
            <div className="flex h-3 gap-[2px] overflow-hidden rounded-full">
              {levels.filter((l) => l.value).map((l) => (
                <button key={l.key} type="button" onClick={go} title={`${l.label}: ${l.value}`} className="nx-grow h-full rounded-[3px] transition-opacity hover:opacity-80" style={{ width: `${(l.value / total) * 100}%`, background: l.color }} aria-label={`${l.label} risks: ${l.value}`} />
              ))}
            </div>
            <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {levels.map((l) => (
                <li key={l.key} className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: l.color }} /><span className="text-muted-foreground">{l.label}</span><span className="ref font-medium">{l.value}</span></li>
              ))}
            </ul>
          </div>
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.risks.by_category} layout="vertical" margin={{ top: 0, right: 20, left: 0, bottom: 0 }} barCategoryGap={6}>
                <XAxis type="number" hide allowDecimals={false} />
                <YAxis type="category" dataKey="label" tick={AXIS} tickLine={false} axisLine={false} width={120} />
                <Tooltip cursor={{ fill: "var(--muted)" }} content={({ active, payload }) => (active && payload?.length ? <ChartTooltip title={String(payload[0].payload.label)} rows={[{ label: "Open risks", value: payload[0].value as number, color: "var(--viz-1)" }]} /> : null)} />
                <Bar dataKey="count" fill="var(--viz-1)" radius={[0, 4, 4, 0]} maxBarSize={14} animationDuration={800} label={{ position: "right", fontSize: 11, fill: "var(--muted-foreground)" }} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </ChartCard>
  );
}
