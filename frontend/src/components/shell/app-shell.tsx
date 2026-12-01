"use client";

import { BookMarkedIcon, FolderKanbanIcon, HomeIcon, LibraryBigIcon, ListChecksIcon, SearchIcon, UsersIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";

import { UploadProvider } from "@/components/dataroom/upload-queue";
import { DueLogo } from "@/components/nx/due-logo";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";
import { useMe, useRecentProjects } from "@/lib/queries";
import { useRouteTitle } from "@/lib/use-title";

import { CommandPalette, useCommandPalette } from "./command-palette";
import { NAV_ITEM_COLOURS, NavItem } from "./nav-item";
import { NotificationBell } from "./notification-bell";
import { OrgSwitcher } from "./org-switcher";
import { PlanPrompt, TrialBanner } from "./plan-prompt";
import { TrialMeter } from "./trial-meter";
import { UserMenu } from "./user-menu";

function RecentProjects() {
  const { data } = useRecentProjects();
  const pathname = usePathname() ?? "";
  if (!data?.length) return null;
  return (
    <SidebarGroup className="group-data-[collapsible=icon]:hidden">
      <SidebarGroupLabel className="text-sidebar-foreground/40 text-[0.68rem] tracking-[0.06em] uppercase">Recent projects</SidebarGroupLabel>
      <SidebarMenu>
        {data.slice(0, 5).map((p) => {
          const href = `/projects/${p.slug}`;
          return (
            <SidebarMenuItem key={p.id}>
              <SidebarMenuButton
                render={<Link href={href} />}
                isActive={pathname.startsWith(href)}
                className={NAV_ITEM_COLOURS}
              >
                <span
                  className="bg-sidebar-foreground/30 size-1.5 shrink-0 rounded-full"
                  aria-hidden
                />
                <span className="truncate">{p.name}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          );
        })}
      </SidebarMenu>
    </SidebarGroup>
  );
}

function ShellLoading() {
  return (
    <div className="bg-sidebar flex min-h-svh">
      <div className="hidden w-64 flex-col gap-3 p-4 md:flex">
        <Skeleton className="h-10 w-full bg-white/8" />
        <Skeleton className="h-6 w-3/4 bg-white/6" />
        <Skeleton className="h-6 w-2/3 bg-white/6" />
      </div>
      <div className="bg-background m-2 flex-1 rounded-xl" />
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { data: me, error, isLoading } = useMe();
  const router = useRouter();
  const pathname = usePathname() ?? "/";

  useEffect(() => {
    const onSignedOut = () => router.replace(`/login?returnUrl=${encodeURIComponent(window.location.pathname)}`);
    window.addEventListener("due:signed-out", onSignedOut);
    return () => window.removeEventListener("due:signed-out", onSignedOut);
  }, [router]);

  useEffect(() => {
    if (error instanceof ApiError && error.status === 401) {
      router.replace(`/login?returnUrl=${encodeURIComponent(pathname)}`);
    } else if (me && me.organizations.length === 0) {
      router.replace("/onboard");
    }
  }, [error, me, router, pathname]);

  const palette = useCommandPalette();
  useRouteTitle();

  if (isLoading || !me || me.organizations.length === 0) return <ShellLoading />;

  return (
    <UploadProvider>
    <SidebarProvider>
      <Sidebar variant="inset" collapsible="icon">
        <SidebarHeader className="gap-3 pt-3">
          <Link href="/" className="flex items-center gap-2 px-2 group-data-[collapsible=icon]:justify-center" aria-label="Due home">
            <DueLogo className="size-5 [&_path]:fill-white" />
            <span className="font-sans text-[1.05rem] font-semibold tracking-[-0.02em] group-data-[collapsible=icon]:hidden">
              Due
            </span>
          </Link>
          <OrgSwitcher />
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarMenu>
              <NavItem href="/" exact label="Home" icon={<HomeIcon />} />
              <NavItem href="/projects" label="Projects" icon={<FolderKanbanIcon />} />
              <NavItem href="/tasks" label="Tasks" icon={<ListChecksIcon />} />
              <NavItem href="/knowledge" label="Knowledge" icon={<BookMarkedIcon />} />
              <NavItem href="/library" label="Library" icon={<LibraryBigIcon />} />
              <NavItem href="/settings" label="Organization" icon={<UsersIcon />} />
            </SidebarMenu>
          </SidebarGroup>
          <RecentProjects />
        </SidebarContent>
        <SidebarFooter className="gap-1 pb-3">
          <TrialMeter />
          <UserMenu />
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>
      <SidebarInset className="min-w-0">
        <header className="bg-background/80 supports-backdrop-filter:bg-background/65 sticky top-0 z-20 flex h-12 items-center gap-2 border-b px-3 backdrop-blur-md md:rounded-t-xl md:px-4">
          <SidebarTrigger className="text-muted-foreground hover:text-foreground" />
          <DueLogo className="size-4 md:hidden" />
          <button
            type="button"
            onClick={() => palette.setOpen(true)}
            className="text-muted-foreground hover:text-foreground hover:border-foreground/20 ml-auto flex h-8 w-full max-w-72 items-center gap-2 rounded-lg border bg-transparent px-2.5 text-sm transition-colors md:ml-2"
          >
            <SearchIcon className="size-3.5" />
            <span className="flex-1 text-left">Jump to…</span>
            <kbd className="ref bg-muted text-muted-foreground hidden rounded px-1.5 py-0.5 text-[0.68rem] md:inline">⌘K</kbd>
          </button>
          <div className="md:ml-auto"><NotificationBell /></div>
        </header>
        <TrialBanner />
        <CommandPalette open={palette.open} onOpenChange={palette.setOpen} />
        <PlanPrompt />
        <div className="mx-auto w-full max-w-[96rem] flex-1 px-4 pt-7 pb-16 md:px-10 md:pt-10">{children}</div>
      </SidebarInset>
    </SidebarProvider>
    </UploadProvider>
  );
}
