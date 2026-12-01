"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LockIcon, PlusIcon } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { toast } from "sonner";

import { api } from "@/lib/api";
import { STATUSES, type Task, type TaskStatus, positionBetween, taskBase } from "@/lib/tasks";
import { cn } from "@/lib/utils";

import { TaskCardBody } from "./parts";

type Drop = { status: TaskStatus; index: number } | null;
type List = { results: Task[]; can_create: boolean; manages_all: boolean };

export function Board({ project, tasks, queryKey, onOpen, onCreate, canCreate }: { project: string; tasks: Task[]; queryKey: unknown[]; onOpen: (n: number) => void; onCreate: (s: TaskStatus) => void; canCreate: boolean }) {
  const qc = useQueryClient();
  const reduce = useReducedMotion();
  const [dragging, setDragging] = useState<Task | null>(null);
  const [drop, setDrop] = useState<Drop>(null);
  const columns = STATUSES.map((s) => ({ ...s, tasks: tasks.filter((t) => t.status === s.id).sort((a, b) => a.position - b.position || a.number - b.number) }));

  const move = useMutation({
    mutationFn: ({ task, status, position }: { task: Task; status: TaskStatus; position: number }) => api.post(`${taskBase(project)}/${task.number}/move`, { status, position }),
    onMutate: async ({ task, status, position }) => {
      await qc.cancelQueries({ queryKey });
      const prev = qc.getQueryData<List>(queryKey);
      qc.setQueryData<List>(queryKey, (old) => old && { ...old, results: old.results.map((t) => (t.id === task.id ? { ...t, status, position } : t)) });
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(queryKey, ctx.prev);
      toast.error(e instanceof Error ? e.message : "The task didn't move.");
    },
    onSettled: (_d, _e, v) => {
      qc.invalidateQueries({ queryKey: ["tasks", project] });
      qc.invalidateQueries({ queryKey: ["task", project, v.task.number] });
    },
  });

  const finish = () => {
    if (dragging && drop) {
      const col = columns.find((c) => c.id === drop.status)!.tasks.filter((t) => t.id !== dragging.id);
      const before = col[drop.index - 1]?.position;
      const after = col[drop.index]?.position;
      const position = positionBetween(before, after);
      const origin = columns.find((c) => c.id === dragging.status)!.tasks.findIndex((t) => t.id === dragging.id);
      const changed = dragging.status !== drop.status || drop.index !== origin;
      const crossesDone = (drop.status === "DONE" || dragging.status === "DONE") && drop.status !== dragging.status;
      if (crossesDone && !dragging.can.approve) toast.error("Only the task's creator or a task manager can approve or reopen it.");
      else if (changed) move.mutate({ task: dragging, status: drop.status, position });
    }
    setDragging(null);
    setDrop(null);
  };

  const overCard = (e: React.DragEvent, status: TaskStatus, index: number) => {
    e.preventDefault();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const i = e.clientY > r.top + r.height / 2 ? index + 1 : index;
    if (drop?.status !== status || drop.index !== i) setDrop({ status, index: i });
  };

  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-2 md:mx-0 md:px-0">
      <div className="grid min-w-[60rem] grid-cols-4 gap-3">
        {columns.map((col) => {
          // The dragged card stays in the DOM (removing a drag source cancels
          // the drag); drop indexes count the other cards only.
          const others = col.tasks.filter((t) => t.id !== dragging?.id);
          const isTarget = drop?.status === col.id;
          return (
            <section
              key={col.id}
              aria-label={col.label}
              onDragOver={(e) => { if (!dragging) return; e.preventDefault(); if (!isTarget) setDrop({ status: col.id, index: others.length }); }}
              onDrop={(e) => { e.preventDefault(); finish(); }}
              className={cn("bg-muted/45 flex min-h-[22rem] flex-col gap-2 rounded-xl p-2 transition-colors duration-150", isTarget && "bg-primary/[0.06] ring-primary/25 ring-1")}
            >
              <header className="flex items-center gap-2 px-1.5 pt-1 pb-1">
                <span className={cn("size-2 rounded-full", col.dot)} />
                <h3 className="text-[0.8125rem] font-medium">{col.label}</h3>
                <span className="ref text-muted-foreground text-xs tabular-nums">{col.tasks.length}</span>
                {canCreate && (col.id === "TODO" || col.id === "IN_PROGRESS") && (
                  <button type="button" onClick={() => onCreate(col.id)} className="text-muted-foreground hover:text-foreground hover:bg-background ml-auto grid size-6 place-items-center rounded-md transition-colors" aria-label={`New task in ${col.label}`}>
                    <PlusIcon className="size-3.5" />
                  </button>
                )}
              </header>
              <ol className="flex flex-col gap-2">
                <AnimatePresence initial={false}>
                  {col.tasks.map((t) => {
                    const i = others.indexOf(t);
                    return (
                    <motion.li
                      key={t.id}
                      layout={!reduce}
                      initial={{ opacity: 0, scale: 0.98 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.98 }}
                      transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                      className="relative"
                    >
                      {isTarget && i >= 0 && drop?.index === i && <DropLine />}
                      <button
                        type="button"
                        draggable={t.can.move}
                        onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(t.number)); setDragging(t); }}
                        onDragEnd={() => { setDragging(null); setDrop(null); }}
                        onDragOver={(e) => { if (dragging && i >= 0) overCard(e, col.id, i); }}
                        onClick={() => onOpen(t.number)}
                        className={cn(
                          "bg-background group flex w-full flex-col gap-2 rounded-lg px-3 py-2.5 text-left shadow-[0_1px_0_oklch(0_0_0/0.04)] ring-1 ring-[var(--border)] transition-[box-shadow,transform,opacity] duration-150",
                          "hover:ring-foreground/15 hover:shadow-[0_4px_14px_-6px_oklch(0.2_0.03_265/0.18)] active:scale-[0.99]",
                          t.can.move ? "cursor-grab active:cursor-grabbing" : "cursor-pointer",
                          dragging?.id === t.id && "opacity-40",
                        )}
                      >
                        <TaskCardBody task={t} />
                        {!t.can.move && <LockIcon className="text-muted-foreground/50 absolute top-2.5 right-2.5 size-3 opacity-0 transition-opacity group-hover:opacity-100" aria-label="You can't move this task" />}
                      </button>
                    </motion.li>
                    );
                  })}
                </AnimatePresence>
                {isTarget && drop && drop.index >= others.length && <li className="relative h-2"><DropLine /></li>}
              </ol>
              {col.tasks.length === 0 && !isTarget && <p className="text-muted-foreground/80 px-2 py-6 text-center text-xs">{col.hint}</p>}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function DropLine() {
  return <span className="bg-primary absolute -top-[5px] right-1 left-1 h-0.5 rounded-full shadow-[0_0_0_3px_oklch(0.5574_0.1777_263.15/0.15)]" aria-hidden />;
}
