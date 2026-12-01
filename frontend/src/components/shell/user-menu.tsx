"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BellIcon, ChevronsUpDownIcon, LogOutIcon, MonitorIcon, MoonIcon, SunIcon, UserIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";

import { PersonAvatar } from "@/components/nx/person-avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { api } from "@/lib/api";
import { useMe } from "@/lib/queries";

export function UserMenu() {
  const { data: me } = useMe();
  const { theme, setTheme } = useTheme();
  const router = useRouter();
  const qc = useQueryClient();
  const signOut = useMutation({
    mutationFn: () => api.post("/auth/sign-out"),
    onSuccess: () => {
      qc.clear();
      router.replace("/login");
    },
  });
  if (!me) return null;

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<SidebarMenuButton size="lg" className="h-10 gap-2.5 px-2 data-popup-open:bg-sidebar-accent" />}
          >
            <PersonAvatar name={me.name} size="sm" titled={false} personId={me.id} />
            <span className="flex min-w-0 flex-1 flex-col text-left leading-tight">
              <span className="truncate text-[0.8125rem] font-medium">{me.name}</span>
              <span className="text-sidebar-foreground/55 truncate text-[0.7rem]">{me.email}</span>
            </span>
            <ChevronsUpDownIcon className="text-sidebar-foreground/45 ml-auto size-3.5!" />
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" sideOffset={6} className="w-60">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="flex flex-col gap-0.5 py-2">
                <span className="text-foreground text-sm font-medium">{me.name}</span>
                <span className="text-muted-foreground truncate text-xs font-normal">{me.email}</span>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem render={<Link href="/account" />} className="gap-2.5">
              <UserIcon className="size-3.5" /> Account
            </DropdownMenuItem>
            <DropdownMenuItem render={<Link href="/account#notifications" />} className="gap-2.5">
              <BellIcon className="size-3.5" /> Notifications
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-muted-foreground text-xs">Theme</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={theme ?? "light"} onValueChange={(v) => setTheme(String(v))}>
                <DropdownMenuRadioItem value="light" className="gap-2.5">
                  <SunIcon className="size-3.5" /> Light
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="dark" className="gap-2.5">
                  <MoonIcon className="size-3.5" /> Dark
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="system" className="gap-2.5">
                  <MonitorIcon className="size-3.5" /> System
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="gap-2.5" onClick={() => signOut.mutate()}>
              <LogOutIcon className="size-3.5" /> Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
