"use client";

import { type ReactNode, useId } from "react";

import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

/**
 * A setting with an on/off switch. The whole row is clickable, but it is not
 * a <label>: Base UI's Switch is a button plus a hidden input, and a wrapping
 * label would deliver the click twice and leave the switch where it was.
 */
export function SwitchRow({
  title,
  hint,
  checked,
  onCheckedChange,
  disabled,
  className,
}: {
  title: ReactNode;
  hint?: ReactNode;
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <div
      className={cn("flex items-center justify-between gap-4 py-2", !disabled && "cursor-pointer", className)}
      onClick={(e) => {
        if (disabled || (e.target as HTMLElement).closest("[data-slot=switch]")) return;
        onCheckedChange(!checked);
      }}
    >
      <span className="flex flex-col">
        <span id={`${id}-t`} className="text-sm">
          {title}
        </span>
        {hint && (
          <span id={`${id}-h`} className="text-muted-foreground text-xs">
            {hint}
          </span>
        )}
      </span>
      <Switch
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
        aria-labelledby={`${id}-t`}
        aria-describedby={hint ? `${id}-h` : undefined}
      />
    </div>
  );
}
