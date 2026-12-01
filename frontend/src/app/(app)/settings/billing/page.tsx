"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckIcon, CreditCardIcon, ExternalLinkIcon, MailIcon, MinusIcon, PlusIcon, ReceiptTextIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { toast } from "sonner";

import { DueRing } from "@/components/nx/due-ring";
import { EmptyState } from "@/components/nx/empty-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { money, useBilling } from "@/lib/billing";
import { cn } from "@/lib/utils";

const STATUS: Record<string, { label: string; tone: string }> = {
  active: { label: "Active", tone: "text-[oklch(0.45_0.14_150)] dark:text-success" },
  trialing: { label: "Trialing", tone: "text-primary-text" },
  past_due: { label: "Payment overdue", tone: "text-destructive" },
  canceled: { label: "Cancelled", tone: "text-muted-foreground" },
  unpaid: { label: "Unpaid", tone: "text-destructive" },
  incomplete: { label: "Waiting for payment", tone: "text-[oklch(0.55_0.14_65)]" },
};

function Billing() {
  const qc = useQueryClient();
  const params = useSearchParams();
  const { data, isLoading, error } = useBilling();
  const [interval, setInterval] = useState<"month" | "year">("month");
  const [seats, setSeats] = useState<number | null>(null);

  useEffect(() => {
    const c = params.get("checkout");
    if (c === "success") toast.success("Thanks! Your plan updates as soon as Stripe confirms the payment.");
    if (c === "cancelled") toast("Checkout cancelled. Nothing was charged.");
  }, [params]);
  useEffect(() => {
    if (data && seats === null) setSeats(Math.max(data.subscription?.seats ?? data.seats.max, data.seats.used, 1));
  }, [data, seats]);

  const go = (url: string) => { window.location.href = url; };
  const checkout = useMutation({ mutationFn: () => api.post<{ url: string }>("/billing/checkout", { plan: "TEAMS", interval, seats }), onSuccess: (r) => go(r.url) });
  const portal = useMutation({ mutationFn: () => api.post<{ url: string }>("/billing/portal"), onSuccess: (r) => go(r.url) });
  const changeSeats = useMutation({
    mutationFn: () => api.put<{ seats: { used: number; max: number } }>("/billing/seats", { seats }),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ["billing"] }); qc.invalidateQueries({ queryKey: ["org"] }); toast.success(`You now have ${r.seats.max} seats`); },
  });

  if (error) return <EmptyState scene="broken" title="Billing is for owners and admins" description={error.message} />;
  if (isLoading || !data || seats === null) return <div className="flex flex-col gap-4"><Skeleton className="h-32 w-full" /><Skeleton className="h-64 w-full" /></div>;

  const sub = data.subscription;
  const live = !!sub && ["active", "trialing", "past_due"].includes(sub.status);
  const teams = data.plans.find((p) => p.id === "TEAMS")!;
  const enterprise = data.plans.find((p) => p.id === "ENTERPRISE")!;
  const price = teams.prices?.[interval];
  const st = sub ? STATUS[sub.status] ?? { label: sub.status, tone: "text-muted-foreground" } : null;
  const minSeats = Math.max(data.seats.used, 1);

  return (
    <div className="flex flex-col gap-8">
      <section className="bg-card grid gap-6 rounded-xl border p-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
        <div className="flex items-start gap-4">
          {data.plan === "TRIAL" ? (
            <DueRing daysLeft={data.read_only ? -1 : data.trial_days_left} window={30} size={40} />
          ) : (
            <span className="bg-primary/[0.08] text-primary-text grid size-10 place-items-center rounded-lg"><CreditCardIcon className="size-5" /></span>
          )}
          <div className="min-w-0">
            <p className="text-muted-foreground text-xs">Current plan</p>
            <p className="font-heading text-[1.9rem]/[1.05]">{data.plan_label}</p>
            <p className="text-muted-foreground mt-1 text-sm">
              {data.plan === "TRIAL"
                ? data.read_only ? "Your trial has ended. Everything stays readable; choose a plan to keep working." : `${data.trial_days_left} day${data.trial_days_left === 1 ? "" : "s"} left in your free trial.`
                : sub ? <><span className={cn("font-medium", st!.tone)}>{st!.label}</span>{sub.current_period_end && ` · ${sub.cancel_at_period_end ? "ends" : "renews"} ${new Date(sub.current_period_end).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}`} · billed {sub.interval === "year" ? "yearly" : "monthly"}</> : "Managed by our team."}
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-1.5 md:items-end">
          <p className="text-muted-foreground text-xs">Seats</p>
          <p className="text-sm"><span className="font-heading text-[1.6rem] tabular-nums">{data.seats.used}</span> <span className="text-muted-foreground">of {data.seats.max} used</span></p>
          <span className="bg-muted h-1.5 w-40 overflow-hidden rounded-full"><span className="bg-primary block h-full origin-left rounded-full transition-transform duration-500" style={{ transform: `scaleX(${Math.min(1, data.seats.used / Math.max(1, data.seats.max))})` }} /></span>
          <p className="text-muted-foreground text-xs">Clients and vendors join free.</p>
        </div>
      </section>

      {!data.configured && (
        <p className="bg-warning/10 text-foreground rounded-lg px-4 py-3 text-sm">Online payments aren&apos;t set up on this server yet, so checkout is turned off. To change your plan, email <a className="font-medium underline underline-offset-4" href={`mailto:${enterprise.contact}`}>{enterprise.contact}</a>.</p>
      )}

      {live ? (
        <section className="grid gap-6 md:grid-cols-2">
          <div className="flex flex-col gap-3 rounded-xl border p-5">
            <h2 className="text-base font-medium">Seats</h2>
            <p className="text-muted-foreground text-sm">Owners, admins and members each take a seat. Changes are prorated on your next invoice.</p>
            <SeatStepper value={seats} min={minSeats} onChange={setSeats} />
            <Button className="h-8 w-fit" disabled={seats === sub!.seats || changeSeats.isPending || !data.configured} onClick={() => changeSeats.mutate()}>
              {seats === sub!.seats ? "No change" : `Change to ${seats} seats`}
            </Button>
          </div>
          <div className="flex flex-col gap-3 rounded-xl border p-5">
            <h2 className="text-base font-medium">Payment and invoices</h2>
            <p className="text-muted-foreground text-sm">Update your card, billing address or plan, or cancel, in Stripe&apos;s secure portal.</p>
            <Button variant="outline" className="h-8 w-fit" disabled={portal.isPending || !data.configured} onClick={() => portal.mutate()}><ExternalLinkIcon data-icon="inline-start" /> Manage billing</Button>
          </div>
        </section>
      ) : (
        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-medium">Choose a plan</h2>
            <div className="bg-muted flex rounded-lg p-0.5" role="tablist" aria-label="Billing interval">
              {(["month", "year"] as const).map((i) => (
                <button key={i} type="button" role="tab" aria-selected={interval === i} onClick={() => setInterval(i)} className={cn("rounded-md px-3 py-1 text-sm transition-colors", interval === i ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground")}>
                  {i === "month" ? "Monthly" : "Yearly"}{i === "year" && teams.prices && <span className="text-primary-text ml-1.5 text-xs">save {Math.round((1 - teams.prices.year.amount / (teams.prices.month.amount * 12)) * 100)}%</span>}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <article className="ring-primary/30 relative flex flex-col gap-4 rounded-xl border p-5 ring-1">
              <div>
                <p className="font-heading text-[1.6rem]/none">{teams.name}</p>
                {price && <p className="mt-2 text-sm"><span className="font-heading text-[2rem] tabular-nums">{money(price.amount, teams.currency)}</span> <span className="text-muted-foreground">per seat / {interval}</span></p>}
              </div>
              <ul className="flex flex-col gap-1.5 text-sm">{teams.features.map((f) => <li key={f} className="flex gap-2"><CheckIcon className="text-primary-text mt-0.5 size-4 shrink-0" />{f}</li>)}</ul>
              <div className="mt-auto flex flex-col gap-3 border-t pt-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm">Seats</span>
                  <SeatStepper value={seats} min={minSeats} onChange={setSeats} />
                </div>
                {price && <p className="text-muted-foreground text-sm">Total <span className="text-foreground font-medium tabular-nums">{money(price.amount * seats, teams.currency)}</span> / {interval}, plus any tax.</p>}
                <Button className="h-9" disabled={!data.configured || !price?.available || checkout.isPending} onClick={() => checkout.mutate()}>Continue to payment</Button>
              </div>
            </article>
            <article className="flex flex-col gap-4 rounded-xl border p-5">
              <div>
                <p className="font-heading text-[1.6rem]/none">{enterprise.name}</p>
                <p className="text-muted-foreground mt-2 text-sm">For firms running many deals at once.</p>
              </div>
              <ul className="flex flex-col gap-1.5 text-sm">{enterprise.features.map((f) => <li key={f} className="flex gap-2"><CheckIcon className="text-primary-text mt-0.5 size-4 shrink-0" />{f}</li>)}</ul>
              <Button variant="outline" className="mt-auto h-9" nativeButton={false} render={<a href={`mailto:${enterprise.contact}?subject=Due%20Enterprise`} />}><MailIcon data-icon="inline-start" /> Talk to us</Button>
            </article>
          </div>
        </section>
      )}

      {data.invoices.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-base font-medium">Invoices</h2>
          <ul className="divide-y rounded-xl border">
            {data.invoices.map((i) => (
              <li key={i.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <ReceiptTextIcon className="text-muted-foreground size-4" />
                <span className="ref text-xs">{i.number ?? "Draft"}</span>
                <span className="text-muted-foreground">{new Date(i.created * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</span>
                <span className="ml-auto tabular-nums">{money(i.total, i.currency)}</span>
                <span className={cn("w-16 text-xs", i.status === "paid" ? "text-[oklch(0.45_0.14_150)]" : "text-muted-foreground")}>{i.status}</span>
                {i.url && <a href={i.url} target="_blank" rel="noreferrer" className="text-primary-text text-xs hover:underline">View</a>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function SeatStepper({ value, min, onChange }: { value: number; min: number; onChange: (n: number) => void }) {
  return (
    <div className="flex w-fit items-center rounded-md border">
      <Button variant="ghost" size="icon-sm" aria-label="Fewer seats" disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}><MinusIcon /></Button>
      <input aria-label="Seats" inputMode="numeric" value={value} onChange={(e) => { const n = parseInt(e.target.value, 10); if (!Number.isNaN(n)) onChange(Math.min(500, Math.max(min, n))); }} className="w-12 bg-transparent text-center text-sm tabular-nums outline-none" />
      <Button variant="ghost" size="icon-sm" aria-label="More seats" disabled={value >= 500} onClick={() => onChange(value + 1)}><PlusIcon /></Button>
    </div>
  );
}

export default function BillingPage() {
  return (
    <Suspense>
      <Billing />
    </Suspense>
  );
}
