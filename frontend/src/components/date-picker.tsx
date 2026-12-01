import { useState, type ReactElement } from "react";
import { CalendarIcon } from "lucide-react";
import { format } from "date-fns";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

type Props = {
  /** `null` means no date chosen, which is a valid state for an optional field. */
  selected: Date | null;
  onSelect: (date: Date | null) => void;
  placeholder?: string;
  /** Replaces the default trigger. Receives the trigger props either way. */
  render?: ReactElement;
  /**
   * These land on the trigger rather than on the calendar. A label's `htmlFor`
   * has to reach something that exists while the popover is shut, and an
   * invalid state has to be announced without opening it.
   */
  id?: string;
  className?: string;
  disabled?: boolean;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  /** Names the trigger where no label points at it, such as a property. */
  "aria-label"?: string;
};

/**
 * A single-date picker.
 *
 * Deliberately not generic over the calendar's `mode`: the range and multiple
 * modes hand back an array or an object, which every caller here would have to
 * narrow, and leaving `mode` overridable was what let a caller typed for `Date`
 * receive something else entirely.
 */
export function DatePicker({
  selected,
  onSelect,
  placeholder = "Pick a date",
  render,
  className,
  ...triggerProps
}: Props) {
  const [open, setOpen] = useState(false);

  const handleSelect = (date: Date | undefined) => {
    // react-day-picker clears the selection by handing back `undefined` when
    // the chosen day is clicked again. That is a real answer for an optional
    // field, so it is normalised rather than dropped.
    onSelect(date ?? null);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        {...triggerProps}
        render={
          render ?? (
            <Button
              variant="outline"
              className={cn(
                "justify-start gap-2 font-normal",
                !selected && "text-muted-foreground",
                className,
              )}
            >
              <CalendarIcon className="size-4 shrink-0" aria-hidden="true" />
              {selected ? format(selected, "PPP") : <span>{placeholder}</span>}
            </Button>
          )
        }
      />
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          autoFocus
          selected={selected ?? undefined}
          onSelect={handleSelect}
        />
        {selected ? (
          <div className="border-border border-t p-2">
            <Button
              type="button"
              variant="ghost"
              className="w-full"
              onClick={() => {
                onSelect(null);
                setOpen(false);
              }}
            >
              Clear date
            </Button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
