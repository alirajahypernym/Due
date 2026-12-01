"use client";

import type { FocusEventHandler, ReactNode } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

/** One choice: what is stored, and what is shown. */
export type Choice = { value: string; label: string };

/**
 * Stands for the empty choice inside the select: an empty value reads as
 * nothing picked there, so "" ("None", "Not set") travels under this name.
 */
const EMPTY = "\u0000empty";

/**
 * A pick from a list, in place of a native select (DESIGN.md principle 11):
 * a compact trigger showing the choice's label, and a menu of the choices,
 * with typing jumping to a match. `value` and the choices' values are
 * strings, "" included. `size` is "field" (`h-8`) beside text fields in a
 * form, "compact" (`h-7`) in a row or a toolbar.
 */
export function ChoiceSelect({
  value,
  onValueChange,
  options,
  id,
  label,
  invalid,
  describedBy,
  disabled,
  onBlur,
  size = "field",
  className,
  renderOption,
}: {
  value: string;
  onValueChange: (value: string) => void;
  options: Choice[];
  id?: string;
  /** Names the select when no visible label points at `id`. */
  label?: string;
  invalid?: boolean;
  describedBy?: string;
  disabled?: boolean;
  onBlur?: FocusEventHandler<HTMLButtonElement>;
  size?: "field" | "compact";
  className?: string;
  /**
   * Draws a choice, in the trigger and in the menu, such as a status as its
   * coloured badge; the label alone by default.
   */
  renderOption?: (choice: Choice) => ReactNode;
}) {
  const inner = (v: string) => (v === "" ? EMPTY : v);
  const picked = options.find((option) => option.value === value);

  return (
    <Select
      value={inner(value)}
      onValueChange={(next) => {
        if (typeof next !== "string") return;
        onValueChange(next === EMPTY ? "" : next);
      }}
      disabled={disabled}
    >
      <SelectTrigger
        id={id}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onBlur={onBlur}
        className={cn(
          "w-full text-sm",
          size === "field" && "data-[size=default]:h-8",
          className,
        )}
      >
        <SelectValue>
          {() =>
            picked ? (renderOption ? renderOption(picked) : picked.label) : ""
          }
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem
            key={option.value}
            value={inner(option.value)}
            className="text-sm"
            label={option.label}
          >
            {renderOption ? renderOption(option) : option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
