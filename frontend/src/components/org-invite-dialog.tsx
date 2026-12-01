"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormAlert, SubmitButton, TextField } from "@/components/form";
import { ChoiceSelect } from "@/components/nx/choice-select";
import { DialogCancel } from "@/components/nx/dialog-cancel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";
import { formErrors } from "@/lib/use-form-error";

export const INVITE_ROLES = [
  { value: "MEMBER", label: "Member · uses a seat" },
  { value: "ADMIN", label: "Admin · uses a seat" },
  { value: "CLIENT", label: "Client · free" },
  { value: "VENDOR", label: "Vendor · free" },
];

type Row = { name: string; email: string; role: string };
const blank = (role = "MEMBER"): Row => ({ name: "", email: "", role });

export function InviteDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [rows, setRows] = useState<Row[]>([blank()]);
  const filled = rows.filter((r) => r.email.trim());
  const invite = useMutation({
    // One person goes through the single invite; several go as one list, all or nothing.
    mutationFn: () => (filled.length === 1 ? api.post("/orgs/invitations", filled[0]) : api.post("/orgs/invitations", { invites: filled })),
    meta: { silent: true },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.invitations });
      qc.invalidateQueries({ queryKey: keys.members });
      qc.invalidateQueries({ queryKey: keys.org });
      toast.success(filled.length === 1 ? `Invitation sent to ${filled[0].email}` : `${filled.length} invitations sent`);
      setRows([blank(rows[rows.length - 1].role)]);
      onOpenChange(false);
    },
  });
  const { fields, message } = formErrors(invite.error);
  const set = (i: number, patch: Partial<Row>) => setRows((all) => all.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={rows.length > 1 ? "gap-5 sm:max-w-2xl" : "gap-5 sm:max-w-md"}>
        <DialogHeader className="gap-1">
          <DialogTitle className="text-xl">Invite people</DialogTitle>
          <DialogDescription className="text-sm">
            They&apos;ll get an email with a link to join. Clients and vendors are free and don&apos;t take a seat.
          </DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={(e) => { e.preventDefault(); invite.mutate(); }} className="flex flex-col gap-4">
          <FormAlert message={message} />
          {rows.length === 1 ? (
            <>
              <TextField label="Name" value={rows[0].name} onChange={(e) => set(0, { name: e.target.value })} autoFocus error={fields.name} />
              <TextField label="Email" type="email" value={rows[0].email} onChange={(e) => set(0, { email: e.target.value })} error={fields.email} />
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">Role</span>
                <ChoiceSelect value={rows[0].role} onValueChange={(v) => set(0, { role: v })} options={INVITE_ROLES} label="Role" className="h-9 w-full" />
              </div>
            </>
          ) : (
            <div className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
              {rows.map((r, i) => (
                <div key={i} className="grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_11rem_2rem]">
                  <input aria-label={`Name ${i + 1}`} placeholder="Name" value={r.name} onChange={(e) => set(i, { name: e.target.value })} className="border-input bg-input/20 h-9 rounded-md border px-3 text-sm" />
                  <input aria-label={`Email ${i + 1}`} placeholder="Email" type="email" value={r.email} onChange={(e) => set(i, { email: e.target.value })} className="border-input bg-input/20 h-9 rounded-md border px-3 text-sm" />
                  <ChoiceSelect value={r.role} onValueChange={(v) => set(i, { role: v })} options={INVITE_ROLES} label={`Role ${i + 1}`} className="h-9 w-full" />
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove person ${i + 1}`} onClick={() => setRows((all) => all.filter((_, j) => j !== i))}><XIcon /></Button>
                </div>
              ))}
            </div>
          )}
          {rows.length < 100 && (
            <Button type="button" variant="ghost" className="text-muted-foreground h-7 w-fit px-2 text-sm" onClick={() => setRows((all) => [...all, blank(all[all.length - 1].role)])}>
              <PlusIcon data-icon="inline-start" /> Add another person
            </Button>
          )}
          <DialogFooter className="items-center pt-1">
            <DialogCancel disabled={invite.isPending} />
            <SubmitButton pending={invite.isPending} disabled={!filled.length} className="h-8">
              {filled.length > 1 ? `Send ${filled.length} invitations` : "Send invitation"}
            </SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
