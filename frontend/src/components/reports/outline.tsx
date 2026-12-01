"use client";

import { ChevronRightIcon, FileTextIcon, LayersIcon, MessageSquareIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

import type { ReportTree } from "@/lib/reports";
import { STATUS_LABEL } from "@/lib/review";
import { cn } from "@/lib/utils";

export type ReportPick = { template: string; item: string | null };
const ease = [0.23, 1, 0.32, 1] as const;
const DOT = { TO_REVIEW: "bg-foreground/25", IN_PROGRESS: "bg-primary", REVIEWED: "bg-[oklch(0.627_0.194_149)]" } as const;

/** Flattens the tree in reading order, for next/previous and the full export. */
export function flatten(tree: ReportTree): (ReportPick & { chapter: string | null; title: string; subtitle: string | null })[] {
  return [
    ...tree.project.map((t) => ({ template: t.id, item: null, chapter: null, title: t.name, subtitle: null })),
    ...tree.chapters.flatMap((c) => c.templates.flatMap((t) => t.documents.map((d) => ({ template: t.id, item: d.id, chapter: c.name, title: t.name, subtitle: d.name })))),
  ];
}

export function Outline({ tree, pick, onPick, filter }: { tree: ReportTree; pick: ReportPick | null; onPick: (p: ReportPick) => void; filter: string }) {
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const f = filter.trim().toLowerCase();
  const match = (s: string) => !f || s.toLowerCase().includes(f);
  const is = (t: string, i: string | null) => pick?.template === t && pick?.item === i;
  const toggle = (id: string) => setClosed((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const row = (key: string, active: boolean, onClick: () => void, children: React.ReactNode, depth = 0) => (
    <li key={key}>
      <button type="button" onClick={onClick} aria-current={active ? "true" : undefined} className={cn("group relative flex w-full items-center gap-2 rounded-md py-1.5 pr-2 text-left text-sm transition-colors", depth ? "pl-7" : "pl-2", active ? "text-foreground" : "text-muted-foreground hover:text-foreground hover:bg-muted/60")}>
        {active && <motion.span layoutId="report-pick" className="bg-muted absolute inset-0 rounded-md" transition={{ type: "spring", duration: 0.3, bounce: 0.1 }} />}
        <span className="relative flex min-w-0 flex-1 items-center gap-2">{children}</span>
      </button>
    </li>
  );

  const chapters = tree.chapters
    .map((c) => ({ ...c, templates: c.templates.map((t) => ({ ...t, documents: t.documents.filter((d) => match(d.name) || match(t.name) || match(c.name)) })).filter((t) => t.documents.length) }))
    .filter((c) => c.templates.length);
  const project = tree.project.filter((t) => match(t.name));

  return (
    <nav aria-label="Report outline" className="flex flex-col gap-4 text-sm">
      {project.length > 0 && (
        <div>
          <p className="text-muted-foreground mb-1 px-2 text-[0.7rem] font-medium tracking-[0.08em] uppercase">Project</p>
          <ul>
            {project.map((t) => row(t.id, is(t.id, null), () => onPick({ template: t.id, item: null }), <>
              <LayersIcon className="size-3.5 shrink-0" />
              <span className="truncate">{t.name}</span>
              {t.comments > 0 && <Count n={t.comments} />}
            </>))}
          </ul>
        </div>
      )}
      {chapters.map((c) => {
        const open = !closed.has(c.id) || !!f;
        const n = c.templates.reduce((a, t) => a + t.documents.length, 0);
        return (
          <div key={c.id}>
            <button type="button" onClick={() => toggle(c.id)} aria-expanded={open} className="text-muted-foreground hover:text-foreground flex w-full items-center gap-1.5 px-2 py-1 text-[0.7rem] font-medium tracking-[0.08em] uppercase transition-colors">
              <ChevronRightIcon className={cn("size-3 transition-transform duration-200", open && "rotate-90")} />
              <span className="flex-1 truncate text-left">{c.name}</span>
              <span className="ref font-normal tracking-normal">{n}</span>
            </button>
            <AnimatePresence initial={false}>
              {open && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22, ease }} className="overflow-hidden">
                  {c.templates.map((t) => (
                    <div key={t.id} className="mt-1">
                      <p className="text-foreground/80 flex items-center gap-2 px-2 py-1 text-[0.8rem] font-medium"><FileTextIcon className="text-muted-foreground size-3.5 shrink-0" /><span className="truncate" title={t.name}>{t.name.replace(/ - Review Summary$/, "")}</span></p>
                      <ul>
                        {t.documents.map((d) => row(`${t.id}-${d.id}`, is(t.id, d.id), () => onPick({ template: t.id, item: d.id }), <>
                          <span className={cn("size-1.5 shrink-0 rounded-full", DOT[d.review_status])} title={STATUS_LABEL[d.review_status]} />
                          <span className="truncate">{d.name}</span>
                          {d.comments > 0 && <Count n={d.comments} />}
                        </>, 1))}
                      </ul>
                    </div>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
      {!project.length && !chapters.length && <p className="text-muted-foreground px-2 py-6 text-center text-sm">Nothing matches.</p>}
    </nav>
  );
}

function Count({ n }: { n: number }) {
  return (
    <span className="text-muted-foreground ml-auto flex shrink-0 items-center gap-0.5 text-[0.7rem]" title={`${n} open comment${n === 1 ? "" : "s"}`}>
      <MessageSquareIcon className="size-3" />
      <span className="ref">{n}</span>
    </span>
  );
}
