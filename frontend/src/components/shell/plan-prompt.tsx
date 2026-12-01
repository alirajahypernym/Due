"use client";

import { CheckIcon, SparklesIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { money, useBilling } from "@/lib/billing";
import { useActiveOrg } from "@/lib/queries";

/** Opens when the server says something needs a paid plan (code `plan_required`). */
export function PlanPrompt() {
  const [reason, setReason] = useState<string | null>(null);
  useEffect(() => {
    const on = (e: Event) => setReason((e as CustomEvent<string>).detail || "This is part of a paid plan.");
    window.addEventListener("due:plan-required", on);
    return () => window.removeEventListener("due:plan-required", on);
  }, []);
  return (
    <Dialog open={!!reason} onOpenChange={(o) => !o && setReason(null)}>
      {reason && <PlanPromptBody reason={reason} onClose={() => setReason(null)} />}
    </Dialog>
  );
}

function PlanPromptBody({ reason, onClose }: { reason: string; onClose: () => void }) {
  const { data } = useBilling();
  const { data: org } = useActiveOrg();
  const manager = org?.role === "OWNER" || org?.role === "ADMIN";
  const teams = data?.plans.find((p) => p.id === "TEAMS");
  const month = teams?.prices?.month;
  return (
    <DialogContent className="gap-5 sm:max-w-md">
      <DialogHeader className="gap-1">
        <span className="bg-primary/10 text-primary-text mb-2 grid size-9 place-items-center rounded-full"><SparklesIcon className="size-4" /></span>
        <DialogTitle className="text-lg">Pick a plan</DialogTitle>
        <DialogDescription className="text-sm">{reason}</DialogDescription>
      </DialogHeader>
      {teams && (
        <div className="rounded-xl border p-4">
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-medium">{teams.name}</span>
            {month?.available && <span className="text-sm"><span className="font-heading text-lg">{money(month.amount, teams.currency)}</span> <span className="text-muted-foreground">{teams.per ?? "per seat a month"}</span></span>}
          </div>
          <ul className="text-muted-foreground mt-3 flex flex-col gap-1.5 text-sm">
            {teams.features.slice(0, 4).map((f) => <li key={f} className="flex gap-2"><CheckIcon className="text-foreground mt-0.5 size-3.5 shrink-0" />{f}</li>)}
          </ul>
        </div>
      )}
      {!manager && <p className="text-muted-foreground text-sm">Ask an owner or admin of your organization to choose a plan.</p>}
      <DialogFooter className="items-center">
        <Button variant="ghost" className="h-8" onClick={onClose}><XIcon data-icon="inline-start" /> Not now</Button>
        {manager && <Button className="h-8" render={<Link href="/settings/billing" onClick={onClose} />} nativeButton={false}>See plans</Button>}
      </DialogFooter>
    </DialogContent>
  );
}

/** The last days of a trial: a quiet reminder above every page (legacy showed it from 5 days out). */
export function TrialBanner() {
  const { data: org } = useActiveOrg();
  const [hidden, setHidden] = useState(false);
  if (hidden || !org || org.plan !== "TRIAL" || org.trial_days_left === null || org.is_read_only || org.trial_days_left > 5) return null;
  const d = org.trial_days_left;
  return (
    <div role="status" className="bg-primary/[0.06] flex items-center gap-3 border-b px-4 py-2 text-sm">
      <SparklesIcon className="text-primary-text size-4 shrink-0" />
      <span className="min-w-0 flex-1">Your trial ends {d === 0 ? "today" : `in ${d} day${d === 1 ? "" : "s"}`}. Choose a plan to keep working without interruption.</span>
      <Link href="/settings/billing" className="font-medium underline-offset-4 hover:underline">See plans</Link>
      <Button variant="ghost" size="icon-sm" aria-label="Hide for now" onClick={() => setHidden(true)}><XIcon /></Button>
    </div>
  );
}
