"use client";

import { TableIcon, BarChart3Icon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useState } from "react";

import { cn } from "@/lib/utils";

/** A chart panel with a title, an optional control, and a table view of the
 * same numbers (needed where light-mode series sit under 3:1 contrast). */
export function ChartCard({ title, sub, control, table, children, className, index = 0 }: { title: string; sub?: ReactNode; control?: ReactNode; table?: ReactNode; children: ReactNode; className?: string; index?: number }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className={cn("nx-rise bg-card flex min-w-0 flex-col gap-4 rounded-xl border p-5", className)} style={{ ["--nx-delay" as string]: `${120 + index * 60}ms` }}>
      <header className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-medium">{title}</h2>
          {sub && <p className="text-muted-foreground mt-0.5 text-xs">{sub}</p>}
        </div>
        {control}
        {table && (
          <button type="button" onClick={() => setAsTable((t) => !t)} aria-pressed={asTable} aria-label={asTable ? "Show chart" : "Show as table"} title={asTable ? "Show chart" : "Show as table"} className="text-muted-foreground hover:text-foreground hover:bg-muted grid size-7 place-items-center rounded-md transition-colors">
            {asTable ? <BarChart3Icon className="size-3.5" /> : <TableIcon className="size-3.5" />}
          </button>
        )}
      </header>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={asTable ? "t" : "c"} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }} className="min-w-0">
          {asTable && table ? table : children}
        </motion.div>
      </AnimatePresence>
    </section>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="bg-muted flex gap-0.5 rounded-md p-0.5">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)} className={cn("relative rounded-[5px] px-2.5 py-1 text-xs transition-colors", value === o.value ? "text-foreground font-medium" : "text-muted-foreground hover:text-foreground")}>
          {value === o.value && <motion.span layoutId={`seg-${label}`} className="bg-background absolute inset-0 rounded-[5px] shadow-xs" transition={{ type: "spring", duration: 0.3, bounce: 0.1 }} />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function ChartTooltip({ title, rows }: { title: string; rows: { label: string; value: ReactNode; color?: string }[] }) {
  return (
    <div className="bg-popover min-w-40 rounded-lg border px-3 py-2 text-xs shadow-[0_12px_28px_-14px_oklch(0.2_0.05_264/0.4)]">
      <p className="text-muted-foreground mb-1.5">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center gap-2 py-0.5">
          {r.color && <span className="size-2 rounded-full" style={{ background: r.color }} />}
          <span className="flex-1">{r.label}</span>
          <span className="ref text-foreground font-medium">{r.value}</span>
        </p>
      ))}
    </div>
  );
}
