"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BellIcon, CheckCheckIcon, InboxIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { PersonAvatar } from "@/components/nx/person-avatar";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { ago } from "@/lib/format";
import { type Notice, useInbox, useLiveNotifications } from "@/lib/notifications";
import { useActiveOrg } from "@/lib/queries";
import { cn } from "@/lib/utils";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "mentions", label: "Mentions" },
] as const;

export function NotificationBell() {
  const { data: org } = useActiveOrg();
  useLiveNotifications(org?.id);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const { data: badge } = useInbox("all");
  const { data, isLoading } = useInbox(filter);
  const qc = useQueryClient();
  const router = useRouter();
  const read = useMutation({
    mutationFn: (body: { ids?: string[]; all?: boolean }) => api.post<{ unread: number }>("/notifications/read", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
  const unread = badge?.unread ?? 0;

  const openNotice = (n: Notice) => {
    if (!n.read) read.mutate({ ids: [n.id] });
    setOpen(false);
    if (n.url) router.push(n.url);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={<Button variant="ghost" size="icon" className="text-muted-foreground hover:text-foreground relative" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} />}
      >
        <BellIcon />
        <AnimatePresence>
          {unread > 0 && (
            <motion.span
              key="badge"
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.6, opacity: 0 }}
              transition={{ type: "spring", duration: 0.3, bounce: 0.25 }}
              className="bg-primary ring-background ref absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[0.6rem] leading-none font-semibold text-white ring-2"
              aria-hidden
            >
              {unread > 99 ? "99+" : unread}
            </motion.span>
          )}
        </AnimatePresence>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-2rem))] gap-0 p-0">
        <div className="flex items-center gap-2 border-b px-3.5 py-2.5">
          <p className="font-heading text-lg leading-none">Notifications</p>
          <div className="bg-muted ml-auto flex rounded-md p-0.5" role="tablist" aria-label="Show">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={cn("rounded px-2 py-0.5 text-xs transition-colors", filter === f.id ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground")}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
        <div className="max-h-[min(28rem,70svh)] overflow-y-auto">
          {isLoading ? (
            <div className="flex flex-col gap-3 p-4">
              {[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
            </div>
          ) : !data?.results.length ? (
            <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
              <InboxIcon className="text-muted-foreground/60 size-6" />
              <p className="text-sm font-medium">{filter === "unread" ? "You're all caught up" : filter === "mentions" ? "No mentions yet" : "Nothing yet"}</p>
              <p className="text-muted-foreground text-xs">Assignments, mentions, answers and uploads show up here as they happen.</p>
            </div>
          ) : (
            <ul className="flex flex-col py-1">
              {data.results.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => openNotice(n)}
                    className="hover:bg-muted/60 focus-visible:bg-muted/60 group flex w-full gap-3 px-3.5 py-2.5 text-left transition-colors outline-none"
                  >
                    {n.actor ? <PersonAvatar name={n.actor.name} size="sm" personId={n.actor.id} titled={false} /> : <span className="bg-primary/10 text-primary-text grid size-6 shrink-0 place-items-center rounded-full"><BellIcon className="size-3" /></span>}
                    <span className="min-w-0 flex-1">
                      <span className={cn("line-clamp-2 text-[0.8125rem]/snug", n.read ? "text-muted-foreground" : "text-foreground font-medium")}>{n.title}</span>
                      {n.body && <span className="text-muted-foreground mt-0.5 line-clamp-1 text-xs">{n.body}</span>}
                      <span className="text-muted-foreground/80 mt-1 block text-[0.7rem]">
                        {n.project ? `${n.project.name} · ` : ""}
                        {ago(n.created_at)}
                      </span>
                    </span>
                    {!n.read && <span className="bg-primary mt-1.5 size-1.5 shrink-0 rounded-full" aria-label="Unread" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex items-center justify-between border-t px-2 py-1.5">
          <span className="text-muted-foreground px-1.5 text-xs">{unread ? `${unread} unread` : "All read"}</span>
          <Button variant="ghost" className="h-7 px-2 text-xs" disabled={!unread || read.isPending} onClick={() => read.mutate({ all: true })}>
            <CheckCheckIcon data-icon="inline-start" /> Mark all read
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
