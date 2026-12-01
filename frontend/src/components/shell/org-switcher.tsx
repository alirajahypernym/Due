"use client";

import { CheckIcon, ChevronsUpDownIcon, PlusIcon, SettingsIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { avatarTint } from "@/components/nx/person-avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { initial } from "@/lib/initials";
import { useMe, useSwitchOrg } from "@/lib/queries";
import { ROLE_LABEL } from "@/lib/types";
import { cn } from "@/lib/utils";

export function OrgMark({ name, logo, className }: { name: string; logo?: string | null; className?: string }) {
  if (logo) {
    // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link from the bucket
    return <img src={logo} alt="" aria-hidden className={cn("size-6 shrink-0 rounded-md bg-white object-contain", className)} />;
  }
  return (
    <span
      className={cn("nx-avatar grid size-6 shrink-0 place-items-center rounded-md text-[0.7rem] font-semibold", className)}
      style={avatarTint(name)}
      aria-hidden
    >
      {initial(name)}
    </span>
  );
}

export function OrgSwitcher() {
  const { data: me } = useMe();
  const switchOrg = useSwitchOrg();
  const router = useRouter();
  if (!me) return null;
  const active = me.organizations.find((o) => o.id === me.active_organization_id) ?? me.organizations[0];
  if (!active) return null;

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                size="lg"
                className="h-10 gap-2.5 px-2 data-popup-open:bg-sidebar-accent"
                tooltip={{ children: active.name, sideOffset: 12 }}
              />
            }
          >
            <OrgMark name={active.name} logo={active.logo_url} className="size-7 text-xs" />
            <span className="flex min-w-0 flex-1 flex-col text-left leading-tight">
              <span className="truncate text-[0.8125rem] font-medium">{active.name}</span>
              <span className="text-sidebar-foreground/55 truncate text-[0.7rem]">{ROLE_LABEL[active.role]}</span>
            </span>
            <ChevronsUpDownIcon className="text-sidebar-foreground/45 ml-auto size-3.5!" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" sideOffset={6} className="w-64">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-muted-foreground text-xs">Organizations</DropdownMenuLabel>
              {me.organizations.map((org) => (
                <DropdownMenuItem
                  key={org.id}
                  className="gap-2.5 py-1.5"
                  onClick={() => {
                    if (org.id === active.id) return;
                    switchOrg.mutate(org.id, { onSuccess: () => router.push("/") });
                  }}
                >
                  <OrgMark name={org.name} logo={org.logo_url} />
                  <span className="min-w-0 flex-1 truncate">{org.name}</span>
                  {org.id === active.id && <CheckIcon className="text-primary-text size-3.5" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem render={<Link href="/settings/organization" />} className="gap-2.5">
              <SettingsIcon className="size-3.5" /> Organization settings
            </DropdownMenuItem>
            <DropdownMenuItem render={<Link href="/onboard?new=1" />} className="gap-2.5">
              <PlusIcon className="size-3.5" /> New organization
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
