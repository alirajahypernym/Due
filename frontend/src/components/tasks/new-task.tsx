"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { DatePicker } from "@/components/date-picker";
import { FormAlert, SubmitButton, TextField } from "@/components/form";
import { DialogCancel } from "@/components/nx/dialog-cancel";
import { FieldTrigger, MultiPick, PeopleLine } from "@/components/requests/parts";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { PRIORITIES, type TaskDetail, type TaskPriority, type TaskStatus, taskBase, useTaskPeople } from "@/lib/tasks";
import { formErrors } from "@/lib/use-form-error";

import { PriorityBars, TaskStatusBadge } from "./parts";

export function NewTask({ project, status, onClose, onCreated }: { project: string; status: TaskStatus | null; onClose: () => void; onCreated: (n: number) => void }) {
  const qc = useQueryClient();
  const { data: people } = useTaskPeople(project);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("MEDIUM");
  const [due, setDue] = useState<Date | null>(null);
  const [assignees, setAssignees] = useState<string[]>([]);
  useEffect(() => {
    if (status) { setTitle(""); setDescription(""); setPriority("MEDIUM"); setDue(null); setAssignees([]); }
  }, [status]);
  const create = useMutation({
    mutationFn: () => api.post<TaskDetail>(taskBase(project), { title, description, priority, status: status ?? "TODO", due_date: due ? format(due, "yyyy-MM-dd") : null, assignee_ids: assignees }),
    meta: { silent: true },
    onSuccess: (t) => {
      qc.invalidateQueries({ queryKey: ["tasks", project] });
      toast.success(`Task #${t.number} created`, { action: { label: "Open", onClick: () => onCreated(t.number) } });
      onClose();
    },
  });
  const { fields, message } = formErrors(create.error);
  const picked = (people?.people ?? []).filter((p) => assignees.includes(p.id));

  return (
    <Dialog open={status !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="gap-5 sm:max-w-lg">
        <DialogHeader className="gap-1">
          <DialogTitle className="text-lg">New task</DialogTitle>
          <DialogDescription className="text-sm">Starts in {status && <TaskStatusBadge status={status} className="align-middle" />}. Assignees hear about it straight away.</DialogDescription>
        </DialogHeader>
        <form noValidate className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
          <FormAlert message={message && !fields.title ? message : null} />
          <TextField label="Title" value={title} onChange={(e) => setTitle(e.target.value)} error={fields.title ?? (create.error && !title.trim() ? message : undefined)} autoFocus placeholder="Collect the signed leases" />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="task-desc" className="text-sm font-medium">Description <span className="text-muted-foreground font-normal">(optional)</span></label>
            <Textarea id="task-desc" value={description} onChange={(e) => setDescription(e.target.value)} className="min-h-20 text-sm md:text-sm" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Priority</span>
              <DropdownMenu>
                <DropdownMenuTrigger render={<button type="button" className="h-9 rounded-md border px-3 text-left" />}><PriorityBars priority={priority} withLabel /></DropdownMenuTrigger>
                <DropdownMenuContent align="start">{PRIORITIES.map((p) => <DropdownMenuItem key={p.id} onClick={() => setPriority(p.id)}><PriorityBars priority={p.id} withLabel /></DropdownMenuItem>)}</DropdownMenuContent>
              </DropdownMenu>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Due date</span>
              <DatePicker selected={due} onSelect={setDue} placeholder="No due date" className="h-9 w-full justify-start text-sm" />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Assignees</span>
            <div className="rounded-md border px-3 py-1">
              <MultiPick label="Assignees" value={assignees} onChange={setAssignees} options={(people?.people ?? []).map((p) => ({ id: p.id, label: p.name, hint: p.email, avatar: p.name }))} trigger={<FieldTrigger editable><PeopleLine people={picked} empty="Nobody yet" /></FieldTrigger>} />
            </div>
          </div>
          <DialogFooter className="items-center"><DialogCancel disabled={create.isPending} /><SubmitButton pending={create.isPending} disabled={!title.trim()} className="h-8">Create task</SubmitButton></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
