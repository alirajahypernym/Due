"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";

import { DatePicker } from "@/components/date-picker";
import { FormAlert, SubmitButton, TextField } from "@/components/form";
import { ChoiceSelect } from "@/components/nx/choice-select";
import { DialogCancel } from "@/components/nx/dialog-cancel";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import type { Project, ProjectKind } from "@/lib/types";
import { TRANSACTION_TYPES } from "@/lib/types";
import { formErrors } from "@/lib/use-form-error";
import { cn } from "@/lib/utils";

import { GUIDED, GuidedSetup } from "./guided-setup";
import { PROJECT_KINDS } from "./kinds";

const DEFAULT_TX: Partial<Record<ProjectKind, string>> = {
  MA: "SHARE_SALE",
  SEND_QUESTIONNAIRE: "TENDER",
  ANSWER_QUESTIONS: "QUESTIONNAIRE",
  SELF_ASSESSMENT: "SELF_ASSESSMENT",
};

/**
 * New project. Unlike the legacy app (which created "template-project-<date>"
 * the moment a card was clicked), nothing is created until the person names
 * the project and confirms.
 */
export function CreateProjectDialog({
  open,
  onOpenChange,
  initialKind = "MA",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialKind?: ProjectKind;
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const [kind, setKind] = useState<ProjectKind>(initialKind);
  const [name, setName] = useState("");
  const [tx, setTx] = useState(DEFAULT_TX[initialKind] ?? "OTHER");
  const [target, setTarget] = useState<Date | null>(null);
  const [seenKind, setSeenKind] = useState(initialKind);
  const [setup, setSetup] = useState(false);
  const guided = GUIDED.includes(kind);
  if (seenKind !== initialKind) {
    setSeenKind(initialKind);
    setKind(initialKind);
    setTx(DEFAULT_TX[initialKind] ?? "OTHER");
  }

  const create = useMutation({
    mutationFn: () =>
      api.post<Project>("/projects", {
        name,
        kind,
        transaction_type: tx,
        target_date: target ? format(target, "yyyy-MM-dd") : null,
      }),
    meta: { silent: true },
    onSuccess: (p) => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      onOpenChange(false);
      setName("");
      setTarget(null);
      router.push(`/projects/${p.slug}`);
    },
  });
  const { fields, message } = formErrors(create.error);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-5 sm:max-w-2xl">
        <DialogHeader className="gap-1">
          <DialogTitle className="text-xl">New project</DialogTitle>
          <DialogDescription className="text-sm">
            Pick what the project is for. You can change the details later.
          </DialogDescription>
        </DialogHeader>

        {setup && guided ? (
          <GuidedSetup
            kind={kind as "SEND_QUESTIONNAIRE" | "ANSWER_QUESTIONS" | "SELF_ASSESSMENT"}
            name={name}
            due={target ? format(target, "yyyy-MM-dd") : null}
            onBack={() => setSetup(false)}
            onDone={() => { onOpenChange(false); setSetup(false); setName(""); setTarget(null); }}
          />
        ) : (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (guided) setSetup(true);
            else create.mutate();
          }}
          className="flex flex-col gap-5"
        >
          <fieldset>
            <legend className="sr-only">Project type</legend>
            <div role="radiogroup" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {PROJECT_KINDS.map((k) => {
                const on = k.kind === kind;
                return (
                  <button
                    key={k.kind}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => {
                      setKind(k.kind);
                      setTx(DEFAULT_TX[k.kind] ?? "OTHER");
                    }}
                    className={cn(
                      "relative flex flex-col gap-1.5 rounded-lg border p-3 text-left transition-[border-color,background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.98]",
                      on ? "border-primary/50 bg-primary/[0.05]" : "hover:border-foreground/20 hover:bg-muted/50",
                    )}
                  >
                    {on && (
                      <motion.span
                        layoutId="kind-ring"
                        className="ring-primary pointer-events-none absolute inset-0 rounded-lg ring-1"
                        transition={{ type: "spring", duration: 0.35, bounce: 0.15 }}
                      />
                    )}
                    <k.icon className={cn("size-4", on ? "text-primary-text" : "text-muted-foreground")} />
                    <span className="text-sm font-medium">{k.title}</span>
                    <span className="text-muted-foreground line-clamp-2 text-xs/snug">{k.body}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <FormAlert message={message} />

          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_14rem]">
            <TextField
              label="Project name"
              placeholder="e.g. Project Atlas, share sale"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              error={fields.name}
              maxLength={255}
            />
            <Labelled label="Transaction type">
              <ChoiceSelect value={tx} onValueChange={setTx} options={TRANSACTION_TYPES} label="Transaction type" className="h-9 w-full" />
            </Labelled>
          </div>
          <Labelled label="Target date" hint="Optional. Drives the deadline ring on the project.">
            <DatePicker selected={target} onSelect={setTarget} placeholder="No target date" className="h-9 w-full justify-start text-sm sm:w-64" />
          </Labelled>

          <DialogFooter className="items-center">
            <DialogCancel disabled={create.isPending} />
            <SubmitButton pending={create.isPending} disabled={!name.trim()} className="h-8">
              {guided ? "Next: set it up" : "Create project"}
            </SubmitButton>
          </DialogFooter>
        </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Labelled({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="text-muted-foreground text-xs">{hint}</span>}
    </div>
  );
}
