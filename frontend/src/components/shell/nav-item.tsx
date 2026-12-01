"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactElement } from "react";

import { SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

/** Sidebar link colours (DESIGN.md, Sidebar): blue tint on hover and for the page you're on. */
export const NAV_ITEM_COLOURS = cn(
  "not-data-active:text-sidebar-foreground/62 not-data-active:[&_svg]:text-sidebar-foreground/45",
  "hover:bg-white/[0.06] hover:text-sidebar-foreground hover:[&_svg]:text-sidebar-foreground",
  "data-active:bg-primary data-active:text-white data-active:[&_svg]:text-white data-active:shadow-[inset_0_1px_0_oklch(1_0_0/0.18),0_6px_14px_-6px_oklch(0.55_0.18_263/0.7)]",
  "data-active:hover:bg-primary transition-[background-color,color,box-shadow] duration-150",
);

export function NavItem({
  href,
  label,
  icon,
  exact = false,
  className,
}: {
  href: string;
  label: string;
  icon?: ReactElement;
  exact?: boolean;
  className?: string;
}) {
  const pathname = usePathname() ?? "";
  const active = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        render={<Link href={href} />}
        isActive={active}
        tooltip={{ children: label, sideOffset: 12 }}
        className={cn(NAV_ITEM_COLOURS, className)}
      >
        {icon}
        <span className="truncate">{label}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
