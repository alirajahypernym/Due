"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  AtSignIcon,
  BellIcon,
  BellRingIcon,
  CheckCircle2Icon,
  InboxIcon,
  Link2Icon,
  MoreHorizontalIcon,
  PaperclipIcon,
  RotateCcwIcon,
  SendIcon,
  ShieldAlertIcon,
  XIcon,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { DatePicker } from "@/components/date-picker";
import { PersonAvatar } from "@/components/nx/person-avatar";
import { FieldTrigger, MultiPick, PeopleLine } from "@/components/requests/parts";
import { EditableText } from "@/components/requests/ticket";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { ago } from "@/lib/format";
import { plainMentions } from "@/lib/rfi";
import { PRIORITIES, STATUSES, STATUS_LABEL, type TaskDetail, type TaskStatus, taskBase, useTask, useTaskPeople } from "@/lib/tasks";
import { cn } from "@/lib/utils";

import { LinkPicker } from "./link-picker";
import { PriorityBars, TaskStatusBadge } from "./parts";

const ease = [0.23, 1, 0.32, 1] as const;

function Prop({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-muted-foreground text-xs">{label}</span>
      {children}
    </div>
  );
}

function eventText(e: TaskDetail["events"][number]) {
  const who = e.actor?.name ?? "Someone";
  if (e.kind === "created") return `${who} created the task`;
  if (e.kind === "status") return `${who} moved it to ${STATUS_LABEL[e.data.to as TaskStatus] ?? e.data.to}`;
  if (e.kind === "assigned") return `${who} changed the assignees`;
  if (e.kind === "archived") return `${who} archived it`;
  if (e.kind === "restored") return `${who} restored it`;
  return `${who} updated it`;
}

export function TaskSheet({ project, slug, number, onClose }: { project: string; slug: string; number: number | null; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: task, isLoading, error } = useTask(project, number);
  const { data: people } = useTaskPeople(project);
  const [linking, setLinking] = useState(false);

  const refresh = (t?: TaskDetail) => {
    if (t) qc.setQueryData(["task", project, number], t);
    qc.invalidateQueries({ queryKey: ["tasks", project] });
    qc.invalidateQueries({ queryKey: ["tasks-overview"] });
  };
  const patch = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch<TaskDetail>(`${taskBase(project)}/${number}`, body),
    onSuccess: (t) => refresh(t),
  });
  const act = useMutation({
    mutationFn: ({ action, body }: { action: string; body?: Record<string, unknown> }) => api.post<TaskDetail>(`${taskBase(project)}/${number}/${action}`, body ?? {}),
    onSuccess: (t, v) => {
      refresh(t);
      if (v.action === "approve") toast.success(`Task #${number} approved`);
      if (v.action === "restore") toast.success(`Task #${number} restored`);
    },
  });
  const archive = useMutation({
    mutationFn: () => api.delete(`${taskBase(project)}/${number}`),
    onSuccess: () => {
      refresh();
      toast.success(`Task #${number} archived`, { action: { label: "Undo", onClick: () => act.mutate({ action: "restore" }) } });
      onClose();
    },
  });

  const editable = !!task?.can.edit && !task.archived_at;
  const movable = !!task?.can.move && !task.archived_at;
  const statusChoices = STATUSES.filter((s) => {
    if (!task || s.id === task.status) return false;
    if ((s.id === "DONE" || task.status === "DONE") && !task.can.approve) return false;
    return true;
  });

  return (
    <Dialog open={number !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent showCloseButton={false} className="max-h-[92svh] w-full gap-0 overflow-hidden p-0 sm:max-w-5xl">
        {isLoading || !task ? (
          <div className="flex flex-col gap-4 p-6">
            {error ? <p className="text-sm">{error.message}</p> : <><Skeleton className="h-6 w-40" /><Skeleton className="h-10 w-3/4" /><Skeleton className="h-40 w-full" /></>}
          </div>
        ) : (
          <div className="flex max-h-[92svh] flex-col">
            <header className="flex items-center gap-2 border-b px-5 py-3">
              <span className="ref text-muted-foreground text-xs">Task #{task.number}</span>
              <TaskStatusBadge status={task.status} />
              {task.archived_at && <span className="bg-muted rounded-full px-2 py-0.5 text-xs">Archived</span>}
              <div className="ml-auto flex items-center gap-1">
                {task.status === "IN_REVIEW" && task.can.approve && !task.archived_at && (
                  <Button className="h-7 px-2.5 text-sm" onClick={() => act.mutate({ action: "approve" })} disabled={act.isPending}>
                    <CheckCircle2Icon data-icon="inline-start" /> Approve
                  </Button>
                )}
                <Button variant="ghost" className={cn("h-7 px-2 text-sm", task.following && "bg-primary/10 text-primary-text")} aria-pressed={task.following} onClick={() => act.mutate({ action: task.following ? "unfollow" : "follow" })}>
                  {task.following ? <BellRingIcon data-icon="inline-start" /> : <BellIcon data-icon="inline-start" />}
                  {task.following ? "Following" : "Follow"}
                </Button>
                {task.can.edit && (
                  <DropdownMenu>
                    <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="More actions" />}><MoreHorizontalIcon /></DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48">
                      {task.status === "DONE" && !task.archived_at && <DropdownMenuItem className="gap-2.5" onClick={() => act.mutate({ action: "reopen" })}><RotateCcwIcon className="size-3.5" /> Reopen</DropdownMenuItem>}
                      {task.archived_at ? (
                        <DropdownMenuItem className="gap-2.5" onClick={() => act.mutate({ action: "restore" })}><ArchiveRestoreIcon className="size-3.5" /> Restore</DropdownMenuItem>
                      ) : (
                        <DropdownMenuItem className="gap-2.5" onClick={() => archive.mutate()}><ArchiveIcon className="size-3.5" /> Archive</DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
                <Button variant="ghost" size="icon" aria-label="Close" onClick={onClose}><XIcon /></Button>
              </div>
            </header>
            <div className="grid min-h-0 flex-1 overflow-y-auto md:grid-cols-[minmax(0,1fr)_17rem] md:overflow-hidden">
              <main className="flex min-h-0 flex-col gap-6 px-6 py-6 md:overflow-y-auto">
                <EditableText
                  key={`t-${task.updated_at}`}
                  value={task.title}
                  editable={editable}
                  onSave={(v) => patch.mutateAsync({ title: v })}
                  render={(v) => <DialogTitle className="font-heading text-[1.9rem]/[1.1] font-normal tracking-[-0.01em] text-pretty">{v}</DialogTitle>}
                  className="font-heading text-[1.5rem]/tight"
                />
                <EditableText
                  key={`d-${task.updated_at}`}
                  value={task.description}
                  editable={editable}
                  multiline
                  placeholder="What needs doing, and what does done look like?"
                  onSave={(v) => patch.mutateAsync({ description: v })}
                  render={(v) => (v ? <p className="text-sm/relaxed whitespace-pre-line text-pretty">{v}</p> : <p className="text-muted-foreground text-sm">No description</p>)}
                />
                <section className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-medium">Linked</h3>
                    {editable && <Button variant="ghost" className="text-muted-foreground hover:text-foreground h-7 px-2 text-xs" onClick={() => setLinking(true)}><Link2Icon data-icon="inline-start" /> Link</Button>}
                  </div>
                  {task.documents.length + task.rfis.length + task.risks.length === 0 ? (
                    <p className="text-muted-foreground text-sm">No documents, requests or risks linked.</p>
                  ) : (
                    <ul className="flex flex-col gap-1">
                      {task.documents.map((d) => (
                        <li key={d.id}><Link href={`/projects/${slug}/data-room?file=${d.id}`} className="hover:bg-muted/60 flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors"><PaperclipIcon className="text-muted-foreground size-3.5" /><span className="ref text-muted-foreground text-xs">{d.index}</span><span className="truncate">{d.name}</span></Link></li>
                      ))}
                      {task.rfis.map((r) => (
                        <li key={r.id}><Link href={`/projects/${slug}/requests?open=${r.number}`} className="hover:bg-muted/60 flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors"><InboxIcon className="text-muted-foreground size-3.5" /><span className="ref text-muted-foreground text-xs">#{r.number}</span><span className="truncate">{r.question}</span></Link></li>
                      ))}
                      {task.risks.map((r) => (
                        <li key={r.id}><Link href={`/projects/${slug}/risks?open=${r.reference}`} className="hover:bg-muted/60 flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors"><ShieldAlertIcon className="text-muted-foreground size-3.5" /><span className="ref text-muted-foreground text-xs">R{r.reference}</span><span className="truncate">{r.event}</span><span className="text-muted-foreground ml-auto text-xs">{r.risk_level.toLowerCase()}</span></Link></li>
                      ))}
                    </ul>
                  )}
                </section>
                {(task.notes || editable) && (
                  <div className="bg-muted/50 rounded-lg px-4 py-3">
                    <p className="text-muted-foreground mb-1 text-xs">Notes</p>
                    <EditableText key={`n-${task.updated_at}`} value={task.notes} editable={editable} multiline placeholder="Working notes…" onSave={(v) => patch.mutateAsync({ notes: v })} render={(v) => (v ? <p className="text-sm whitespace-pre-line">{v}</p> : <p className="text-muted-foreground text-sm">None</p>)} />
                  </div>
                )}
                <Comments task={task} project={project} onChanged={() => qc.invalidateQueries({ queryKey: ["task", project, number] })} archived={!!task.archived_at} />
              </main>
              <aside className="bg-muted/30 flex flex-col gap-5 border-t px-5 py-6 md:overflow-y-auto md:border-t-0 md:border-l">
                <Prop label="Status">
                  {movable && statusChoices.length ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger render={<button type="button" className="w-full text-left" />}><FieldTrigger editable><TaskStatusBadge status={task.status} /></FieldTrigger></DropdownMenuTrigger>
                      <DropdownMenuContent align="start">{statusChoices.map((s) => <DropdownMenuItem key={s.id} onClick={() => act.mutate({ action: "move", body: { status: s.id } })}><TaskStatusBadge status={s.id} /></DropdownMenuItem>)}</DropdownMenuContent>
                    </DropdownMenu>
                  ) : (
                    <TaskStatusBadge status={task.status} />
                  )}
                  {task.status === "IN_REVIEW" && !task.can.approve && <span className="text-muted-foreground text-xs">Waiting for {task.created_by.name.split(" ")[0]} to approve.</span>}
                  {task.approved_by && task.status === "DONE" && <span className="text-muted-foreground text-xs">Approved by {task.approved_by.name} {task.approved_at && ago(task.approved_at)}</span>}
                </Prop>
                <Prop label="Priority">
                  {editable ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger render={<button type="button" className="w-full text-left" />}><FieldTrigger editable><PriorityBars priority={task.priority} withLabel /></FieldTrigger></DropdownMenuTrigger>
                      <DropdownMenuContent align="start">{PRIORITIES.map((p) => <DropdownMenuItem key={p.id} onClick={() => patch.mutate({ priority: p.id })}><PriorityBars priority={p.id} withLabel /></DropdownMenuItem>)}</DropdownMenuContent>
                    </DropdownMenu>
                  ) : (
                    <PriorityBars priority={task.priority} withLabel />
                  )}
                </Prop>
                <Prop label="Assignees">
                  <MultiPick label="Assignees" disabled={!editable} value={task.assignees.map((a) => a.id)} onChange={(ids) => patch.mutate({ assignee_ids: ids })} options={(people?.people ?? []).map((p) => ({ id: p.id, label: p.name, hint: p.email, avatar: p.name }))} trigger={<FieldTrigger editable={editable}><PeopleLine people={task.assignees} empty="Unassigned" /></FieldTrigger>} />
                </Prop>
                <Prop label="Due date">
                  <DatePicker selected={task.due_date ? parseISO(task.due_date) : null} onSelect={(d) => patch.mutate({ due_date: d ? format(d, "yyyy-MM-dd") : null })} disabled={!editable} placeholder="No due date" className="h-8 w-full justify-start text-sm" />
                </Prop>
                <Prop label="Followers">
                  <PeopleLine people={task.followers} empty="Nobody" />
                </Prop>
                <div className="mt-auto flex flex-col gap-2 border-t pt-4">
                  <p className="text-muted-foreground text-xs font-medium">History</p>
                  <ol className="flex flex-col gap-1.5">
                    {task.events.slice(-6).reverse().map((e, i) => (
                      <li key={i} className="text-muted-foreground text-xs">{eventText(e)} <span className="opacity-70">· {ago(e.created_at)}</span></li>
                    ))}
                  </ol>
                </div>
              </aside>
            </div>
          </div>
        )}
        {task && <LinkPicker project={project} task={task} open={linking} onOpenChange={setLinking} pending={patch.isPending} onSave={(v) => patch.mutate(v, { onSuccess: () => { setLinking(false); toast.success("Links saved"); } })} />}
      </DialogContent>
    </Dialog>
  );
}

function Comments({ task, project, onChanged, archived }: { task: TaskDetail; project: string; onChanged: () => void; archived: boolean }) {
  const [body, setBody] = useState("");
  const [mentioning, setMentioning] = useState(false);
  const { data: people } = useTaskPeople(project);
  const ref = useRef<HTMLTextAreaElement>(null);
  const post = useMutation({
    mutationFn: () => api.post(`${taskBase(project)}/${task.number}/comments`, { body }),
    onSuccess: () => { setBody(""); onChanged(); },
  });
  const remove = useMutation({ mutationFn: (id: string) => api.delete(`${taskBase(project)}/${task.number}/comments/${id}`), onSuccess: onChanged });

  return (
    <section className="flex flex-col gap-4">
      <h3 className="rule-lead pb-2 text-sm font-medium">Discussion <span className="text-muted-foreground font-normal">{task.comments.length}</span></h3>
      <ol className="flex flex-col gap-4">
        <AnimatePresence initial={false}>
          {task.comments.map((c) => (
            <motion.li key={c.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22, ease }} className="group flex gap-3">
              <PersonAvatar name={c.author.name} size="sm" personId={c.author.id} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 text-xs">
                  <span className="text-foreground font-medium">{c.author.name}</span>
                  <span className="text-muted-foreground">{ago(c.created_at)}{c.edited_at ? " · edited" : ""}</span>
                  {c.mine && !archived && <button type="button" className="text-muted-foreground hover:text-destructive ml-auto text-xs opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100" onClick={() => remove.mutate(c.id)}>Delete</button>}
                </p>
                <p className="mt-0.5 text-sm/relaxed whitespace-pre-line text-pretty">{plainMentions(c.body)}</p>
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
        {task.comments.length === 0 && <li className="text-muted-foreground text-sm">No comments yet.</li>}
      </ol>
      {!archived && (
        <div className="rounded-xl border transition-shadow focus-within:shadow-[0_0_0_3px_oklch(0.5574_0.1777_263.15/0.12)]">
          <Textarea
            ref={ref}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && body.trim()) post.mutate(); }}
            placeholder="Add a comment… use @ to bring someone in"
            className="min-h-20 resize-none border-0 bg-transparent text-sm shadow-none focus-visible:ring-0 md:text-sm dark:bg-transparent"
          />
          <div className="flex items-center gap-1 px-2 pb-2">
            <DropdownMenu open={mentioning} onOpenChange={setMentioning}>
              <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Mention someone" />}><AtSignIcon /></DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="max-h-64 w-60 overflow-y-auto">
                {(people?.people ?? []).map((p) => (
                  <DropdownMenuItem key={p.id} className="gap-2" onClick={() => { setBody((b) => `${b}${b && !b.endsWith(" ") ? " " : ""}@[${p.name}](${p.id}) `); ref.current?.focus(); }}>
                    <PersonAvatar name={p.name} size="xs" titled={false} /> {p.name}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <span className="text-muted-foreground text-xs">⌘ Enter to send</span>
            <Button className="ml-auto h-7 px-2.5 text-sm" disabled={!body.trim() || post.isPending} onClick={() => post.mutate()}><SendIcon data-icon="inline-start" /> Comment</Button>
          </div>
        </div>
      )}
    </section>
  );
}
