"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { MailIcon, MoreHorizontalIcon, UserPlusIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { InviteDialog } from "@/components/org-invite-dialog";
import { ConfirmDialog } from "@/components/nx/confirm-dialog";
import { ChoiceSelect } from "@/components/nx/choice-select";
import { ListSkeleton } from "@/components/nx/list-skeleton";
import { PersonAvatar } from "@/components/nx/person-avatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { api } from "@/lib/api";
import { ago } from "@/lib/format";
import { keys, useActiveOrg, useInvitations, useMe, useMembers } from "@/lib/queries";
import { type Member, ROLE_LABEL } from "@/lib/types";
import { cn } from "@/lib/utils";

const ROLE_OPTIONS = (["OWNER", "ADMIN", "MEMBER", "CLIENT", "VENDOR"] as const).map((r) => ({ value: r, label: ROLE_LABEL[r] }));

function SeatMeter({ used, max }: { used: number; max: number }) {
  const pct = Math.min(100, (used / Math.max(max, 1)) * 100);
  return (
    <div className="flex flex-col gap-2.5">
      <p className="flex items-baseline gap-2">
        <span className="font-heading text-[2.4rem]/[0.95]">{used}</span>
        <span className="text-muted-foreground text-sm">of {max} seats in use</span>
      </p>
      <div className="bg-muted h-1.5 w-full max-w-sm overflow-hidden rounded-full">
        <div className={cn("nx-grow h-full rounded-full", pct >= 100 ? "bg-destructive" : "bg-primary")} style={{ width: `${pct}%` }} />
      </div>
      <p className="text-muted-foreground text-xs">Owners, admins and members use seats. Clients and vendors are free.</p>
    </div>
  );
}

export default function MembersPage() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const { data: org } = useActiveOrg();
  const { data, isLoading } = useMembers();
  const isManager = org?.role === "OWNER" || org?.role === "ADMIN";
  const { data: invitations } = useInvitations(isManager);
  const [inviting, setInviting] = useState(false);
  const [removing, setRemoving] = useState<Member | null>(null);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: keys.members });
    qc.invalidateQueries({ queryKey: keys.invitations });
    qc.invalidateQueries({ queryKey: keys.org });
  };
  const setRole = useMutation({
    mutationFn: ({ id, role }: { id: string; role: string }) => api.put(`/orgs/members/${id}`, { role }),
    onSuccess: () => {
      refresh();
      toast.success("Role changed");
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/orgs/members/${id}`),
    onSuccess: () => {
      refresh();
      setRemoving(null);
      toast.success("Removed from the organization");
    },
  });
  const invAction = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "resend" | "revoke" }) => api.post(`/orgs/invitations/${id}/${action}`),
    onSuccess: (_d, v) => {
      refresh();
      toast.success(v.action === "resend" ? "Invitation sent again" : "Invitation withdrawn");
    },
  });

  return (
    <div className="flex flex-col gap-10">
      <section className="nx-rise flex flex-wrap items-end justify-between gap-6">
        {data && <SeatMeter used={data.seats.used} max={data.seats.max} />}
        {isManager && (
          <Button className="h-8 px-3 text-sm" onClick={() => setInviting(true)}>
            <UserPlusIcon data-icon="inline-start" /> Invite people
          </Button>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="rule-lead flex items-baseline gap-2 pb-3 text-base font-medium">
          Members <span className="text-muted-foreground text-xs font-normal">{data?.members.length ?? ""}</span>
        </h2>
        {isLoading ? (
          <ListSkeleton rows={3} />
        ) : (
          <ul className="-mx-3 flex flex-col">
            {data?.members.map((m, i) => {
              const self = m.user.id === me?.id;
              return (
                <li
                  key={m.user.id}
                  className="nx-rise hover:bg-muted/60 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md px-3 py-2.5 transition-colors sm:grid-cols-[minmax(0,1fr)_9rem_8rem_2rem]"
                  style={{ ["--nx-delay" as string]: `${i * 30}ms` }}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <PersonAvatar name={m.user.name} size="sm" personId={m.user.id} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">
                        {m.user.name} {self && <span className="text-muted-foreground font-normal">(you)</span>}
                      </span>
                      <span className="text-muted-foreground block truncate text-sm">{m.user.email}</span>
                    </span>
                  </span>
                  <span>
                    {isManager && !self ? (
                      <ChoiceSelect
                        size="compact"
                        value={m.role}
                        onValueChange={(role) => setRole.mutate({ id: m.user.id, role })}
                        options={ROLE_OPTIONS}
                        label={`Role of ${m.user.name}`}
                        className="w-32"
                      />
                    ) : (
                      <span className="text-muted-foreground text-sm">{ROLE_LABEL[m.role]}</span>
                    )}
                  </span>
                  <span className="text-muted-foreground hidden text-xs sm:block">Joined {ago(m.joined_at)}</span>
                  <span className="hidden sm:block">
                    {isManager && !self && (
                      <DropdownMenu>
                        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${m.user.name}`} />}>
                          <MoreHorizontalIcon />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem variant="destructive" onClick={() => setRemoving(m)}>
                            Remove from organization
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {isManager && !!invitations?.length && (
        <section className="flex flex-col gap-2">
          <h2 className="rule-lead flex items-baseline gap-2 pb-3 text-base font-medium">
            Waiting to join <span className="text-muted-foreground text-xs font-normal">{invitations.length}</span>
          </h2>
          <ul className="-mx-3 flex flex-col">
            {invitations.map((inv) => (
              <li key={inv.id} className="hover:bg-muted/60 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md px-3 py-2.5 transition-colors sm:grid-cols-[minmax(0,1fr)_9rem_8rem_auto]">
                <span className="flex min-w-0 items-center gap-3">
                  <span className="text-muted-foreground grid size-7 place-items-center rounded-full border border-dashed">
                    <MailIcon className="size-3.5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{inv.name || inv.email}</span>
                    <span className="text-muted-foreground block truncate text-sm">
                      {inv.name ? `${inv.email} · ` : ""}invited by {inv.invited_by.name}
                    </span>
                  </span>
                </span>
                <span className="text-muted-foreground text-sm">{ROLE_LABEL[inv.role]}</span>
                <span className="text-muted-foreground hidden text-xs sm:block">Sent {ago(inv.created_at)}</span>
                <span className="flex gap-1">
                  <Button variant="ghost" className="text-muted-foreground hover:text-foreground h-7 px-2 text-xs" onClick={() => invAction.mutate({ id: inv.id, action: "resend" })}>
                    Resend
                  </Button>
                  <Button variant="ghost" className="text-muted-foreground hover:text-destructive h-7 px-2 text-xs" onClick={() => invAction.mutate({ id: inv.id, action: "revoke" })}>
                    Withdraw
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <InviteDialog open={inviting} onOpenChange={setInviting} />
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={`Remove ${removing?.user.name}?`}
        description="They lose access to the organization and every project team in it straight away. Their work stays."
        word="remove"
        confirmLabel="Remove"
        pending={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing.user.id)}
      />
    </div>
  );
}
