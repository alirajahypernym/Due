"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export type RouteTab = {
  label: string;
  href: string;
  /** Other paths this tab also stands for, with anything below them. */
  also?: string[];
  /** An icon before the label, such as a lucide icon element. */
  icon?: ReactNode;
};

/** Whether a path is `base` or below it. */
function isAt(pathname: string, base: string) {
  return pathname === base || pathname.startsWith(`${base}/`);
}

/**
 * Tabs that are routes: the URL is the selected tab, so a refresh or a
 * shared link lands on the same view. The first tab is the index route, so it
 * is selected only on an exact match; the others also match anything below,
 * and any path they name in `also`. The row scrolls sideways when the tabs
 * don't fit.
 */
export function RouteTabs({
  tabs,
  label,
}: {
  tabs: RouteTab[];
  label: string;
}) {
  const pathname = usePathname() ?? "";
  const [index, ...rest] = tabs;
  const activeHref =
    rest.find(
      (tab) =>
        isAt(pathname, tab.href) ||
        (tab.also ?? []).some((path) => isAt(pathname, path)),
    )?.href ?? index.href;

  return (
    <nav
      aria-label={label}
      className="flex gap-5 overflow-x-auto overflow-y-hidden border-b"
    >
      {tabs.map((tab) => {
        const active = tab.href === activeHref;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "focus-visible:outline-primary -mb-px inline-flex items-center gap-1.5 rounded-t-sm border-b-2 pb-2.5 text-sm whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 [&_svg]:size-4 [&_svg]:shrink-0",
              active
                ? "border-foreground font-medium"
                : "text-muted-foreground hover:text-foreground focus-visible:text-foreground border-transparent",
            )}
          >
            {tab.icon}
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
