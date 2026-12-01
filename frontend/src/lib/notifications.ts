"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { toast } from "sonner";

import { api } from "./api";

export interface Notice {
  id: string;
  kind: string;
  title: string;
  body: string;
  url: string;
  mention: boolean;
  read: boolean;
  created_at: string;
  organization_id: string | null;
  project: { id: string; name: string } | null;
  actor: { id: string; name: string; email: string } | null;
}

export interface Inbox {
  results: Notice[];
  has_more: boolean;
  unread: number;
}

export const useInbox = (filter: "all" | "unread" | "mentions") =>
  useQuery({
    queryKey: ["notifications", filter],
    queryFn: () => api.get<Inbox>(`/notifications${filter === "unread" ? "?unread=1" : filter === "mentions" ? "?mentions=1" : ""}`),
    staleTime: 30_000,
  });

/** What each kind of notification refreshes when it arrives live. */
const REFRESH: Record<string, string[][]> = {
  task: [["tasks"], ["task"], ["tasks-overview"]],
  rfi: [["rfis"], ["rfi"]],
  dataroom: [["dataroom"]],
};

/**
 * One live connection per tab (server-sent events). The browser reconnects
 * by itself when the server closes the stream every few minutes.
 */
export function useLiveNotifications(orgId: string | undefined) {
  const qc = useQueryClient();
  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const es = new EventSource("/api/v1/notifications/stream", { withCredentials: true });
    const setUnread = (unread: number) =>
      qc.setQueriesData<Inbox>({ queryKey: ["notifications"] }, (old) => (old ? { ...old, unread } : old));
    es.addEventListener("hello", (e) => setUnread(JSON.parse((e as MessageEvent).data).unread));
    es.addEventListener("read", (e) => {
      setUnread(JSON.parse((e as MessageEvent).data).unread);
      qc.invalidateQueries({ queryKey: ["notifications"] });
    });
    es.addEventListener("notification", (e) => {
      const n = JSON.parse((e as MessageEvent).data) as Notice;
      qc.invalidateQueries({ queryKey: ["notifications"] });
      for (const key of REFRESH[n.kind.split(".")[0]] ?? []) qc.invalidateQueries({ queryKey: key });
      if (n.organization_id && orgId && n.organization_id !== orgId) return;
      toast(n.title, {
        description: n.body ? n.body.slice(0, 140) : undefined,
        action: n.url ? { label: "Open", onClick: () => { window.location.href = n.url; } } : undefined,
      });
    });
    return () => es.close();
  }, [qc, orgId]);
}
