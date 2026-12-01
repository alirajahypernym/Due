"use client";

import { AnimatePresence, motion } from "motion/react";
import { type ComponentProps, type ReactNode, useId, useState } from "react";
import { EyeIcon, EyeOffIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

const ease = [0.23, 1, 0.32, 1] as const;

/** An inline message under a field or a form, sliding open so nothing jumps. */
export function Reveal({ show, children, className }: { show: boolean; children: ReactNode; className?: string }) {
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.2, ease }}
          className={cn("overflow-hidden", className)}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function TextField({
  label,
  error,
  hint,
  className,
  inputClassName,
  trailing,
  ...props
}: ComponentProps<"input"> & {
  label: ReactNode;
  error?: string;
  hint?: ReactNode;
  inputClassName?: string;
  trailing?: ReactNode;
}) {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        {trailing}
      </div>
      <Input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn("h-9 px-3 text-sm md:text-sm", inputClassName)}
        {...props}
      />
      <Reveal show={!!error}>
        <p id={`${id}-error`} className="text-destructive pt-0.5 text-xs">
          {error}
        </p>
      </Reveal>
      {hint && !error && (
        <p id={`${id}-hint`} className="text-muted-foreground text-xs">
          {hint}
        </p>
      )}
    </div>
  );
}

export function PasswordField(props: Omit<ComponentProps<typeof TextField>, "type">) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <TextField {...props} type={shown ? "text" : "password"} inputClassName="pr-9" />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? "Hide password" : "Show password"}
        className="text-muted-foreground hover:text-foreground absolute top-[1.85rem] right-1.5 grid size-6 place-items-center rounded-sm transition-colors"
      >
        {shown ? <EyeOffIcon className="size-3.5" /> : <EyeIcon className="size-3.5" />}
      </button>
    </div>
  );
}

export function SubmitButton({
  pending,
  children,
  className,
  ...props
}: ComponentProps<typeof Button> & { pending?: boolean }) {
  return (
    <Button type="submit" disabled={pending || props.disabled} className={cn("relative h-9 px-4 text-sm", className)} {...props}>
      <span className={cn("transition-opacity duration-150", pending && "opacity-0")}>{children}</span>
      {pending && (
        <span className="absolute inset-0 grid place-items-center">
          <Spinner className="size-4" />
        </span>
      )}
    </Button>
  );
}

/** A form-level problem, such as a refused sign-in. */
export function FormAlert({ message, action }: { message?: string | null; action?: ReactNode }) {
  return (
    <Reveal show={!!message}>
      <div
        role="alert"
        className="border-destructive/25 bg-destructive/[0.06] text-destructive flex flex-col gap-1.5 rounded-md border px-3 py-2.5 text-sm"
      >
        <p>{message}</p>
        {action}
      </div>
    </Reveal>
  );
}
