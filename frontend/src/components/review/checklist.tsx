"use client";

import { ChevronDownIcon, PlusIcon, XIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { type Input, type Question, type Section, conditionHolds } from "@/lib/review";
import { cn } from "@/lib/utils";

import { AnswerField } from "./answer-field";

const ease = [0.23, 1, 0.32, 1] as const;

type Ctx = {
  questions: Record<string, Question>;
  values: Record<string, unknown>;
  disabled: boolean;
  save: (questionId: string, value: unknown, row?: string) => Promise<void>;
};

function newRowId() {
  return Math.random().toString(36).slice(2, 12);
}

/** Questions a reviewer can see right now (branches open per answers). */
export function visibleQuestionIds(inputs: Input[], c: Pick<Ctx, "values" | "questions">): string[] {
  const out: string[] = [];
  for (const i of inputs) {
    if (i.type === "question") out.push(i.question_id);
    else if (i.type === "collection") out.push(i.question_id);
    else if (i.conditions.every((cond) => conditionHolds(cond, c.values, c.questions))) out.push(...visibleQuestionIds(i.children, c));
  }
  return out;
}

function Inputs({ inputs, ctx }: { inputs: Input[]; ctx: Ctx }) {
  return (
    <>
      {inputs.map((i) => {
        if (i.type === "question") {
          const q = ctx.questions[i.question_id];
          if (!q) return null;
          return (
            <div key={i.question_id} className="border-b last:border-0">
              <AnswerField question={q} value={ctx.values[`:${q.id}`]} disabled={ctx.disabled} onSave={(v) => ctx.save(q.id, v)} />
            </div>
          );
        }
        if (i.type === "collection") return <Collection key={i.question_id} input={i} ctx={ctx} />;
        const open = i.conditions.every((c) => conditionHolds(c, ctx.values, ctx.questions));
        return (
          <AnimatePresence key={i.id} initial={false}>
            {open && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.24, ease }}
                className="overflow-hidden"
              >
                <div className="border-primary/30 ml-1 border-l-2 pl-4">
                  <Inputs inputs={i.children} ctx={ctx} />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        );
      })}
    </>
  );
}

function Collection({ input, ctx }: { input: Extract<Input, { type: "collection" }>; ctx: Ctx }) {
  const q = ctx.questions[input.question_id];
  const rows = (ctx.values[`:${input.question_id}`] as string[]) ?? [];
  const items = (input.items.length ? input.items : (q?.items ?? [])).map((id) => ctx.questions[id]).filter(Boolean);
  if (!q) return null;
  return (
    <div className="flex flex-col gap-2 border-b py-3.5 last:border-0">
      <p className="text-sm/snug font-medium">{q.text}</p>
      {q.description && <p className="text-muted-foreground text-xs/relaxed">{q.description}</p>}
      <AnimatePresence initial={false}>
        {rows.map((row, n) => (
          <motion.div
            key={row}
            layout
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease }}
            className="bg-muted/40 relative rounded-lg border p-3"
          >
            <div className="mb-1 flex items-center justify-between">
              <span className="text-muted-foreground text-xs">#{n + 1}</span>
              {!ctx.disabled && (
                <Button variant="ghost" size="icon-sm" aria-label={`Remove row ${n + 1}`} onClick={() => ctx.save(q.id, rows.filter((r) => r !== row))}>
                  <XIcon />
                </Button>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {items.map((iq) => (
                <div key={iq.id} className="flex min-w-0 flex-col gap-1">
                  <span className="text-muted-foreground text-xs">{iq.text}</span>
                  <AnswerField compact question={iq} value={ctx.values[`${row}:${iq.id}`]} disabled={ctx.disabled} onSave={(v) => ctx.save(iq.id, v, row)} />
                </div>
              ))}
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
      {!ctx.disabled && (
        <Button variant="outline" className="h-7 w-fit px-2.5 text-sm" onClick={() => ctx.save(q.id, [...rows, newRowId()])}>
          <PlusIcon data-icon="inline-start" /> Add {rows.length ? "another" : "an entry"}
        </Button>
      )}
    </div>
  );
}

export function Checklist({ sections, ...ctx }: Ctx & { sections: Section[] }) {
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const progress = useMemo(
    () =>
      sections.map((s) => {
        const ids = visibleQuestionIds(s.inputs, ctx);
        const answered = ids.filter((id) => {
          const v = ctx.values[`:${id}`];
          return v !== undefined && v !== null && !(Array.isArray(v) && v.length === 0);
        }).length;
        return { id: s.id, total: ids.length, answered };
      }),
    [sections, ctx],
  );
  return (
    <div className="flex flex-col gap-3">
      {sections.map((s, n) => {
        const p = progress[n];
        const isClosed = closed.has(s.id);
        return (
          <section key={s.id} className="rounded-xl border">
            <button
              type="button"
              onClick={() => setClosed((c) => { const x = new Set(c); if (x.has(s.id)) x.delete(s.id); else x.add(s.id); return x; })}
              aria-expanded={!isClosed}
              className="hover:bg-muted/40 flex w-full items-center gap-3 rounded-t-xl px-4 py-3 text-left transition-colors"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{s.title}</span>
                <span className="text-muted-foreground text-xs">
                  {p.answered} of {p.total} answered{s.kind === "key_issues" ? " · these decide which risks are suggested" : ""}
                </span>
              </span>
              <span className="bg-muted h-1 w-16 overflow-hidden rounded-full">
                <span className="bg-primary block h-full rounded-full transition-[width] duration-500 ease-out" style={{ width: `${p.total ? (p.answered / p.total) * 100 : 0}%` }} />
              </span>
              <ChevronDownIcon className={cn("text-muted-foreground size-4 transition-transform duration-200", isClosed && "-rotate-90")} />
            </button>
            <AnimatePresence initial={false}>
              {!isClosed && (
                <motion.div initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} transition={{ duration: 0.25, ease }} className="overflow-hidden">
                  <div className="border-t px-4">
                    <Inputs inputs={s.inputs} ctx={ctx} />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </section>
        );
      })}
    </div>
  );
}
