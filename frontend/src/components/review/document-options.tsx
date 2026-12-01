"use client";

import { useQuery } from "@tanstack/react-query";
import { createContext, type ReactNode, useContext } from "react";

import { api } from "@/lib/api";
import type { RoomItem } from "@/lib/dataroom";

const Ctx = createContext<string | null>(null);

/** Gives answer fields the project's documents to link. */
export function DocumentOptionsProvider({ project, children }: { project: string; children: ReactNode }) {
  return <Ctx.Provider value={project}>{children}</Ctx.Provider>;
}

export function useDocumentOptions() {
  const project = useContext(Ctx);
  const { data } = useQuery({
    queryKey: ["reviews", project, "all"],
    queryFn: () => api.get<{ items: RoomItem[] }>(`/projects/${project}/reviews`),
    enabled: !!project,
  });
  return (data?.items ?? []).map((i) => ({ value: i.id, label: i.name }));
}
