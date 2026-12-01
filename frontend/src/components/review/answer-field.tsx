"use client";

import { format, parseISO } from "date-fns";
import { CheckIcon, InfoIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { EntityPicker } from "@/components/entities/entity-picker";
import { DatePicker } from "@/components/date-picker";
import { ChoiceSelect } from "@/components/nx/choice-select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Question } from "@/lib/review";
import { useDocumentOptions } from "./document-options";
import { cn } from "@/lib/utils";

const CURRENCIES = ["AUD", "USD", "GBP", "EUR", "NZD", "SGD", "CAD", "JPY", "CNY", "INR", "PKR", "AED", "ZAR", "CHF"].map((c) => ({ value: c, label: c }));

type Props = {
  question: Question;
  value: unknown;
  disabled: boolean;
  onSave: (v: unknown) => Promise<void>;
  compact?: boolean;
};

/** One answer, saved as it's given: choices at once, text after a pause or on blur. */
export function AnswerField({ question: q, value, disabled, onSave, compact }: Props) {
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const save = async (v: unknown) => {
    setState("saving");
    setError(null);
    try {
      await onSave(v);
      setState("saved");
      setTimeout(() => setState((s) => (s === "saved" ? "idle" : s)), 1600);
    } catch (e) {
      setState("error");
      setError(e instanceof Error ? e.message : "Not saved");
    }
  };
  const later = (v: unknown) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => save(v), 700);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <div className={cn("group flex flex-col gap-2", compact ? "" : "py-3.5")}>
      {!compact && (
        <div className="flex items-start gap-2">
          <p className="flex-1 text-sm/snug font-medium text-pretty">{q.text}</p>
          {q.description && (
            <Tooltip>
              <TooltipTrigger render={<button type="button" aria-label="Guidance" className="text-muted-foreground hover:text-foreground mt-0.5 shrink-0" />}>
                <InfoIcon className="size-3.5" />
              </TooltipTrigger>
              <TooltipContent side="left" className="max-w-sm text-xs/relaxed">{q.description}</TooltipContent>
            </Tooltip>
          )}
          <SaveMark state={state} />
        </div>
      )}
      <Control q={q} value={value} disabled={disabled} save={save} later={later} />
      {error && <p className="text-destructive text-xs">{error}</p>}
    </div>
  );
}

function SaveMark({ state }: { state: string }) {
  return (
    <span aria-live="polite" className="text-muted-foreground flex h-4 w-12 shrink-0 items-center justify-end text-[0.7rem]">
      {state === "saving" && "Saving…"}
      {state === "saved" && (
        <span className="text-success inline-flex items-center gap-0.5">
          <CheckIcon className="size-3" /> Saved
        </span>
      )}
    </span>
  );
}

function Control({ q, value, disabled, save, later }: { q: Question; value: unknown; disabled: boolean; save: (v: unknown) => void; later: (v: unknown) => void }) {
  const [draft, setDraft] = useState<unknown>(value);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setDraft(value);
  }

  switch (q.type) {
    case "BOOL":
      return (
        <div role="radiogroup" aria-label={q.text} className="flex gap-1.5">
          {[
            { v: true, l: "Yes" },
            { v: false, l: "No" },
          ].map((o) => {
            const on = draft === o.v;
            return (
              <button
                key={o.l}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={disabled}
                onClick={() => {
                  const next = on ? null : o.v;
                  setDraft(next);
                  save(next);
                }}
                className={cn(
                  "min-w-14 rounded-full border px-3.5 py-1 text-sm transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] disabled:opacity-60",
                  on ? "border-primary bg-primary/10 text-primary-text font-medium" : "hover:border-foreground/25",
                )}
              >
                {o.l}
              </button>
            );
          })}
        </div>
      );
    case "SINGLE_CHOICE":
    case "MULTI_CHOICES": {
      const multi = q.type === "MULTI_CHOICES";
      const picked: string[] = multi ? ((draft as string[]) ?? []) : draft ? [draft as string] : [];
      return (
        <div className="flex flex-wrap gap-1.5">
          {q.choices.map((c) => {
            const on = picked.includes(c.name);
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={on}
                disabled={disabled}
                title={c.description || undefined}
                onClick={() => {
                  const next = multi ? (on ? picked.filter((p) => p !== c.name) : [...picked, c.name]) : on ? null : c.name;
                  setDraft(next);
                  save(multi && (next as string[]).length === 0 ? null : next);
                }}
                className={cn(
                  "rounded-full border px-3 py-1 text-left text-sm transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] disabled:opacity-60",
                  on ? "border-primary bg-primary/10 text-primary-text" : "hover:border-foreground/25",
                )}
              >
                {c.name}
              </button>
            );
          })}
        </div>
      );
    }
    case "ENTITY":
      return <EntityPicker value={draft} disabled={disabled} onChange={(ids) => { setDraft(ids); save(ids); }} />;
    case "LONG_TEXT":
    case "ADDRESS":
      return (
        <Textarea
          value={(draft as string) ?? ""}
          disabled={disabled}
          rows={q.type === "ADDRESS" ? 2 : 3}
          onChange={(e) => {
            setDraft(e.target.value);
            later(e.target.value);
          }}
          onBlur={() => draft !== value && save(draft)}
          className="min-h-16 text-sm md:text-sm"
          placeholder={q.type === "ADDRESS" ? "Street, city, state, postcode" : "Your notes"}
        />
      );
    case "NUMBER":
      return (
        <Input
          inputMode="decimal"
          value={(draft as string) ?? ""}
          disabled={disabled}
          onChange={(e) => {
            setDraft(e.target.value);
            later(e.target.value.trim() || null);
          }}
          className="h-8 max-w-48 px-2.5 text-sm md:text-sm"
        />
      );
    case "CURRENCY": {
      const v = (draft as { amount?: string; currency?: string }) ?? {};
      const push = (n: { amount?: string; currency?: string }) => {
        setDraft(n);
        if (n.amount && n.currency) later(n);
        else if (!n.amount) later(null);
      };
      return (
        <div className="flex max-w-72 gap-1.5">
          <ChoiceSelect value={v.currency ?? "AUD"} onValueChange={(c) => push({ ...v, currency: c, amount: v.amount })} options={CURRENCIES} size="field" label="Currency" className="w-24" disabled={disabled} />
          <Input inputMode="decimal" value={v.amount ?? ""} disabled={disabled} onChange={(e) => push({ currency: v.currency ?? "AUD", amount: e.target.value })} className="h-8 px-2.5 text-sm md:text-sm" placeholder="0.00" />
        </div>
      );
    }
    case "DATE":
      return (
        <DatePicker
          selected={draft ? parseISO(draft as string) : null}
          onSelect={(d) => {
            const n = d ? format(d, "yyyy-MM-dd") : null;
            setDraft(n);
            save(n);
          }}
          disabled={disabled}
          placeholder="Pick a date"
          className="h-8 w-56 justify-start text-sm"
        />
      );
    case "DOCUMENT":
    case "FILE":
      return <DocumentPicker value={(draft as string[]) ?? []} disabled={disabled} onChange={(ids) => { setDraft(ids); save(ids.length ? ids : null); }} />;
    default:
      return (
        <Input
          value={(draft as string) ?? ""}
          disabled={disabled}
          onChange={(e) => {
            setDraft(e.target.value);
            later(e.target.value);
          }}
          onBlur={() => draft !== value && save(draft)}
          className="h-8 px-2.5 text-sm md:text-sm"
        />
      );
  }
}

function DocumentPicker({ value, disabled, onChange }: { value: string[]; disabled: boolean; onChange: (ids: string[]) => void }) {
  const options = useDocumentOptions();
  const remaining = options.filter((o) => !value.includes(o.value));
  return (
    <div className="flex flex-col gap-1.5">
      {value.map((id) => (
        <span key={id} className="bg-muted inline-flex w-fit items-center gap-2 rounded-md px-2 py-1 text-sm">
          {options.find((o) => o.value === id)?.label ?? "A document"}
          {!disabled && (
            <button type="button" aria-label="Remove" className="text-muted-foreground hover:text-foreground" onClick={() => onChange(value.filter((v) => v !== id))}>
              ×
            </button>
          )}
        </span>
      ))}
      {!disabled && remaining.length > 0 && (
        <ChoiceSelect value="" onValueChange={(v) => v && onChange([...value, v])} options={[{ value: "", label: "Link a document…" }, ...remaining]} label="Link a document" className="h-8 w-72" />
      )}
    </div>
  );
}
