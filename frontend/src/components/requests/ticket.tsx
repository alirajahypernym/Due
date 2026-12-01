"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import {
  AtSignIcon,
  BellIcon,
  BellRingIcon,
  CheckCircle2Icon,
  LockIcon,
  MoreHorizontalIcon,
  PaperclipIcon,
  RotateCcwIcon,
  SendIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { DatePicker } from "@/components/date-picker";
import { ConfirmDialog } from "@/components/nx/confirm-dialog";
import { PersonAvatar } from "@/components/nx/person-avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { ago } from "@/lib/format";
import { type Priority, type Rfi, type RfiStatus, STATUS_META, plainMentions, rfiBase, useRfi, useRfiCategories, useRfiPeople } from "@/lib/rfi";
import { cn } from "@/lib/utils";

import { FieldTrigger, MultiPick, PeopleLine, PrioritySignal, StatusBadge } from "./parts";

const ease = [0.23, 1, 0.32, 1] as const;

function Prop({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-muted-foreground text-xs">{label}</span>
      {children}
    </div>
  );
}

export function Ticket({ project, number, onClose }: { project: string; number: number | null; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: rfi, isLoading, error } = useRfi(project, number);
  const { data: people } = useRfiPeople(project);
  const { data: cats } = useRfiCategories(project);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmRemind, setConfirmRemind] = useState(false);

  const refresh = (r?: Rfi) => {
    if (r) qc.setQueryData(["rfi", project, number], r);
    qc.invalidateQueries({ queryKey: ["rfis", project] });
  };
  const patch = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch<Rfi>(`${rfiBase(project)}/${number}`, body),
    onSuccess: (r) => refresh(r),
  });
  const act = useMutation({
    mutationFn: ({ action, body }: { action: string; body?: Record<string, unknown> }) => api.post<Rfi>(`${rfiBase(project)}/${number}/${action}`, body ?? {}),
    onSuccess: (r, v) => {
      if (v.action === "remind") {
        const res = r as unknown as { reminded: number };
        toast.success(res.reminded ? "Reminder sent" : "Nobody to remind");
        return;
      }
      refresh(r);
      if (v.action === "approve") toast.success(`Request #${number} approved`);
      if (v.action === "reopen") toast.success(`Request #${number} reopened`);
    },
  });
  const del = useMutation({
    mutationFn: () => api.delete(`${rfiBase(project)}/${number}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rfis", project] });
      toast.success(`Request #${number} deleted`);
      setConfirmDelete(false);
      onClose();
    },
  });

  const editable = !!rfi?.can.edit;
  const manage = !!rfi?.can.manage;

  return (
    <Dialog open={number !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent showCloseButton={false} className="max-h-[92svh] w-full gap-0 overflow-hidden p-0 sm:max-w-6xl">
        {isLoading || !rfi ? (
          <div className="flex flex-col gap-4 p-6">
            {error ? <p className="text-sm">{error.message}</p> : <><Skeleton className="h-6 w-40" /><Skeleton className="h-10 w-3/4" /><Skeleton className="h-40 w-full" /></>}
          </div>
        ) : (
          <div className="flex max-h-[92svh] flex-col">
            <header className="flex items-center gap-2 border-b px-5 py-3">
              <span className="ref text-muted-foreground text-xs">#{rfi.number}</span>
              <StatusBadge status={rfi.status} />
              {rfi.vendor && <span className="bg-muted rounded-full px-2 py-0.5 text-xs">{rfi.vendor.name}</span>}
              <div className="ml-auto flex items-center gap-1">
                <Button variant="ghost" className={cn("h-7 px-2 text-sm", rfi.following && "bg-primary/10 text-primary-text")} aria-pressed={rfi.following} onClick={() => act.mutate({ action: rfi.following ? "unfollow" : "follow" })}>
                  {rfi.following ? <BellRingIcon data-icon="inline-start" /> : <BellIcon data-icon="inline-start" />}
                  {rfi.following ? "Following" : "Follow"}
                </Button>
                {(manage || editable) && (
                  <DropdownMenu>
                    <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="More actions" />}><MoreHorizontalIcon /></DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-52">
                      {manage && rfi.status === "APPROVED" && <DropdownMenuItem className="gap-2.5" onClick={() => act.mutate({ action: "reopen" })}><RotateCcwIcon className="size-3.5" /> Reopen</DropdownMenuItem>}
                      {manage && rfi.assignees.length > 0 && rfi.status !== "APPROVED" && <DropdownMenuItem className="gap-2.5" onClick={() => setConfirmRemind(true)}><BellIcon className="size-3.5" /> Remind {rfi.assignees.length === 1 ? rfi.assignees[0].name.split(" ")[0] : `${rfi.assignees.length} assignees`}</DropdownMenuItem>}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem variant="destructive" className="gap-2.5" onClick={() => setConfirmDelete(true)}><Trash2Icon className="size-3.5" /> Delete request</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
                <Button variant="ghost" size="icon" aria-label="Close" onClick={onClose}><XIcon /></Button>
              </div>
            </header>
            <div className="grid min-h-0 flex-1 overflow-y-auto md:grid-cols-[minmax(0,1fr)_18rem] md:overflow-hidden">
              <main className="flex min-h-0 flex-col gap-6 px-6 py-6 md:overflow-y-auto">
                <EditableText
                  key={`q-${rfi.updated_at}`}
                  value={rfi.question}
                  editable={editable}
                  onSave={(v) => patch.mutateAsync({ question: v })}
                  render={(v) => <DialogTitle className="font-heading text-[2rem]/[1.1] font-normal tracking-[-0.01em] text-pretty">{v}</DialogTitle>}
                  className="font-heading text-[1.6rem]/tight"
                />
                <EditableText
                  key={`d-${rfi.updated_at}`}
                  value={rfi.details}
                  editable={editable}
                  multiline
                  placeholder="Add details…"
                  onSave={(v) => patch.mutateAsync({ details: v })}
                  render={(v) => (v ? <p className="text-sm/relaxed whitespace-pre-line text-pretty">{v}</p> : <p className="text-muted-foreground text-sm">No details</p>)}
                />
                {(rfi.assessment_criteria || editable) && (
                  <div className="bg-muted/50 rounded-lg px-4 py-3">
                    <p className="text-muted-foreground mb-1 text-xs">Assessment criteria</p>
                    <EditableText
                      key={`a-${rfi.updated_at}`}
                      value={rfi.assessment_criteria}
                      editable={editable}
                      multiline
                      placeholder="What makes a good answer?"
                      onSave={(v) => patch.mutateAsync({ assessment_criteria: v })}
                      render={(v) => (v ? <p className="text-sm whitespace-pre-line">{v}</p> : <p className="text-muted-foreground text-sm">None set</p>)}
                    />
                  </div>
                )}
                {rfi.documents.length > 0 && (
                  <ul className="flex flex-wrap gap-1.5">
                    {rfi.documents.map((d, i) => (
                      <li key={d.id ?? i} className="inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs">
                        <PaperclipIcon className="text-muted-foreground size-3" /> {d.name ?? "A document you can't see"}
                      </li>
                    ))}
                  </ul>
                )}
                <Thread rfi={rfi} project={project} onChanged={refresh} canApprove={manage && rfi.status !== "APPROVED"} onApprove={(id) => act.mutate({ action: "approve", body: { response_id: id } })} />
              </main>
              <aside className="bg-muted/30 flex flex-col gap-5 border-t px-5 py-6 md:overflow-y-auto md:border-t-0 md:border-l">
                <Prop label="Status">
                  {manage && rfi.status !== "APPROVED" ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger render={<button type="button" className="w-full text-left" />}>
                        <FieldTrigger editable><StatusBadge status={rfi.status} /></FieldTrigger>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start">
                        {(["NOT_STARTED", "IN_PROGRESS", "COMPLETED"] as RfiStatus[]).map((s) => (
                          <DropdownMenuItem key={s} onClick={() => patch.mutate({ status: s })}><StatusBadge status={s} /></DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : (
                    <StatusBadge status={rfi.status} />
                  )}
                  {rfi.status === "APPROVED" && <span className="text-muted-foreground text-xs">Approve another answer by reopening first.</span>}
                </Prop>
                <Prop label="Priority">
                  {editable ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger render={<button type="button" className="w-full text-left" />}>
                        <FieldTrigger editable><PrioritySignal priority={rfi.priority} withLabel /></FieldTrigger>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start">
                        {(["HIGH", "MEDIUM", "LOW", ""] as Priority[]).map((p) => (
                          <DropdownMenuItem key={p || "none"} onClick={() => patch.mutate({ priority: p })}><PrioritySignal priority={p} withLabel /></DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : (
                    <PrioritySignal priority={rfi.priority} withLabel />
                  )}
                </Prop>
                <Prop label="Assignees">
                  <MultiPick
                    label="Assignees"
                    disabled={!manage}
                    value={rfi.assignees.map((a) => a.id)}
                    onChange={(ids) => patch.mutate({ assignee_ids: ids })}
                    options={(people?.people ?? []).map((p) => ({ id: p.id, label: p.name, hint: p.email, avatar: p.name }))}
                    trigger={<FieldTrigger editable={manage}><PeopleLine people={rfi.assignees} empty="Unassigned" /></FieldTrigger>}
                  />
                </Prop>
                {!!people?.teams.length && (
                  <Prop label="Shown to">
                    <MultiPick
                      label="Shown to teams"
                      disabled={!manage}
                      value={rfi.audience_team_ids}
                      onChange={(ids) => patch.mutate({ audience_team_ids: ids })}
                      options={people.teams.map((t) => ({ id: t.id, label: t.name, hint: t.side === "SELL" ? "Sell-side" : t.side === "BUY" ? "Buy-side" : undefined }))}
                      trigger={
                        <FieldTrigger editable={manage}>
                          <span className="text-sm">{rfi.audience_team_ids.length ? people.teams.filter((t) => rfi.audience_team_ids.includes(t.id)).map((t) => t.name).join(", ") : "Only your team and assignees"}</span>
                        </FieldTrigger>
                      }
                    />
                  </Prop>
                )}
                <Prop label="Categories">
                  <MultiPick
                    label="Categories"
                    disabled={!editable}
                    value={rfi.categories.map((c) => c.id)}
                    onChange={(ids) => patch.mutate({ category_ids: ids })}
                    groups={(cats ?? []).map((c) => ({ label: c.name, options: [{ id: c.id, label: `All of ${c.name}` }, ...c.subcategories.map((s) => ({ id: s.id, label: s.name }))] }))}
                    trigger={
                      <FieldTrigger editable={editable}>
                        {rfi.categories.length ? (
                          <span className="flex flex-wrap gap-1">{rfi.categories.map((c) => <span key={c.id} className="bg-background rounded border px-1.5 py-0.5 text-xs">{c.name}</span>)}</span>
                        ) : (
                          <span className="text-muted-foreground text-sm">None</span>
                        )}
                      </FieldTrigger>
                    }
                  />
                </Prop>
                <Prop label="Due date">
                  <DatePicker selected={rfi.due_date ? parseISO(rfi.due_date) : null} onSelect={(d) => patch.mutate({ due_date: d ? format(d, "yyyy-MM-dd") : null })} disabled={!editable} placeholder="No due date" className="h-8 w-full justify-start text-sm" />
                </Prop>
                <p className="text-muted-foreground mt-auto border-t pt-4 text-xs">
                  Raised by {rfi.created_by?.name ?? "someone"} {ago(rfi.created_at)} · updated {ago(rfi.updated_at)}
                </p>
              </aside>
            </div>
          </div>
        )}
        <ConfirmDialog open={confirmRemind} onOpenChange={setConfirmRemind} destructive={false} title="Send a reminder?" description={rfi ? <>Email {rfi.assignees.map((a) => a.name).join(", ")} about request #{rfi.number}. Each person gets at most one reminder a day.</> : null} confirmLabel="Send reminder" pending={act.isPending} onConfirm={() => act.mutate({ action: "remind" }, { onSettled: () => setConfirmRemind(false) })} />
        <ConfirmDialog open={confirmDelete} onOpenChange={setConfirmDelete} title={`Delete request #${number}?`} description={rfi ? <>“{rfi.question.slice(0, 140)}” and its answers leave the list for everyone. The number won&apos;t be used again.</> : null} word="delete" confirmLabel="Delete request" pending={del.isPending} onConfirm={() => del.mutate()} />
      </DialogContent>
    </Dialog>
  );
}

export function EditableText({ value, editable, onSave, render, multiline, placeholder, className }: { value: string; editable: boolean; onSave: (v: string) => Promise<unknown>; render: (v: string) => React.ReactNode; multiline?: boolean; placeholder?: string; className?: string }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    if (draft.trim() === value.trim()) return setEditing(false);
    try {
      await onSave(draft);
      setEditing(false);
      setErr(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Not saved");
    }
  };
  if (!editing) {
    return editable ? (
      <button type="button" onClick={() => setEditing(true)} className="hover:bg-muted/60 -mx-2 rounded-md px-2 py-1 text-left transition-colors">
        {render(value)}
      </button>
    ) : (
      <div>{render(value)}</div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <Textarea
        autoFocus
        value={draft}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            setDraft(value);
            setEditing(false);
          }
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey || !multiline)) {
            e.preventDefault();
            save();
          }
        }}
        className={cn("min-h-10 text-sm md:text-sm", className)}
      />
      {err && <p className="text-destructive text-xs">{err}</p>}
      <div className="flex gap-2">
        <Button className="h-7 px-2.5 text-sm" onClick={save}>Save</Button>
        <Button variant="ghost" className="h-7 px-2.5 text-sm" onClick={() => { setDraft(value); setEditing(false); }}>Cancel</Button>
      </div>
    </div>
  );
}

type Mode = "answer" | "comment" | "note";

function Thread({ rfi, project, onChanged, canApprove, onApprove }: { rfi: Rfi; project: string; onChanged: (r: Rfi) => void; canApprove: boolean; onApprove: (id: string) => void }) {
  const [body, setBody] = useState("");
  const [mode, setMode] = useState<Mode>("answer");
  const [mentioning, setMentioning] = useState(false);
  const { data: people } = useRfiPeople(project);
  const ref = useRef<HTMLTextAreaElement>(null);
  const post = useMutation({
    mutationFn: () => api.post<Rfi>(`${rfiBase(project)}/${rfi.number}/responses`, { body, is_comment: mode !== "answer", private: mode === "note" }),
    onSuccess: (r) => {
      onChanged(r);
      setBody("");
    },
  });
  const edit = useMutation({
    mutationFn: ({ id, text }: { id: string; text: string }) => api.patch<Rfi>(`${rfiBase(project)}/${rfi.number}/responses/${id}`, { body: text }),
    onSuccess: (r) => onChanged(r),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete<Rfi>(`${rfiBase(project)}/${rfi.number}/responses/${id}`),
    onSuccess: (r) => onChanged(r as Rfi),
  });
  const responses = rfi.responses ?? [];
  const internal = (people?.teams.length ?? 0) > 0;

  return (
    <section className="flex flex-col gap-4">
      <h3 className="rule-lead pb-2 text-sm font-medium">Answers and discussion <span className="text-muted-foreground font-normal">{responses.length}</span></h3>
      <ol className="flex flex-col gap-4">
        <AnimatePresence initial={false}>
          {responses.map((r) => (
            <motion.li key={r.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22, ease }} className="flex gap-3">
              <PersonAvatar name={r.author.name} size="sm" personId={r.author.id} />
              <div className={cn("min-w-0 flex-1 rounded-lg px-3.5 py-2.5", r.accepted ? "bg-[oklch(0.627_0.194_149/0.08)] ring-1 ring-[oklch(0.627_0.194_149/0.35)]" : r.private ? "bg-warning/8 ring-warning/25 ring-1" : r.is_comment ? "" : "bg-background ring-1 ring-[var(--border)]")}>
                <p className="flex flex-wrap items-center gap-x-2 text-xs">
                  <span className="text-foreground font-medium">{r.author.name}</span>
                  <span className="text-muted-foreground">{r.is_comment ? (r.private ? "internal note" : "commented") : "answered"} {ago(r.created_at)}{r.edited_at ? " · edited" : ""}</span>
                  {r.private && <LockIcon className="text-warning size-3" />}
                  {r.accepted && <span className="inline-flex items-center gap-1 font-medium text-[oklch(0.45_0.14_150)]"><CheckCircle2Icon className="size-3.5" /> Approved answer</span>}
                </p>
                <ResponseBody r={r} onSave={(text) => edit.mutateAsync({ id: r.id, text })} />
                <div className="mt-1.5 flex gap-1">
                  {canApprove && !r.is_comment && !r.private && (
                    <Button variant="ghost" className="text-muted-foreground hover:text-foreground h-6 px-1.5 text-xs" onClick={() => onApprove(r.id)}>
                      <CheckCircle2Icon data-icon="inline-start" /> Approve this answer
                    </Button>
                  )}
                  {r.can.edit && (
                    <Button variant="ghost" className="text-muted-foreground hover:text-destructive h-6 px-1.5 text-xs" onClick={() => remove.mutate(r.id)}>Delete</Button>
                  )}
                </div>
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
        {responses.length === 0 && <li className="text-muted-foreground text-sm">No answers yet.</li>}
      </ol>
      <div className={cn("rounded-xl border transition-shadow focus-within:shadow-[0_0_0_3px_oklch(0.5574_0.1777_263.15/0.12)]", mode === "note" && "border-warning/40")}>
        <div className="flex items-center gap-1 border-b px-2 py-1.5">
          {(["answer", "comment", ...(internal ? (["note"] as const) : [])] as Mode[]).map((m) => (
            <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m} className={cn("rounded-md px-2 py-1 text-xs transition-colors", mode === m ? "bg-muted text-foreground font-medium" : "text-muted-foreground hover:text-foreground")}>
              {m === "answer" ? "Answer" : m === "comment" ? "Comment" : "Internal note"}
            </button>
          ))}
          <DropdownMenu open={mentioning} onOpenChange={setMentioning}>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="Mention someone" />}><AtSignIcon /></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-64 w-60 overflow-y-auto">
              {(people?.people ?? []).map((p) => (
                <DropdownMenuItem key={p.id} className="gap-2" onClick={() => { setBody((b) => `${b}${b && !b.endsWith(" ") ? " " : ""}@[${p.name}](${p.id}) `); ref.current?.focus(); }}>
                  <PersonAvatar name={p.name} size="xs" titled={false} /> {p.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <Textarea
          ref={ref}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && body.trim()) post.mutate(); }}
          placeholder={mode === "answer" ? "Write the answer…" : mode === "comment" ? "Add a comment…" : "Only your organization sees internal notes…"}
          className="min-h-20 resize-none border-0 bg-transparent text-sm shadow-none focus-visible:ring-0 md:text-sm dark:bg-transparent"
        />
        <div className="flex items-center justify-between px-3 pb-2.5">
          <span className="text-muted-foreground text-xs">{mode === "answer" ? "Answers move the request forward." : mode === "comment" ? "Comments don't change the status." : "Hidden from clients and vendors."} ⌘ Enter to send</span>
          <Button className="h-7 px-2.5 text-sm" disabled={!body.trim() || post.isPending} onClick={() => post.mutate()}>
            <SendIcon data-icon="inline-start" /> {mode === "answer" ? "Answer" : mode === "comment" ? "Comment" : "Add note"}
          </Button>
        </div>
      </div>
    </section>
  );
}

function ResponseBody({ r, onSave }: { r: Rfi["responses"] extends (infer T)[] | undefined ? T : never; onSave: (t: string) => Promise<unknown> }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(r.body);
  if (editing) {
    return (
      <div className="mt-1.5 flex flex-col gap-2">
        <Textarea autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} className="min-h-16 text-sm md:text-sm" />
        <div className="flex gap-2">
          <Button className="h-7 px-2.5 text-sm" onClick={async () => { await onSave(draft); setEditing(false); }}>Save</Button>
          <Button variant="ghost" className="h-7 px-2.5 text-sm" onClick={() => setEditing(false)}>Cancel</Button>
        </div>
      </div>
    );
  }
  return (
    <p className={cn("mt-1 text-sm/relaxed whitespace-pre-line text-pretty", r.can.edit && "cursor-text")} onDoubleClick={() => r.can.edit && setEditing(true)} title={r.can.edit ? "Double-click to edit" : undefined}>
      {plainMentions(r.body)}
    </p>
  );
}

