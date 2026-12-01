"use client";

import { ChevronRightIcon, ClipboardCheckIcon, ListChecksIcon, InboxIcon, FolderLockIcon, LayoutDashboardIcon, Settings2Icon, ShieldAlertIcon, UsersRoundIcon, BookOpenTextIcon } from "lucide-react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { type ReactNode, useEffect } from "react";

import { DueRing } from "@/components/nx/due-ring";
import { ErrorScreen } from "@/components/nx/error-screen";
import { RouteTabs } from "@/components/nx/route-tabs";
import { kindMeta } from "@/components/projects/kinds";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { daysUntil, dueLabel } from "@/lib/format";
import { useProject } from "@/lib/queries";
import { PROJECT_SECTIONS, useTitle } from "@/lib/use-title";
import { cn } from "@/lib/utils";

export default function ProjectLayout({ children }: { children: ReactNode }) {
  const { slug } = useParams<{ slug: string }>();
  const { data: project, error, isLoading } = useProject(slug);
  const path = usePathname() ?? "";
  const section = path.split(`/projects/${slug}`)[1]?.replace(/^\//, "") ?? "";
  const known = Object.keys(PROJECT_SECTIONS).sort((a, b) => b.length - a.length).find((k) => section === k || (k && section.startsWith(`${k}/`)));
  useTitle(known !== undefined ? PROJECT_SECTIONS[known] : null, project?.name);

  useEffect(() => {
    if (project?.id) api.post(`/projects/${project.id}/visit`).catch(() => {});
  }, [project?.id]);

  if (error) {
    return (
      <div className="py-16">
        <ErrorScreen
          scene="lost"
          title="We can't find this project"
          description="It may have been deleted, or you may not have access to it. Ask a project manager to add you to one of its teams."
          homeHref="/projects"
          homeLabel="All projects"
        />
      </div>
    );
  }
  if (isLoading || !project) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-8 w-72" />
        <Skeleton className="mt-4 h-9 w-full" />
      </div>
    );
  }

  const meta = kindMeta(project.kind);
  const days = daysUntil(project.target_date);
  const base = `/projects/${project.slug}`;

  return (
    <div className="flex flex-col gap-8">
      <header className="nx-rise flex flex-col gap-5">
        <nav aria-label="Breadcrumb" className="text-muted-foreground flex items-center gap-1 text-sm">
          <Link href="/projects" className="hover:text-foreground transition-colors">
            Projects
          </Link>
          <ChevronRightIcon className="size-3.5 opacity-60" />
          <span className="text-foreground truncate">{project.name}</span>
        </nav>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3.5">
            <span className="bg-primary/[0.07] text-primary-text grid size-10 shrink-0 place-items-center rounded-lg">
              <meta.icon className="size-5" />
            </span>
            <div className="min-w-0">
              <h1 className="font-heading truncate text-[2.4rem]/[0.95] tracking-[-0.01em]">{project.name}</h1>
              <p className="text-muted-foreground mt-1.5 text-sm">
                {project.transaction_type_label} · {meta.title}
                {project.is_archived && " · Archived"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <DueRing daysLeft={days} size={18} />
            <span className={cn(days !== null && days < 0 ? "text-destructive" : "text-muted-foreground")}>
              {dueLabel(project.target_date)}
            </span>
          </div>
        </div>
        <RouteTabs
          label="Project sections"
          tabs={[
            { label: "Overview", href: base, icon: <LayoutDashboardIcon /> },
            { label: "Data room", href: `${base}/data-room`, icon: <FolderLockIcon /> },
            { label: "Requests", href: `${base}/requests`, icon: <InboxIcon /> },
            { label: "Tasks", href: `${base}/tasks`, icon: <ListChecksIcon /> },
            { label: "Review", href: `${base}/review`, icon: <ClipboardCheckIcon /> },
            { label: "Risk register", href: `${base}/risks`, icon: <ShieldAlertIcon /> },
            { label: "Report", href: `${base}/reports`, icon: <BookOpenTextIcon /> },
            { label: "Teams", href: `${base}/teams`, icon: <UsersRoundIcon /> },
            ...(project.access?.is_manager ? [{ label: "Settings", href: `${base}/settings`, icon: <Settings2Icon /> }] : []),
          ]}
        />
      </header>
      {children}
    </div>
  );
}
