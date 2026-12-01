"use client";

import { FileStackIcon, ListChecksIcon, ShieldAlertIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { RouteTabs } from "@/components/nx/route-tabs";

export default function LibraryLayout({ children }: { children: ReactNode }) {
  // The template builder takes the whole page.
  if (/^\/library\/templates\/[^/]+$/.test(usePathname())) return <>{children}</>;
  return (
    <div className="flex flex-col gap-8">
      <header className="nx-rise flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-heading text-[2.4rem]/[0.95] tracking-[-0.01em]">Library</h1>
          <p className="text-muted-foreground text-sm">The questions, templates and risk rules every review draws on. Due&apos;s built-in library sits beside your own.</p>
        </div>
        <RouteTabs
          label="Library"
          tabs={[
            { label: "Question bank", href: "/library", icon: <ListChecksIcon /> },
            { label: "Templates", href: "/library/templates", icon: <FileStackIcon /> },
            { label: "Key issue rules", href: "/library/key-issues", icon: <ShieldAlertIcon /> },
          ]}
        />
      </header>
      {children}
    </div>
  );
}
