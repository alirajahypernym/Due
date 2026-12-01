import { useEffect, useRef } from "react";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import {
  MAX_MATCHES,
  MIN_QUERY,
} from "@/components/dataroom/pdf/pdf-text-search";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface SearchBarProps {
  query: string;
  onQueryChange: (value: string) => void;
  matchCount: number;
  activeMatch: number;
  indexing: boolean;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
}

/** The find-in-document bar: the query, the match count and position, previous, next and close. */
export function SearchBar({
  query,
  onQueryChange,
  matchCount,
  activeMatch,
  indexing,
  onPrev,
  onNext,
  onClose,
}: SearchBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const tooShort = query.trim().length > 0 && query.trim().length < MIN_QUERY;

  return (
    <div className="bg-background absolute top-4 right-6 z-10 flex items-center gap-1 rounded-md border p-1 shadow-md">
      <SearchIcon className="text-muted-foreground ml-1 size-3.5 shrink-0" />
      <Input
        ref={inputRef}
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          if (e.shiftKey) onPrev();
          else onNext();
        }}
        placeholder="Find in document"
        aria-label="Find in document"
        className="w-48 border-0 bg-transparent focus-visible:ring-0"
      />
      <span className="text-muted-foreground min-w-16 shrink-0 text-center text-xs tabular-nums">
        {indexing
          ? "Indexing…"
          : tooShort
            ? `${MIN_QUERY}+ chars`
            : matchCount === 0
              ? query.trim()
                ? "No results"
                : ""
              : `${activeMatch + 1} / ${matchCount}${matchCount >= MAX_MATCHES ? "+" : ""}`}
      </span>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onPrev}
        disabled={matchCount === 0}
        aria-label="Previous match"
      >
        <ChevronUpIcon />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onNext}
        disabled={matchCount === 0}
        aria-label="Next match"
      >
        <ChevronDownIcon />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onClose}
        aria-label="Close search"
      >
        <XIcon />
      </Button>
    </div>
  );
}
