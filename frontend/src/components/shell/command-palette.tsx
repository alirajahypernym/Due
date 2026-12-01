"use client";

import { FolderKanbanIcon, HomeIcon, LibraryBigIcon, PlusIcon, SearchIcon, UserIcon, UsersIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/components/ui/command";
import { useProjects } from "@/lib/queries";

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/** ⌘K / Ctrl K: jump to any page, project or section. Opens instantly (no
 * animation): it's used many times a day. */
export function useCommandPalette() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return { open, setOpen };
}

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const { data: projects } = useProjects({});
  const go = (href: string) => {
    onOpenChange(false);
    router.push(href);
  };
  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title="Go to" description="Jump to a page or project" className="sm:max-w-xl [&_[data-slot=dialog-content]]:duration-0">
      <CommandInput placeholder="Search projects and pages…" />
      <CommandList className="max-h-96">
        <CommandEmpty>Nothing matches.</CommandEmpty>
        {!!projects?.length && (
          <CommandGroup heading="Projects">
            {projects.slice(0, 8).map((p) => (
              <CommandItem key={p.id} value={`project ${p.name}`} onSelect={() => go(`/projects/${p.slug}`)}>
                <FolderKanbanIcon /> {p.name}
                <span className="text-muted-foreground ml-auto text-xs">{p.transaction_type_label}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {!!projects?.length && (
          <CommandGroup heading="Jump into a project">
            {projects.slice(0, 4).flatMap((p) => [
              <CommandItem key={`${p.id}-dr`} value={`${p.name} data room`} onSelect={() => go(`/projects/${p.slug}/data-room`)}>
                <SearchIcon /> {p.name} <span className="text-muted-foreground">› Data room</span>
              </CommandItem>,
              <CommandItem key={`${p.id}-rq`} value={`${p.name} requests rfi`} onSelect={() => go(`/projects/${p.slug}/requests`)}>
                <SearchIcon /> {p.name} <span className="text-muted-foreground">› Requests</span>
              </CommandItem>,
              <CommandItem key={`${p.id}-rv`} value={`${p.name} review`} onSelect={() => go(`/projects/${p.slug}/review`)}>
                <SearchIcon /> {p.name} <span className="text-muted-foreground">› Review</span>
              </CommandItem>,
            ])}
          </CommandGroup>
        )}
        <CommandGroup heading="Go to">
          <CommandItem value="home" onSelect={() => go("/")}><HomeIcon /> Home</CommandItem>
          <CommandItem value="projects" onSelect={() => go("/projects")}><FolderKanbanIcon /> All projects</CommandItem>
          <CommandItem value="library question bank templates" onSelect={() => go("/library")}><LibraryBigIcon /> Library</CommandItem>
          <CommandItem value="organization members invite" onSelect={() => go("/settings/members")}><UsersIcon /> Members</CommandItem>
          <CommandItem value="account profile password notifications" onSelect={() => go("/account")}><UserIcon /> Account</CommandItem>
        </CommandGroup>
        <CommandGroup heading="Create">
          <CommandItem value="new project create" onSelect={() => go("/projects?new=1")}>
            <PlusIcon /> New project <CommandShortcut>{isMac() ? "⌘K" : "Ctrl K"}</CommandShortcut>
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
