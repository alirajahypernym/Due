"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";

import { Passkeys, Sessions, TwoStep } from "@/components/account/security";
import { FormAlert, PasswordField, SubmitButton, TextField } from "@/components/form";
import { SwitchRow } from "@/components/switch-row";
import { api } from "@/lib/api";
import { keys, useMe } from "@/lib/queries";
import type { Me } from "@/lib/types";
import { formErrors } from "@/lib/use-form-error";
import { cn } from "@/lib/utils";

type Notif = { level: "everything" | "mentions" | "none"; email: boolean; own_activity: boolean };

function Section({ id, title, description, children }: { id?: string; title: string; description: string; children: ReactNode }) {
  return (
    <section id={id} className="grid scroll-mt-8 gap-x-12 gap-y-4 border-t py-8 first:border-t-0 first:pt-0 md:grid-cols-[16rem_minmax(0,1fr)]">
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-medium">{title}</h2>
        <p className="text-muted-foreground text-sm text-pretty">{description}</p>
      </div>
      <div className="max-w-xl">{children}</div>
    </section>
  );
}

function Profile({ me }: { me: Me }) {
  const qc = useQueryClient();
  const [name, setName] = useState(me.name);
  const save = useMutation({
    mutationFn: () => api.patch<Me>("/auth/me", { name }),
    meta: { silent: true },
    onSuccess: (m) => {
      qc.setQueryData(keys.me, m);
      toast.success("Profile saved");
    },
  });
  const { fields, message } = formErrors(save.error);
  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(e) => (e.preventDefault(), save.mutate())}>
      <FormAlert message={message} />
      <TextField label="Full name" value={name} onChange={(e) => setName(e.target.value)} error={fields.name} autoComplete="name" />
      <TextField label="Email" value={me.email} disabled hint="Your sign-in address. Contact support to change it." />
      <div>
        <SubmitButton pending={save.isPending} disabled={name.trim() === me.name || !name.trim()} className="h-8">
          Save profile
        </SubmitButton>
      </div>
    </form>
  );
}

function Password({ me }: { me: Me }) {
  const [form, setForm] = useState({ current_password: "", new_password: "" });
  const save = useMutation({
    mutationFn: () => api.put("/auth/me/password", form),
    meta: { silent: true },
    onSuccess: () => {
      setForm({ current_password: "", new_password: "" });
      toast.success("Password changed");
    },
  });
  const { fields, message } = formErrors(save.error);
  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(e) => (e.preventDefault(), save.mutate())}>
      <FormAlert message={message} />
      {me.has_password && (
        <PasswordField
          label="Current password"
          autoComplete="current-password"
          value={form.current_password}
          onChange={(e) => setForm({ ...form, current_password: e.target.value })}
          error={fields.current_password}
        />
      )}
      <PasswordField
        label="New password"
        autoComplete="new-password"
        value={form.new_password}
        onChange={(e) => setForm({ ...form, new_password: e.target.value })}
        error={fields.new_password}
        hint="At least 10 characters."
      />
      <div>
        <SubmitButton pending={save.isPending} disabled={!form.new_password} className="h-8">
          Change password
        </SubmitButton>
      </div>
    </form>
  );
}

const LEVELS: { value: Notif["level"]; title: string; body: string }[] = [
  { value: "everything", title: "Everything", body: "Mentions, document updates, deadlines and all activity." },
  { value: "mentions", title: "Mentions only", body: "Only when someone mentions you or replies to you." },
  { value: "none", title: "Nothing", body: "Turn every notification off." },
];

function Notifications() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["notifications"], queryFn: () => api.get<Notif>("/auth/me/notifications") });
  const save = useMutation({
    mutationFn: (patch: Partial<Notif>) => api.patch<Notif>("/auth/me/notifications", patch),
    onMutate: async (patch) => {
      qc.setQueryData<Notif>(["notifications"], (old) => (old ? { ...old, ...patch } : old));
    },
    onSuccess: (n) => {
      qc.setQueryData(["notifications"], n);
      toast.success("Notification settings saved");
    },
  });
  if (!data) return null;
  return (
    <div className="flex flex-col gap-6">
      <div role="radiogroup" aria-label="What to be told about" className="flex flex-col gap-2">
        {LEVELS.map((l) => {
          const on = data.level === l.value;
          return (
            <button
              key={l.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => save.mutate({ level: l.value })}
              className={cn(
                "flex items-start gap-3 rounded-lg border p-3 text-left transition-colors duration-150",
                on ? "border-primary/50 bg-primary/[0.04]" : "hover:border-foreground/20",
              )}
            >
              <span className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border", on ? "border-primary" : "border-foreground/25")}>
                {on && <span className="bg-primary size-2 rounded-full" />}
              </span>
              <span className="flex flex-col">
                <span className="text-sm font-medium">{l.title}</span>
                <span className="text-muted-foreground text-sm">{l.body}</span>
              </span>
            </button>
          );
        })}
      </div>
      <SwitchRow className="border-t pt-4" title="Email" hint="Send notifications to your inbox." checked={data.email} onCheckedChange={(v) => save.mutate({ email: v })} />
      <SwitchRow title="My own activity" hint="Also tell me about things I did myself." checked={data.own_activity} onCheckedChange={(v) => save.mutate({ own_activity: v })} />
    </div>
  );
}

export default function AccountPage() {
  const { data: me } = useMe();
  if (!me) return null;
  return (
    <div className="flex max-w-6xl flex-col gap-10">
      <header className="nx-rise flex flex-col gap-1.5">
        <h1 className="font-heading text-[2.4rem]/[0.95] tracking-[-0.01em]">Account</h1>
        <p className="text-muted-foreground text-sm">Your profile, sign-in security and what Due tells you about.</p>
      </header>
      <div>
        <Section title="Profile" description="Your name as everyone on your projects sees it.">
          <Profile me={me} />
        </Section>
        <Section title="Password" description="Used to sign in with your email.">
          <Password me={me} />
        </Section>
        <Section id="security" title="Two-step sign-in" description="A second check after your password, so a leaked password alone can't open your account.">
          <TwoStep />
        </Section>
        <Section id="passkeys" title="Passkeys" description="Sign in with Face ID, Touch ID, Windows Hello or a security key instead of a password and code.">
          <Passkeys />
        </Section>
        <Section id="sessions" title="Where you're signed in" description="Browsers signed in to your account. Sign out any you don't recognise.">
          <Sessions />
        </Section>
        <Section id="notifications" title="Notifications" description="What Due tells you about, and where.">
          <Notifications />
        </Section>
      </div>
    </div>
  );
}
