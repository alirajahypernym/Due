"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2Icon, CircleIcon, PencilLineIcon, Trash2Icon, XIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { PersonAvatar } from "@/components/nx/person-avatar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { ago } from "@/lib/format";
import { type ReportComment, type ReportSection, reportsBase, useReportComments } from "@/lib/reports";
import { useMe } from "@/lib/queries";
import { cn } from "@/lib/utils";

export type PanelTab = "answer" | "comments";

export function SidePanel({ project, section, term, tab, onTab, onCloseTerm, canManage }: {
  project: string;
  section: ReportSection;
  term: string | null;
  tab: PanelTab;
  onTab: (t: PanelTab) => void;
  onCloseTerm: () => void;
  canManage: boolean;
}) {
  const tabs = [
    { key: "answer" as const, label: "Answer" },
    { key: "comments" as const, label: "Comments", n: section.comments },
  ];
  return (
    <aside className="bg-card flex min-h-0 flex-col rounded-xl border lg:sticky lg:top-4 lg:max-h-[calc(100svh-2rem)]">
      <div role="tablist" aria-label="Section panel" className="flex gap-1 border-b px-3">
        {tabs.map((t) => (
          <button key={t.key} role="tab" type="button" aria-selected={tab === t.key} onClick={() => onTab(t.key)} className={cn("relative flex items-center gap-1.5 px-2 pt-3 pb-2.5 text-sm transition-colors", tab === t.key ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
            {t.label}
            {!!t.n && <span className="ref bg-primary text-primary-foreground rounded-full px-1.5 text-[0.7rem]">{t.n}</span>}
            {tab === t.key && <motion.span layoutId="report-panel-tab" className="bg-foreground absolute inset-x-1 -bottom-px h-0.5 rounded-full" transition={{ type: "spring", duration: 0.35, bounce: 0.1 }} />}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={tab} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.16 }}>
            {tab === "answer" ? <AnswerTab project={project} section={section} term={term} onClose={onCloseTerm} /> : <Comments project={project} section={section} canManage={canManage} />}
          </motion.div>
        </AnimatePresence>
      </div>
    </aside>
  );
}

function AnswerTab({ project, section, term, onClose }: { project: string; section: ReportSection; term: string | null; onClose: () => void }) {
  const t = term ? section.terms[term] : null;
  const total = section.answered + section.empty;
  const pct = total ? Math.round((section.answered / total) * 100) : 0;
  if (!t) {
    return (
      <div className="flex flex-col gap-5 p-5">
        <div>
          <p className="text-muted-foreground text-xs">Answered in this section</p>
          <p className="font-heading mt-1 text-[2.4rem]/none">{pct}<span className="text-muted-foreground text-xl">%</span></p>
          <div className="bg-muted mt-3 flex h-1.5 overflow-hidden rounded-full">
            <motion.span className="h-full rounded-full bg-[oklch(0.627_0.194_149)]" initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.6, ease: [0.23, 1, 0.32, 1] }} />
          </div>
          <p className="text-muted-foreground mt-2 text-xs"><span className="ref text-foreground">{section.answered}</span> answers, <span className="ref text-foreground">{section.empty}</span> marked &ldquo;None identified&rdquo;</p>
        </div>
        <p className="text-muted-foreground text-sm/relaxed text-pretty">Click an answer in the report to see the question behind it and where it came from.</p>
        {section.item && (
          <Button variant="outline" className="h-8 justify-start text-sm" nativeButton={false} render={<Link href={`/projects/${project}/review/${section.item.id}`} />}>
            <PencilLineIcon data-icon="inline-start" /> Answer in the review
          </Button>
        )}
      </div>
    );
  }
  const projectLevel = t.scope !== "DOCUMENT_REVIEW";
  return (
    <div className="flex flex-col gap-4 p-5">
      <div className="flex items-start gap-2">
        <p className="text-muted-foreground flex-1 text-[0.7rem] font-medium tracking-[0.08em] uppercase">{t.scope === "DEFINED_TERM" ? "Defined term" : projectLevel ? "Project detail" : "Review answer"}</p>
        <button type="button" onClick={onClose} aria-label="Close answer" className="text-muted-foreground hover:text-foreground hover:bg-muted -mt-1 -mr-1 grid size-6 place-items-center rounded-md transition-colors"><XIcon className="size-3.5" /></button>
      </div>
      <p className="text-sm/snug font-medium text-pretty">{t.question}</p>
      <div className="bg-muted/60 rounded-lg px-3 py-2.5 text-sm/relaxed break-words whitespace-pre-wrap">{t.value}</div>
      {t.documents.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">
          {t.documents.map((d) => <li key={d.id} className="text-muted-foreground truncate">{d.name}</li>)}
        </ul>
      )}
      {t.description && <p className="text-muted-foreground text-xs/relaxed text-pretty">{t.description}</p>}
      <Button variant="outline" className="h-8 justify-start text-sm" nativeButton={false} render={<Link href={projectLevel || !section.item ? `/projects/${project}/reports/details` : `/projects/${project}/review/${section.item.id}`} />}>
        <PencilLineIcon data-icon="inline-start" /> Change this answer
      </Button>
    </div>
  );
}

function Comments({ project, section, canManage }: { project: string; section: ReportSection; canManage: boolean }) {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const template = section.template.id;
  const item = section.item?.id ?? null;
  const { data, isLoading } = useReportComments(project, template, item);
  const [body, setBody] = useState("");
  const [showResolved, setShowResolved] = useState(false);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["report-comments", project, template, item] });
    qc.invalidateQueries({ queryKey: ["report-section", project, template, item] });
    qc.invalidateQueries({ queryKey: ["report-tree", project] });
  };
  const post = useMutation({
    mutationFn: () => api.post(`${reportsBase(project)}/${template}/comments`, { body, item }),
    onSuccess: () => { setBody(""); refresh(); },
    onError: (e) => toast.error(e.message),
  });
  const resolve = useMutation({
    mutationFn: (c: ReportComment) => api.patch(`${reportsBase(project)}/comments/${c.id}`, { resolved: !c.resolved_at }),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (c: ReportComment) => api.delete(`${reportsBase(project)}/comments/${c.id}`),
    onSuccess: () => { refresh(); toast.success("Comment deleted"); },
  });
  const open = (data ?? []).filter((c) => !c.resolved_at);
  const resolved = (data ?? []).filter((c) => c.resolved_at);
  const list = showResolved ? [...open, ...resolved] : open;

  return (
    <div className="flex flex-col">
      <form className="border-b p-4" onSubmit={(e) => { e.preventDefault(); if (body.trim()) post.mutate(); }}>
        <Textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="Comment on this section" rows={3} maxLength={5000} className="resize-none text-sm" onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && body.trim()) post.mutate(); }} />
        <div className="mt-2 flex items-center justify-between">
          <span className="text-muted-foreground text-[0.7rem]">⌘ Enter to post</span>
          <Button type="submit" className="h-7 px-3 text-xs active:scale-[0.97]" disabled={!body.trim() || post.isPending}>Comment</Button>
        </div>
      </form>
      {isLoading ? (
        <p className="text-muted-foreground p-5 text-sm">Loading…</p>
      ) : list.length === 0 ? (
        <p className="text-muted-foreground px-5 py-8 text-center text-sm">No open comments on this section.</p>
      ) : (
        <ul className="flex flex-col">
          <AnimatePresence initial={false}>
            {list.map((c) => (
              <motion.li key={c.id} layout initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className={cn("group border-b px-4 py-3 last:border-0", c.resolved_at && "opacity-60")}>
                <div className="flex items-center gap-2">
                  <PersonAvatar name={c.user.name} size="xs" />
                  <span className="truncate text-sm font-medium">{c.user.name}</span>
                  <span className="text-muted-foreground text-xs">{ago(c.created_at)}</span>
                  <span className="ml-auto flex gap-0.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                    <button type="button" onClick={() => resolve.mutate(c)} aria-label={c.resolved_at ? "Reopen" : "Resolve"} title={c.resolved_at ? "Reopen" : "Resolve"} className="text-muted-foreground hover:text-foreground hover:bg-muted grid size-6 place-items-center rounded-md transition-colors">
                      {c.resolved_at ? <CircleIcon className="size-3.5" /> : <CheckCircle2Icon className="size-3.5" />}
                    </button>
                    {(c.user.id === me?.id || canManage) && (
                      <button type="button" onClick={() => remove.mutate(c)} aria-label="Delete comment" title="Delete" className="text-muted-foreground hover:text-destructive hover:bg-muted grid size-6 place-items-center rounded-md transition-colors"><Trash2Icon className="size-3.5" /></button>
                    )}
                  </span>
                </div>
                <p className="mt-1.5 text-sm/relaxed break-words whitespace-pre-wrap">{c.body}</p>
                {c.resolved_at && <p className="text-muted-foreground mt-1 text-xs">Resolved by {c.resolved_by}</p>}
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
      {resolved.length > 0 && (
        <button type="button" onClick={() => setShowResolved((s) => !s)} className="text-muted-foreground hover:text-foreground px-4 py-3 text-left text-xs underline-offset-4 hover:underline">
          {showResolved ? "Hide resolved" : `Show ${resolved.length} resolved`}
        </button>
      )}
    </div>
  );
}
