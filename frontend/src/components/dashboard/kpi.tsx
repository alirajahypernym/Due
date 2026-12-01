"use client";

import { ArrowDownRightIcon, ArrowRightIcon, ArrowUpRightIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

import { CountUp } from "./count-up";
import { Sparkline } from "./sparkline";

export function Kpi({
  label,
  value,
  suffix,
  sub,
  spark,
  color,
  delta,
  deltaGood = "up",
  href,
  index = 0,
  children,
}: {
  label: string;
  value: number;
  suffix?: string;
  sub?: ReactNode;
  spark?: number[];
  color?: string;
  delta?: { now: number; before: number } | null;
  deltaGood?: "up" | "down" | "neutral";
  href?: string;
  index?: number;
  children?: ReactNode;
}) {
  const change = delta ? delta.now - delta.before : 0;
  const good = deltaGood === "up" ? change >= 0 : change <= 0;
  const tone = deltaGood === "neutral" ? "bg-muted text-muted-foreground" : good ? "bg-[oklch(0.627_0.194_149/0.12)] text-[oklch(0.45_0.14_150)] dark:text-success" : "bg-destructive/10 text-destructive";
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="text-muted-foreground text-xs">{label}</span>
        {href && <ArrowRightIcon className="text-muted-foreground size-3.5 -translate-x-1 opacity-0 transition-[opacity,transform] duration-200 group-hover:translate-x-0 group-hover:opacity-100" />}
      </div>
      <div className="flex items-baseline gap-1.5">
        <CountUp value={value} className="font-heading text-[2.6rem]/none tracking-[-0.02em]" />
        {suffix && <span className="text-muted-foreground font-heading text-xl">{suffix}</span>}
        {delta && delta.before + delta.now > 0 && change !== 0 && (
          <span className={cn("ml-auto inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[0.7rem] font-medium", tone)} title={`${change > 0 ? "Up" : "Down"} ${Math.abs(change)} on the previous period (${delta.before})`}>
            {change > 0 ? <ArrowUpRightIcon className="size-3" /> : <ArrowDownRightIcon className="size-3" />}
            {Math.abs(change)}
          </span>
        )}
      </div>
      {spark && <Sparkline data={spark} color={color} />}
      {children}
      {sub && <div className="text-muted-foreground mt-auto text-xs">{sub}</div>}
    </>
  );
  const cls = "group nx-rise hover-lift bg-card relative flex min-h-40 flex-col gap-2.5 rounded-xl border p-4 text-left";
  const style = { ["--nx-delay" as string]: `${index * 60}ms` };
  return href ? (
    <Link href={href} className={cn(cls, "hover:border-foreground/15 focus-visible:ring-ring/40 outline-none focus-visible:ring-2")} style={style}>
      {body}
    </Link>
  ) : (
    <div className={cls} style={style}>{body}</div>
  );
}

/** A thin ring for a share of a whole. */
export function MiniRing({ value, color = "var(--viz-3)" }: { value: number; color?: string }) {
  const r = 15;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 36 36" className="size-9 -rotate-90" aria-hidden>
      <circle cx="18" cy="18" r={r} fill="none" stroke="var(--viz-rest)" strokeWidth="4" />
      <circle cx="18" cy="18" r={r} fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value)} className="nx-draw" style={{ ["--nx-c" as string]: c }} />
    </svg>
  );
}
