"use client";

import { BarChart3Icon, ListIcon, TableIcon } from "lucide-react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export default function RequestsLayout({ children }: { children: ReactNode }) {
  const { slug } = useParams<{ slug: string }>();
  const path = usePathname() ?? "";
  const base = `/projects/${slug}/requests`;
  const views = [
    { href: base, label: "Requests", icon: ListIcon, on: path === base },
    { href: `${base}/dashboard`, label: "Supplier dashboard", icon: BarChart3Icon, on: path.startsWith(`${base}/dashboard`) },
    { href: `${base}/analysis`, label: "Analysis", icon: TableIcon, on: path.startsWith(`${base}/analysis`) },
  ];
  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Request views" className="bg-muted flex w-fit gap-0.5 rounded-lg p-0.5">
        {views.map((v) => (
          <Link key={v.href} href={v.href} aria-current={v.on ? "page" : undefined} className={cn("inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm transition-colors", v.on ? "bg-background font-medium shadow-xs" : "text-muted-foreground hover:text-foreground")}>
            <v.icon className="size-3.5" /> {v.label}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
