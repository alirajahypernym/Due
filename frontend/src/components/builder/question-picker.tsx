"use client";

import { useQuery } from "@tanstack/react-query";
import { SearchIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import type { Question } from "@/lib/review";
import { cn } from "@/lib/utils";

const SCOPES = [
  { value: "DOCUMENT_REVIEW", label: "Document review" },
  { value: "PROJECT_DETAILS", label: "Project details" },
  { value: "DEFINED_TERM", label: "Defined terms" },
];
const TYPE_LABEL: Record<string, string> = { BOOL: "Yes/No", SHORT_TEXT: "Short text", LONG_TEXT: "Long text", NUMBER: "Number", CURRENCY: "Currency", DATE: "Date", ADDRESS: "Address", SINGLE_CHOICE: "Single choice", MULTI_CHOICES: "Multiple choice", ENTITY: "Entity", DOCUMENT: "Document", FILE: "File", COLLECTION: "Collection" };

/** Search the question bank and pick one question. */
export function QuestionPicker({ open, title, types, onPick }: { open: boolean; title: string; types?: string[]; onPick: (q: Question | null) => void }) {
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [scope, setScope] = useState("DOCUMENT_REVIEW");
  const [cursor, setCursor] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 200);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    if (open) {
      setQ("");
      setCursor(0);
    }
  }, [open]);
  const type = types?.length === 1 ? types[0] : "";
  const { data, isFetching } = useQuery({
    queryKey: ["library", "questions", "pick", scope, debounced, type],
    queryFn: () => api.get<{ results: Question[] }>(`/library/questions?scope=${scope}&page_size=40${type ? `&type=${type}` : ""}${debounced ? `&q=${encodeURIComponent(debounced)}` : ""}`),
    enabled: open,
    placeholderData: (p) => p,
  });
  const rows = (data?.results ?? []).filter((r) => !types || types.includes(r.type));
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onPick(null)}>
      <DialogContent className="gap-0 p-0 sm:max-w-xl">
        <DialogHeader className="px-5 pt-5 pb-3">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>From your organization&apos;s questions and Due&apos;s library.</DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2 border-y px-4">
          <SearchIcon className="text-muted-foreground size-4" />
          <input
            ref={input}
            autoFocus
            value={q}
            onChange={(e) => { setQ(e.target.value); setCursor(0); }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setCursor((c) => Math.min(rows.length - 1, c + 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setCursor((c) => Math.max(0, c - 1)); }
              if (e.key === "Enter" && rows[cursor]) onPick(rows[cursor]);
            }}
            placeholder="Search questions"
            aria-label="Search questions"
            className="placeholder:text-muted-foreground h-11 flex-1 bg-transparent text-sm outline-none"
          />
          {isFetching && <span className="text-muted-foreground text-xs">Searching…</span>}
        </div>
        {!type && (
          <div className="flex gap-1 px-4 pt-3">
            {SCOPES.map((s) => (
              <button key={s.value} type="button" onClick={() => { setScope(s.value); setCursor(0); }} className={cn("rounded-full px-2.5 py-1 text-xs transition-colors", scope === s.value ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted")}>
                {s.label}
              </button>
            ))}
          </div>
        )}
        <ul role="listbox" aria-label="Questions" className="max-h-[50svh] overflow-y-auto p-2">
          {rows.map((r, i) => (
            <li key={r.id} role="option" aria-selected={i === cursor}>
              <button type="button" onMouseEnter={() => setCursor(i)} onClick={() => onPick(r)} className={cn("flex w-full items-start gap-3 rounded-md px-3 py-2 text-left transition-colors", i === cursor && "bg-muted")}>
                <span className="min-w-0 flex-1 text-sm/snug text-pretty">{r.text}</span>
                <span className="text-muted-foreground shrink-0 pt-0.5 text-[0.7rem]">{TYPE_LABEL[r.type] ?? r.type}</span>
              </button>
            </li>
          ))}
          {!rows.length && !isFetching && <li className="text-muted-foreground px-3 py-8 text-center text-sm">No questions match.</li>}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
