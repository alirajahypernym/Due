"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LockIcon, PlusIcon, XIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { toast } from "sonner";

import { FormAlert, SubmitButton, TextField } from "@/components/form";
import { DialogCancel } from "@/components/nx/dialog-cancel";
import { PersonAvatar } from "@/components/nx/person-avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SwitchRow } from "@/components/switch-row";
import { api } from "@/lib/api";
import { keys, useInvitable } from "@/lib/queries";
import type { Side, Team } from "@/lib/types";
import { formErrors } from "@/lib/use-form-error";
import { cn } from "@/lib/utils";

export const FLAG_GROUPS: { title: string; flags: { id: string; label: string; hint: string }[] }[] = [
  {
    title: "Data room",
    flags: [
      { id: "viewAllItems", label: "View every item", hint: "Otherwise only what is shared with the team." },
      { id: "downloadAllItems", label: "Download every item", hint: "Needs view." },
      { id: "uploadAllItems", label: "Upload anywhere", hint: "Add files and folders in any folder." },
      { id: "manageAllItems", label: "Manage the data room", hint: "Rename, move, delete and set access. Includes the three above." },
    ],
  },
  {
    title: "Requests",
    flags: [
      { id: "createRFIs", label: "Raise requests", hint: "Ask the other side for information." },
      { id: "viewAllRFIs", label: "See every request", hint: "Otherwise only requests shown to the team." },
      { id: "manageAllRFIs", label: "Manage every request", hint: "Assign, approve and close any request." },
    ],
  },
  {
    title: "Tasks and people",
    flags: [
      { id: "viewAllTasks", label: "See every task", hint: "Otherwise only tasks shared with the team." },
      { id: "manageAllTasks", label: "Manage every task", hint: "Includes seeing them." },
      { id: "manageAllTeams", label: "Manage teams", hint: "Create teams, change their access and add people." },
    ],
  },
];

const IMPLIES: Record<string, string[]> = {
  downloadAllItems: ["viewAllItems"],
  manageAllItems: ["viewAllItems", "downloadAllItems", "uploadAllItems"],
  manageAllRFIs: ["viewAllRFIs"],
  manageAllTasks: ["viewAllTasks"],
};

function toggle(flags: string[], id: string, on: boolean) {
  const set = new Set(flags);
  if (on) {
    set.add(id);
    (IMPLIES[id] ?? []).forEach((f) => set.add(f));
  } else {
    set.delete(id);
    // Turning off something others depend on turns those off too.
    Object.entries(IMPLIES).forEach(([parent, deps]) => deps.includes(id) && set.delete(parent));
  }
  return [...set];
}

const SIDES: { value: Side; label: string }[] = [
  { value: "SELL", label: "Sell-side" },
  { value: "BUY", label: "Buy-side" },
  { value: "NEUTRAL", label: "Neutral" },
];

export function TeamDialog({
  projectKey,
  team,
  open,
  onOpenChange,
  canManage,
}: {
  projectKey: string;
  team: Team | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  canManage: boolean;
}) {
  const qc = useQueryClient();
  const isNew = team === null;
  const locked = !!team?.is_managers || !canManage;
  const [name, setName] = useState(team?.name ?? "");
  const [side, setSide] = useState<Side>(team?.side ?? "NEUTRAL");
  const [flags, setFlags] = useState<string[]>(team?.flags ?? []);
  const { data: invitable } = useInvitable(projectKey, open && team && canManage ? team.id : null);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: keys.teams(projectKey) });
    qc.invalidateQueries({ queryKey: keys.project(projectKey) });
  };

  const save = useMutation({
    mutationFn: () =>
      isNew
        ? api.post<Team>(`/projects/${projectKey}/teams`, { name, side, flags })
        : api.patch<Team>(`/projects/${projectKey}/teams/${team!.id}`, team!.is_managers ? { side } : { name, side, flags }),
    meta: { silent: true },
    onSuccess: () => {
      refresh();
      toast.success(isNew ? "Team created" : "Team saved");
      onOpenChange(false);
    },
  });
  const add = useMutation({
    mutationFn: (userId: string) => api.post(`/projects/${projectKey}/teams/${team!.id}/members`, { user_id: userId }),
    onSuccess: () => {
      refresh();
      qc.invalidateQueries({ queryKey: ["project", projectKey, "teams", team!.id, "invitable"] });
    },
  });
  const remove = useMutation({
    mutationFn: (userId: string) => api.delete(`/projects/${projectKey}/teams/${team!.id}/members/${userId}`),
    onSuccess: () => {
      refresh();
      qc.invalidateQueries({ queryKey: ["project", projectKey, "teams", team!.id, "invitable"] });
    },
  });
  const { fields, message } = formErrors(save.error);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] gap-5 overflow-y-auto sm:max-w-2xl">
        <DialogHeader className="gap-1">
          <DialogTitle className="text-xl">{isNew ? "New team" : team.name}</DialogTitle>
          <DialogDescription className="text-sm">
            {team?.is_managers
              ? "Managers can do everything in the project. Their access can't be narrowed."
              : "A team's switches decide what its people can see and do."}
          </DialogDescription>
        </DialogHeader>

        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
          className="flex flex-col gap-6"
        >
          <FormAlert message={message} />
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
            <TextField
              label="Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              error={fields.name}
              disabled={locked}
              placeholder="e.g. Buyer's counsel"
            />
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Side of the deal</span>
              <div role="radiogroup" aria-label="Side of the deal" className="bg-muted flex h-9 items-center gap-0.5 rounded-md p-0.5">
                {SIDES.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    role="radio"
                    aria-checked={side === s.value}
                    disabled={!canManage}
                    onClick={() => setSide(s.value)}
                    className={cn(
                      "relative h-full rounded-[5px] px-3 text-sm transition-colors",
                      side === s.value ? "text-foreground font-medium" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {side === s.value && (
                      <motion.span
                        layoutId={`side-${team?.id ?? "new"}`}
                        className="bg-background absolute inset-0 rounded-[5px] shadow-xs"
                        transition={{ type: "spring", duration: 0.3, bounce: 0.1 }}
                      />
                    )}
                    <span className="relative">{s.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-5">
            {FLAG_GROUPS.map((g) => (
              <fieldset key={g.title} className="flex flex-col">
                <legend className="mb-1 flex items-center gap-2 border-b pb-2 text-sm font-medium">
                  {g.title}
                  {team?.is_managers && <LockIcon className="text-muted-foreground size-3.5" />}
                </legend>
                {g.flags.map((f) => {
                  const on = team?.is_managers || flags.includes(f.id);
                  return (
                    <SwitchRow
                      key={f.id}
                      title={f.label}
                      hint={f.hint}
                      checked={!!on}
                      disabled={locked}
                      onCheckedChange={(v) => setFlags((cur) => toggle(cur, f.id, v))}
                    />
                  );
                })}
              </fieldset>
            ))}
          </div>

          {team && (
            <section className="flex flex-col gap-2">
              <div className="flex items-center justify-between border-b pb-2">
                <h3 className="text-sm font-medium">People · {team.members.length}</h3>
                {canManage && (
                  <DropdownMenu>
                    <DropdownMenuTrigger render={<Button variant="ghost" className="h-7 px-2 text-sm" />}>
                      <PlusIcon data-icon="inline-start" /> Add person
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="max-h-72 w-72 overflow-y-auto">
                      {invitable?.length ? (
                        invitable.map(({ user, role }) => (
                          <DropdownMenuItem key={user.id} className="gap-2.5 py-1.5" onClick={() => add.mutate(user.id)}>
                            <PersonAvatar name={user.name} size="xs" titled={false} />
                            <span className="flex min-w-0 flex-col">
                              <span className="truncate text-sm">{user.name}</span>
                              <span className="text-muted-foreground truncate text-xs">
                                {user.email} · {role.toLowerCase()}
                              </span>
                            </span>
                          </DropdownMenuItem>
                        ))
                      ) : (
                        <p className="text-muted-foreground px-2 py-3 text-sm">
                          Everyone in the organization is already here. Invite more people from Organization → Members.
                        </p>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
              <ul className="flex flex-col">
                <AnimatePresence initial={false}>
                  {team.members.map((p) => (
                    <motion.li
                      key={p.id}
                      layout
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="flex items-center gap-2.5 py-1.5">
                        <PersonAvatar name={p.name} size="sm" personId={p.id} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">{p.name}</span>
                          <span className="text-muted-foreground block truncate text-xs">{p.email}</span>
                        </span>
                        {canManage && (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Remove ${p.name} from ${team.name}`}
                            onClick={() => remove.mutate(p.id)}
                          >
                            <XIcon />
                          </Button>
                        )}
                      </div>
                    </motion.li>
                  ))}
                </AnimatePresence>
                {team.members.length === 0 && <li className="text-muted-foreground py-2 text-sm">No one is in this team yet.</li>}
              </ul>
            </section>
          )}

          {canManage && (
            <DialogFooter className="items-center">
              <DialogCancel disabled={save.isPending} />
              <SubmitButton pending={save.isPending} disabled={!name.trim()} className="h-8">
                {isNew ? "Create team" : "Save team"}
              </SubmitButton>
            </DialogFooter>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
