"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { SendIcon, Trash2Icon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";

import { DatePicker } from "@/components/date-picker";
import { FormAlert, SubmitButton, TextField } from "@/components/form";
import { ChoiceSelect } from "@/components/nx/choice-select";
import { ConfirmDialog } from "@/components/nx/confirm-dialog";
import { PersonAvatar } from "@/components/nx/person-avatar";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { useRoomPeople } from "@/lib/dataroom";
import { ago } from "@/lib/format";
import type { Risk } from "@/lib/review";
import { formErrors } from "@/lib/use-form-error";
import { cn } from "@/lib/utils";

const CATEGORIES = [
  { value: "", label: "Not set" },
  { value: "STRATEGIC", label: "Strategic" },
  { value: "OPERATIONAL", label: "Operational" },
  { value: "FINANCIAL", label: "Financial" },
  { value: "COMPLIANCE", label: "Compliance" },
  { value: "INFORMATION_SECURITY", label: "Information security" },
  { value: "OTHER", label: "Other" },
];
const LEVELS = [
  { value: "LOW", label: "Low" },
  { value: "MEDIUM", label: "Medium" },
  { value: "HIGH", label: "High" },
];
const STATUSES = [
  { value: "OPEN", label: "Open" },
  { value: "IN_PROGRESS", label: "In progress" },
  { value: "CLOSED", label: "Closed" },
];
const CURRENCIES = ["AUD", "USD", "GBP", "EUR", "NZD", "SGD", "CAD", "PKR", "AED"].map((c) => ({ value: c, label: c }));

type Draft = Partial<Risk> & { owner_ids?: string[]; document_ids?: string[] };

function Area({ label, hint, value, onChange, error }: { label: string; hint?: string; value: string; onChange: (v: string) => void; error?: string }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <Textarea value={value} onChange={(e) => onChange(e.target.value)} className="min-h-16 text-sm md:text-sm" aria-invalid={!!error} />
      {error ? <span className="text-destructive text-xs">{error}</span> : hint ? <span className="text-muted-foreground text-xs">{hint}</span> : null}
    </label>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-4 border-t pt-5 first:border-0 first:pt-0">
      <legend className="text-muted-foreground mb-1 text-xs font-medium">{title}</legend>
      {children}
    </fieldset>
  );
}

export function RiskSheet({
  project,
  risk,
  open,
  onOpenChange,
  insuranceTypes,
  canDelete,
}: {
  project: string;
  risk: Risk | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  insuranceTypes: string[];
  canDelete: boolean;
}) {
  const qc = useQueryClient();
  const isNew = !risk;
  const [d, setD] = useState<Draft>(() =>
    risk
      ? { ...risk, owner_ids: risk.owners.map((o) => o.id), document_ids: risk.documents.map((x) => x.id) }
      : { status: "OPEN", risk_level: "LOW", category: "", insurance_types: [], owner_ids: [], document_ids: [] },
  );
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const { data: people } = useRoomPeople(project, open);
  const { data: full } = useQuery({
    queryKey: ["risk", project, risk?.id],
    queryFn: () => api.get<Risk>(`/projects/${project}/risks/${risk!.id}`),
    enabled: open && !!risk,
  });
  const [comment, setComment] = useState("");
  const [confirm, setConfirm] = useState(false);

  const save = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = {};
      const fields = ["event", "description", "category", "causes", "controls", "consequences", "risk_level", "residual_risk", "max_possible_loss_currency", "max_possible_loss", "max_probable_loss_currency", "max_probable_loss", "tolerance", "key_risk_indicators", "actions", "critical_success_factors", "review_date", "insurance_types", "status", "owner_ids", "document_ids"] as const;
      fields.forEach((f) => {
        const v = d[f as keyof Draft];
        if (v !== undefined) body[f] = v === "" && (f === "max_possible_loss" || f === "max_probable_loss") ? null : v;
      });
      return isNew ? api.post<Risk>(`/projects/${project}/risks`, body) : api.patch<Risk>(`/projects/${project}/risks/${risk!.id}`, body);
    },
    meta: { silent: true },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["risks", project] });
      toast.success(isNew ? `Risk #${r.reference} added` : `Risk #${r.reference} saved`);
      onOpenChange(false);
    },
  });
  const del = useMutation({
    mutationFn: () => api.delete(`/projects/${project}/risks/${risk!.id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["risks", project] });
      toast.success("Risk deleted");
      setConfirm(false);
      onOpenChange(false);
    },
  });
  const post = useMutation({
    mutationFn: () => api.post(`/projects/${project}/risks/${risk!.id}/comments`, { body: comment }),
    onSuccess: () => {
      setComment("");
      qc.invalidateQueries({ queryKey: ["risk", project, risk?.id] });
      qc.invalidateQueries({ queryKey: ["risks", project] });
    },
  });
  const { fields: fe, message } = formErrors(save.error);
  const str = (k: keyof Draft) => (d[k] as string | undefined) ?? "";

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 sm:max-w-2xl">
        <SheetHeader className="border-b">
          <SheetTitle className="text-base">{isNew ? "Add a risk" : `Risk #${risk.reference}`}</SheetTitle>
          <SheetDescription className="text-sm">
            {risk?.key_issue_id ? "Suggested by a review rule. Adjust anything that doesn't fit this deal." : "Record what could go wrong, how likely it is and what you'll do about it."}
          </SheetDescription>
        </SheetHeader>
        <form
          noValidate
          id="risk-form"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
          className="flex flex-1 flex-col gap-6 overflow-y-auto px-4 py-5"
        >
          <FormAlert message={message} />
          <Group title="The risk">
            <TextField label="Event" value={str("event")} onChange={(e) => set("event", e.target.value)} error={fe.event} hint="The activity, event or contract the risk comes from." />
            <Area label="Risk" value={str("description")} onChange={(v) => set("description", v)} hint="What can go wrong?" />
            <div className="grid gap-4 sm:grid-cols-3">
              <LabeledSelect label="Category" value={str("category")} options={CATEGORIES} onChange={(v) => set("category", v)} />
              <LabeledSelect label="Risk level" value={str("risk_level") || "LOW"} options={LEVELS} onChange={(v) => set("risk_level", v as Risk["risk_level"])} />
              <LabeledSelect label="Status" value={str("status") || "OPEN"} options={STATUSES} onChange={(v) => set("status", v as Risk["status"])} />
            </div>
          </Group>
          <Group title="Cause and effect">
            <Area label="Causes" value={str("causes")} onChange={(v) => set("causes", v)} hint="What could cause it to happen?" />
            <Area label="Controls" value={str("controls")} onChange={(v) => set("controls", v)} hint="What already prevents it or limits the impact?" />
            <Area label="Consequences" value={str("consequences")} onChange={(v) => set("consequences", v)} />
          </Group>
          <Group title="Assessment">
            <div className="grid gap-4 sm:grid-cols-2">
              <Money label="Maximum possible loss" hint="Without controls" currency={str("max_possible_loss_currency") || "AUD"} amount={str("max_possible_loss")} onChange={(c, a) => { set("max_possible_loss_currency", c); set("max_possible_loss", a); }} error={fe.max_possible_loss ?? fe.max_possible_loss_currency} />
              <Money label="Maximum probable loss" hint="With controls" currency={str("max_probable_loss_currency") || "AUD"} amount={str("max_probable_loss")} onChange={(c, a) => { set("max_probable_loss_currency", c); set("max_probable_loss", a); }} error={fe.max_probable_loss ?? fe.max_probable_loss_currency} />
            </div>
            <Area label="Residual risk" value={str("residual_risk")} onChange={(v) => set("residual_risk", v)} hint="What remains after the controls." />
            <Area label="Tolerance" value={str("tolerance")} onChange={(v) => set("tolerance", v)} hint="Will you accept it, and up to what level?" />
            <Area label="Key risk indicators" value={str("key_risk_indicators")} onChange={(v) => set("key_risk_indicators", v)} />
          </Group>
          <Group title="Treatment">
            <Area label="Actions" value={str("actions")} onChange={(v) => set("actions", v)} hint="What you'll do about it, beyond the existing controls." />
            <Area label="Critical success factors" value={str("critical_success_factors")} onChange={(v) => set("critical_success_factors", v)} hint="What needs to go right?" />
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Insurance</span>
              <div className="flex flex-wrap gap-1.5">
                {insuranceTypes.map((t) => {
                  const on = (d.insurance_types ?? []).includes(t);
                  return (
                    <button key={t} type="button" aria-pressed={on} onClick={() => set("insurance_types", on ? (d.insurance_types ?? []).filter((x) => x !== t) : [...(d.insurance_types ?? []), t])} className={cn("rounded-full border px-3 py-1 text-sm transition-colors", on ? "border-primary bg-primary/10 text-primary-text" : "hover:border-foreground/25")}>
                      {t}
                    </button>
                  );
                })}
              </div>
            </div>
          </Group>
          <Group title="Ownership">
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Owners</span>
              <div className="flex flex-wrap gap-1.5">
                {(people ?? []).map((p) => {
                  const on = (d.owner_ids ?? []).includes(p.id);
                  return (
                    <button key={p.id} type="button" aria-pressed={on} onClick={() => set("owner_ids", on ? (d.owner_ids ?? []).filter((x) => x !== p.id) : [...(d.owner_ids ?? []), p.id])} className={cn("inline-flex items-center gap-1.5 rounded-full border py-0.5 pr-3 pl-0.5 text-sm transition-colors", on ? "border-primary bg-primary/10 text-primary-text" : "hover:border-foreground/25")}>
                      <PersonAvatar name={p.name} size="xs" titled={false} /> {p.name}
                    </button>
                  );
                })}
              </div>
              {fe.owner_ids && <span className="text-destructive text-xs">{fe.owner_ids}</span>}
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Review date</span>
              <DatePicker selected={d.review_date ? parseISO(d.review_date) : null} onSelect={(x) => set("review_date", x ? format(x, "yyyy-MM-dd") : null)} placeholder="No review date" className="h-9 w-56 justify-start text-sm" />
            </div>
            {!!risk?.documents.length && (
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">Documents</span>
                <ul className="text-sm">{risk.documents.map((x) => <li key={x.id} className="text-muted-foreground">{x.name}</li>)}</ul>
              </div>
            )}
            {risk?.recommendation && (
              <div className="bg-muted/50 rounded-lg p-3 text-sm">
                <p className="font-medium">{risk.recommendation_title || "Recommendation"}</p>
                <p className="text-muted-foreground mt-1 text-pretty">{risk.recommendation}</p>
              </div>
            )}
          </Group>

          {risk && (
            <Group title="Discussion">
              <ul className="flex flex-col gap-3">
                {(full?.comments ?? []).map((c) => (
                  <li key={c.id} className="flex gap-2.5">
                    <PersonAvatar name={c.user.name} size="sm" personId={c.user.id} />
                    <div className="min-w-0">
                      <p className="text-sm"><span className="font-medium">{c.user.name}</span> <span className="text-muted-foreground text-xs">{ago(c.created_at)}</span></p>
                      <p className="text-sm/relaxed whitespace-pre-line">{c.body}</p>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="flex items-end gap-2">
                <Textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Add a comment…" className="min-h-10 text-sm md:text-sm" onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && comment.trim()) post.mutate(); }} />
                <Button type="button" size="icon" aria-label="Post comment" disabled={!comment.trim() || post.isPending} onClick={() => post.mutate()}>
                  <SendIcon />
                </Button>
              </div>
            </Group>
          )}
        </form>
        <footer className="flex items-center gap-2 border-t px-4 py-3">
          {risk && canDelete && (
            <Button type="button" variant="ghost" className="text-destructive hover:text-destructive h-8 px-2.5 text-sm" onClick={() => setConfirm(true)}>
              <Trash2Icon data-icon="inline-start" /> Delete
            </Button>
          )}
          <Button type="button" variant="ghost" className="ml-auto h-8 px-3 text-sm" onClick={() => onOpenChange(false)}>Cancel</Button>
          <SubmitButton form="risk-form" pending={save.isPending} className="h-8">{isNew ? "Add risk" : "Save risk"}</SubmitButton>
        </footer>
        <ConfirmDialog open={confirm} onOpenChange={setConfirm} title={`Delete risk #${risk?.reference}?`} description="It leaves the register for everyone. Its number won't be used again." word="delete" confirmLabel="Delete risk" pending={del.isPending} onConfirm={() => del.mutate()} />
      </SheetContent>
    </Sheet>
  );
}

function LabeledSelect({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <ChoiceSelect value={value} onValueChange={onChange} options={options} label={label} className="h-9 w-full" />
    </div>
  );
}

function Money({ label, hint, currency, amount, onChange, error }: { label: string; hint: string; currency: string; amount: string; onChange: (c: string, a: string) => void; error?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex gap-1.5">
        <ChoiceSelect value={currency} onValueChange={(c) => onChange(c, amount)} options={CURRENCIES} label="Currency" className="h-9 w-24" />
        <input inputMode="decimal" value={amount ?? ""} onChange={(e) => onChange(currency, e.target.value.replace(/[^0-9.]/g, ""))} placeholder="0.00" aria-invalid={!!error} className="border-input bg-input/20 focus-visible:border-ring focus-visible:ring-ring/30 aria-invalid:border-destructive h-9 w-full rounded-md border px-3 text-sm outline-none focus-visible:ring-2" />
      </div>
      {error ? <span className="text-destructive text-xs">{error}</span> : <span className="text-muted-foreground text-xs">{hint}</span>}
    </div>
  );
}
