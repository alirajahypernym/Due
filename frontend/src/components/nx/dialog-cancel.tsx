import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { DialogClose } from "@/components/ui/dialog";

/**
 * A dialog footer's way out: a quiet button that closes the dialog, held
 * while `disabled` (an action in flight).
 */
export function DialogCancel({
  disabled,
  children = "Cancel",
}: {
  disabled?: boolean;
  children?: ReactNode;
}) {
  return (
    <DialogClose
      disabled={disabled}
      render={
        <Button type="button" variant="ghost" className="h-7 px-2.5 text-sm" />
      }
    >
      {children}
    </DialogClose>
  );
}
