"use client";

import { useEffect, useRef } from "react";

import type { ReportSection } from "@/lib/reports";

/** The rendered section. Its HTML is built and sanitized by the API (every
 * answer escaped), so it is safe to set; clicks on answers open them beside. */
export function Paper({ section, active, onRef }: { section: ReportSection; active: string | null; onRef: (key: string | null) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.querySelectorAll("[data-active]").forEach((n) => n.removeAttribute("data-active"));
    if (active) {
      const cut = active.indexOf(":");
      const row = active.slice(0, cut);
      const q = active.slice(cut + 1);
      el.querySelectorAll<HTMLElement>(`.due-ref[data-q="${CSS.escape(q)}"][data-row="${CSS.escape(row)}"]`).forEach((n) => n.setAttribute("data-active", ""));
    }
  }, [active, section]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Answers become keyboard reachable: tab to one, Enter opens it.
    el.querySelectorAll<HTMLElement>(".due-ref[data-q]:not(.due-empty)").forEach((n) => {
      n.tabIndex = 0;
      n.setAttribute("role", "button");
    });
  }, [section]);
  const open = (target: EventTarget | null) => {
    const t = (target as HTMLElement | null)?.closest<HTMLElement>(".due-ref[data-q]:not(.due-empty)");
    if (t) onRef(`${t.dataset.row ?? ""}:${t.dataset.q}`);
  };
  return (
    <div
      ref={ref}
      className="due-report"
      onClick={(e) => open(e.target)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          if ((e.target as HTMLElement).classList.contains("due-ref")) {
            e.preventDefault();
            open(e.target);
          }
        }
      }}
      dangerouslySetInnerHTML={{ __html: section.pages.join("") }}
    />
  );
}
