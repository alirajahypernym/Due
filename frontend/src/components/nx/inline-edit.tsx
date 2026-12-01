"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

/**
 * A value shown where it can be edited in place: clicking it, or Enter
 * while it has focus, calls `onEdit`. `label` names it for assistive tech;
 * `cursor` is "text" for text and "pointer" for a picker.
 */
export function EditTrigger({
  label,
  onEdit,
  cursor = "text",
  children,
}: {
  label: string;
  onEdit: () => void;
  cursor?: "text" | "pointer";
  children: ReactNode;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={label}
      onClick={onEdit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          onEdit();
        }
      }}
      className={`hover:bg-muted/60 focus-visible:ring-ring -mx-2 ${cursor === "pointer" ? "cursor-pointer" : "cursor-text"} rounded-md px-2 py-1 transition-colors outline-none focus-visible:ring-2`}
    >
      {children}
    </div>
  );
}

/**
 * Save and Cancel under a value being edited in place, with an optional
 * keyboard `hint` beside them. Both are held while `busy`; `saveDisabled`
 * holds Save for more, such as a picker that could not load.
 */
export function InlineEditActions({
  busy,
  saveDisabled = busy,
  onSave,
  onCancel,
  hint,
}: {
  busy: boolean;
  saveDisabled?: boolean;
  onSave: () => void;
  onCancel: () => void;
  hint?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <Button
        className="h-7 px-2.5 text-sm"
        disabled={saveDisabled}
        onClick={onSave}
      >
        Save
      </Button>
      <Button
        variant="ghost"
        className="h-7 px-2.5 text-sm"
        disabled={busy}
        onClick={onCancel}
      >
        Cancel
      </Button>
      {hint !== undefined && (
        <span className="text-muted-foreground ml-1 text-xs">{hint}</span>
      )}
    </div>
  );
}
