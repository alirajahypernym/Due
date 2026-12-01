"use client";

import { useRef, useState } from "react";
import { SearchIcon, XIcon } from "lucide-react";
import { useDebounceCallback } from "usehooks-ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * How long typing pauses before a search box applies what was typed. One
 * value for every search box, so no page searches sooner than another.
 */
export const SEARCH_DELAY_MS = 700;

/**
 * The search box of a list: a magnifier, the text, and, once something is
 * typed, a button that clears it and puts the cursor back in the box.
 *
 * What is typed shows at once, and `onValueChange` hears it once typing has
 * paused for SEARCH_DELAY_MS, so a page searches only when the person stops
 * rather than on every key. Clearing and Enter apply at once. `value` is the
 * search the page has applied; when the page changes it (Back, a reset), the
 * box shows it.
 *
 * `label` is both the placeholder and the accessible name. `className` sizes
 * the box (the input fills it); the browser's own clear button is hidden so
 * there is only one. It is drawn quiet, as DESIGN.md's controls are: no fill,
 * a hairline border, and the filter chips' height.
 */
export function SearchField({
  value,
  onValueChange,
  label,
  maxLength,
  className,
}: {
  value: string;
  onValueChange: (value: string) => void;
  label: string;
  maxLength?: number;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(value);
  // The page's value as last seen: when it changes from outside, the box
  // takes it, compared during render rather than in an effect.
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setDraft(value);
  }

  const apply = useDebounceCallback(onValueChange, SEARCH_DELAY_MS);
  const applyNow = (next: string) => {
    apply.cancel();
    if (next !== value) onValueChange(next);
  };

  return (
    <div className={cn("relative", className)}>
      <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
      <Input
        ref={input}
        type="search"
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
          apply(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") applyNow(draft);
        }}
        maxLength={maxLength}
        placeholder={label}
        aria-label={label}
        // Quiet, like the filter chips beside it: no fill, a hairline that
        // firms up on hover, a soft ring on focus, the chips' h-7.
        className="border-foreground/15 hover:border-foreground/30 focus-visible:border-ring/60 focus-visible:ring-ring/25 h-7 w-full bg-transparent pr-8 pl-8 text-sm shadow-none md:text-sm dark:bg-transparent [&::-webkit-search-cancel-button]:appearance-none"
      />
      {draft !== "" && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Clear search"
          // Centred by margin, not translate: the button's own pressed
          // nudge is a translate and would replace a centring one.
          className="text-muted-foreground hover:text-foreground absolute top-1/2 right-1 -mt-3"
          onClick={() => {
            setDraft("");
            applyNow("");
            input.current?.focus();
          }}
        >
          <XIcon />
        </Button>
      )}
    </div>
  );
}
