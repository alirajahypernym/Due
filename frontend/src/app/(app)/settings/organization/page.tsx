"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { FormAlert, SubmitButton, TextField } from "@/components/form";
import { DueRing } from "@/components/nx/due-ring";
import { ImagePicker } from "@/components/settings/image-picker";
import { api } from "@/lib/api";
import { longDate } from "@/lib/format";
import { keys, useActiveOrg } from "@/lib/queries";
import type { Organization } from "@/lib/types";
import { formErrors } from "@/lib/use-form-error";

const PLAN = { TRIAL: "Trial", TEAMS: "Teams", ENTERPRISE: "Enterprise" } as const;

export default function OrganizationPage() {
  const qc = useQueryClient();
  const { data: org } = useActiveOrg();
  const [name, setName] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => api.patch<Organization>("/orgs/active", { name }),
    meta: { silent: true },
    onSuccess: (o) => {
      qc.setQueryData(keys.org, o);
      qc.invalidateQueries({ queryKey: keys.me });
      setName(null);
      toast.success("Organization saved");
    },
  });
  const { fields, message } = formErrors(save.error);
  if (!org) return null;
  const isManager = org.role === "OWNER" || org.role === "ADMIN";
  const value = name ?? org.name;

  return (
    <div className="flex flex-col">
      <section className="grid gap-x-12 gap-y-4 pb-8 md:grid-cols-[16rem_minmax(0,1fr)]">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-medium">Details</h2>
          <p className="text-muted-foreground text-sm">How the organization appears to everyone you work with.</p>
        </div>
        <form
          noValidate
          className="flex max-w-xl flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <FormAlert message={message} />
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Logo</span>
            <ImagePicker
              path="/orgs/active/logo"
              url={org.logo_url}
              shape="logo"
              label="Logo"
              disabled={!isManager}
              fallback={<span className="font-heading text-xl">{org.name.slice(0, 1).toUpperCase()}</span>}
              onChanged={() => { qc.invalidateQueries({ queryKey: keys.org }); qc.invalidateQueries({ queryKey: keys.me }); qc.invalidateQueries({ queryKey: ["orgs"] }); }}
              onRemove={() => api.delete("/orgs/active/logo")}
            />
          </div>
          <TextField label="Name" value={value} disabled={!isManager} onChange={(e) => setName(e.target.value)} error={fields.name} />
          {isManager && (
            <div>
              <SubmitButton pending={save.isPending} disabled={!name || name === org.name} className="h-8">
                Save changes
              </SubmitButton>
            </div>
          )}
        </form>
      </section>

      <section className="grid gap-x-12 gap-y-4 border-t py-8 md:grid-cols-[16rem_minmax(0,1fr)]">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-medium">Plan</h2>
          <p className="text-muted-foreground text-sm">Your subscription and seats.</p>
        </div>
        <dl className="grid max-w-xl grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-3">
          <div className="flex flex-col gap-1">
            <dt className="text-muted-foreground text-xs">Plan</dt>
            <dd className="text-sm font-medium">{PLAN[org.plan]}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-muted-foreground text-xs">Seats</dt>
            <dd className="text-sm">
              {org.seats_used} of {org.max_seats}
            </dd>
          </div>
          {org.plan === "TRIAL" && org.trial_ends_at && (
            <div className="flex flex-col gap-1">
              <dt className="text-muted-foreground text-xs">Trial</dt>
              <dd className="flex items-center gap-2 text-sm">
                <DueRing daysLeft={org.is_read_only ? -1 : org.trial_days_left} window={30} />
                {org.is_read_only ? "Ended" : `Ends ${longDate(org.trial_ends_at)}`}
              </dd>
            </div>
          )}
        </dl>
      </section>
    </div>
  );
}
