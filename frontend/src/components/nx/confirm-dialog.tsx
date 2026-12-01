"use client";

import { type ReactNode, useState } from "react";

import { SubmitButton } from "@/components/form";
import { DialogCancel } from "@/components/nx/dialog-cancel";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * A destructive confirm (DESIGN.md, Quiet controls): the person types a word
 * to go on, and the button stays disabled until it matches, in any case.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  word,
  confirmLabel,
  pending,
  destructive = true,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description: ReactNode;
  word?: string;
  confirmLabel: string;
  pending?: boolean;
  destructive?: boolean;
  onConfirm: () => void;
}) {
  const [typed, setTyped] = useState("");
  const ok = !word || typed.trim().toLowerCase() === word.toLowerCase();
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setTyped("");
        onOpenChange(o);
      }}
    >
      <DialogContent className="gap-5 sm:max-w-md">
        <DialogHeader className="gap-1.5">
          <DialogTitle className="text-lg">{title}</DialogTitle>
          <DialogDescription className="text-sm/relaxed">{description}</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (ok) onConfirm();
          }}
          className="flex flex-col gap-5"
        >
          {word && (
            <label className="flex flex-col gap-1.5 text-sm">
              <span>
                Type <span className="font-medium">“{word}”</span> to continue
              </span>
              <Input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} className="h-9 px-3 text-sm md:text-sm" />
            </label>
          )}
          <DialogFooter className="items-center">
            <DialogCancel disabled={pending}>Keep it</DialogCancel>
            <SubmitButton
              pending={pending}
              disabled={!ok}
              className={cn("h-8", destructive && "bg-destructive text-white shadow-none hover:bg-[color-mix(in_oklch,var(--destructive),black_10%)]")}
            >
              {confirmLabel}
            </SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
