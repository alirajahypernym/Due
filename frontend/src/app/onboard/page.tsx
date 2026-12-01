"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckIcon, PlusIcon, XIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { toast } from "sonner";

import { FormAlert, SubmitButton, TextField } from "@/components/form";
import { INVITE_ROLES } from "@/components/org-invite-dialog";
import { ChoiceSelect } from "@/components/nx/choice-select";
import { DueLogo } from "@/components/nx/due-logo";
import { PROJECT_KINDS } from "@/components/projects/kinds";
import { Button } from "@/components/ui/button";
import { ApiError, api } from "@/lib/api";
import { useMe } from "@/lib/queries";
import type { Invitation } from "@/lib/types";
import { formErrors } from "@/lib/use-form-error";
import { cn } from "@/lib/utils";
import { RouteTitle } from "@/components/route-title";

const ease = [0.23, 1, 0.32, 1] as const;
type Invite = { email: string; role: string };

function Steps({ step }: { step: number }) {
  const labels = ["Organization", "Team", "Review"];
  return (
    <ol className="flex items-center gap-3 text-sm">
      {labels.map((l, i) => (
        <li key={l} className="flex items-center gap-3">
          <span className={cn("flex items-center gap-2", i <= step ? "text-foreground" : "text-muted-foreground")}>
            <span
              className={cn(
                "grid size-5 place-items-center rounded-full border text-[0.7rem] transition-colors duration-200",
                i < step && "bg-primary border-primary text-primary-foreground",
                i === step && "border-primary text-primary-text",
              )}
            >
              {i < step ? <CheckIcon className="size-3" /> : i + 1}
            </span>
            {l}
          </span>
          {i < labels.length - 1 && <span className="bg-border h-px w-6" />}
        </li>
      ))}
    </ol>
  );
}

function Onboard() {
  const router = useRouter();
  const qc = useQueryClient();
  const params = useSearchParams();
  const { data: me, error } = useMe();
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [useCases, setUseCases] = useState<string[]>([]);
  const [invites, setInvites] = useState<Invite[]>([{ email: "", role: "MEMBER" }]);

  // Someone invited into an organization (a vendor sent a questionnaire, a bidder, a
  // new colleague) belongs on that invitation, not on setting up an organization of
  // their own. Every sign-in path without an organization lands here, so check here.
  const firstTime = !!me && !me.organizations.length && !params.get("new");
  const { data: received } = useQuery({
    queryKey: ["invitations", "received"],
    queryFn: () => api.get<Invitation[]>("/orgs/invitations/received"),
    enabled: firstTime,
    gcTime: 0, // always fresh: after declining, the declined invitation must not send them back
  });
  const waiting = received?.find((i) => i.is_open);

  useEffect(() => {
    if (error instanceof ApiError && error.status === 401) router.replace("/login?returnUrl=/onboard");
    else if (me && me.organizations.length && !params.get("new")) router.replace("/");
    else if (waiting) router.replace(`/invitations/${waiting.id}`);
  }, [me, error, router, params, waiting]);

  const create = useMutation({
    mutationFn: () =>
      api.post<{ skipped: { email: string; reason: string }[] }>("/orgs", {
        name,
        use_cases: useCases,
        invites: invites.filter((i) => i.email.trim()),
      }),
    meta: { silent: true },
    onSuccess: (r) => {
      qc.clear();
      r.skipped.forEach((s) => toast.warning(`${s.email}: ${s.reason}`));
      router.replace("/");
    },
  });
  const { fields, message } = formErrors(create.error);

  const pane = {
    initial: { opacity: 0, x: 12, filter: "blur(3px)" },
    animate: { opacity: 1, x: 0, filter: "blur(0px)" },
    exit: { opacity: 0, x: -12, filter: "blur(3px)" },
    transition: { duration: 0.25, ease },
  };

  return (
    <div className="bg-background flex min-h-svh flex-col px-6 py-8 sm:px-10">
      <RouteTitle />
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2">
          <DueLogo className="size-6" />
          <span className="font-sans text-lg font-semibold tracking-[-0.02em]">Due</span>
        </span>
        {params.get("new") && (
          <Link href="/" className="text-muted-foreground hover:text-foreground text-sm">
            Cancel
          </Link>
        )}
      </div>
      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-8 py-12">
        <Steps step={step} />
        <AnimatePresence mode="wait" initial={false}>
          {step === 0 && (
            <motion.form
              key="org"
              {...pane}
              className="flex flex-col gap-6"
              onSubmit={(e) => {
                e.preventDefault();
                if (name.trim()) setStep(1);
              }}
            >
              <header className="flex flex-col gap-1.5">
                <h1 className="font-heading text-[2.3rem]/[1.02] tracking-[-0.015em]">Set up your organization</h1>
                <p className="text-muted-foreground text-sm">Projects, people and billing live under it. Your 30-day trial starts now.</p>
              </header>
              <TextField label="Organization name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Metis Legal" error={fields.name} />
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 text-sm font-medium">What will you use Due for? <span className="text-muted-foreground font-normal">Optional</span></legend>
                <div className="flex flex-wrap gap-2">
                  {PROJECT_KINDS.filter((k) => k.kind !== "BLANK").map((k) => {
                    const on = useCases.includes(k.kind);
                    return (
                      <button
                        key={k.kind}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setUseCases((u) => (on ? u.filter((x) => x !== k.kind) : [...u, k.kind]))}
                        className={cn(
                          "rounded-full border px-3 py-1 text-sm transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97]",
                          on ? "border-primary bg-primary/10 text-primary-text" : "hover:border-foreground/25",
                        )}
                      >
                        {k.title}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              <div>
                <Button type="submit" disabled={!name.trim()} className="h-9 px-4 text-sm">
                  Continue
                </Button>
              </div>
            </motion.form>
          )}
          {step === 1 && (
            <motion.div key="team" {...pane} className="flex flex-col gap-6">
              <header className="flex flex-col gap-1.5">
                <h1 className="font-heading text-[2.3rem]/[1.02] tracking-[-0.015em]">Invite your team</h1>
                <p className="text-muted-foreground text-sm">They&apos;ll get an email to join {name}. You can skip this and invite people later.</p>
              </header>
              <ul className="flex flex-col gap-2">
                <AnimatePresence initial={false}>
                  {invites.map((inv, i) => (
                    <motion.li
                      key={i}
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.2, ease }}
                      className="grid grid-cols-[minmax(0,1fr)_11rem_1.75rem] items-center gap-2 overflow-hidden"
                    >
                      <input
                        type="email"
                        aria-label={`Email ${i + 1}`}
                        placeholder="name@company.com"
                        value={inv.email}
                        onChange={(e) => setInvites((all) => all.map((x, j) => (j === i ? { ...x, email: e.target.value } : x)))}
                        className="border-input bg-input/20 focus-visible:border-ring focus-visible:ring-ring h-9 rounded-md border px-3 text-sm outline-none focus-visible:ring-2"
                      />
                      <ChoiceSelect
                        value={inv.role}
                        onValueChange={(v) => setInvites((all) => all.map((x, j) => (j === i ? { ...x, role: v } : x)))}
                        options={INVITE_ROLES}
                        label={`Role ${i + 1}`}
                        className="h-9 w-full"
                      />
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Remove"
                        disabled={invites.length === 1}
                        onClick={() => setInvites((all) => all.filter((_, j) => j !== i))}
                      >
                        <XIcon />
                      </Button>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
              <Button variant="ghost" className="text-muted-foreground hover:text-foreground h-7 self-start px-2 text-sm" onClick={() => setInvites((a) => [...a, { email: "", role: "MEMBER" }])}>
                <PlusIcon data-icon="inline-start" /> Add another
              </Button>
              <div className="flex items-center gap-3">
                <Button variant="ghost" className="h-9 px-3 text-sm" onClick={() => setStep(0)}>
                  Back
                </Button>
                <Button className="h-9 px-4 text-sm" onClick={() => setStep(2)}>
                  Continue
                </Button>
              </div>
            </motion.div>
          )}
          {step === 2 && (
            <motion.form
              key="review"
              {...pane}
              className="flex flex-col gap-6"
              onSubmit={(e) => {
                e.preventDefault();
                create.mutate();
              }}
            >
              <header className="flex flex-col gap-1.5">
                <h1 className="font-heading text-[2.3rem]/[1.02] tracking-[-0.015em]">Ready to go</h1>
                <p className="text-muted-foreground text-sm">Check the details, then create your workspace.</p>
              </header>
              <FormAlert message={message ?? (fields.name ? `Organization name: ${fields.name}` : null)} />
              <dl className="divide-y rounded-lg border">
                <div className="flex justify-between gap-4 px-4 py-3 text-sm">
                  <dt className="text-muted-foreground">Organization</dt>
                  <dd className="truncate font-medium">{name}</dd>
                </div>
                <div className="flex justify-between gap-4 px-4 py-3 text-sm">
                  <dt className="text-muted-foreground">Invitations</dt>
                  <dd>{invites.filter((i) => i.email.trim()).length || "None yet"}</dd>
                </div>
                <div className="flex justify-between gap-4 px-4 py-3 text-sm">
                  <dt className="text-muted-foreground">Plan</dt>
                  <dd>30-day trial, 10 seats</dd>
                </div>
              </dl>
              <div className="flex items-center gap-3">
                <Button variant="ghost" className="h-9 px-3 text-sm" onClick={() => setStep(1)}>
                  Back
                </Button>
                <SubmitButton pending={create.isPending}>Create workspace</SubmitButton>
              </div>
            </motion.form>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export default function OnboardPage() {
  return (
    <Suspense>
      <Onboard />
    </Suspense>
  );
}
