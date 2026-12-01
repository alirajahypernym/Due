"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "./api";
import type { Invitation, Me, Member, Organization, Person, Project, Team } from "./types";

export const keys = {
  me: ["me"] as const,
  org: ["org"] as const,
  orgs: ["orgs"] as const,
  members: ["members"] as const,
  invitations: ["invitations"] as const,
  received: ["invitations", "received"] as const,
  projects: (params?: object) => ["projects", params ?? {}] as const,
  recent: ["projects", "recent"] as const,
  project: (key: string) => ["project", key] as const,
  teams: (key: string) => ["project", key, "teams"] as const,
};

export const useMe = () =>
  useQuery({ queryKey: keys.me, queryFn: () => api.get<Me>("/auth/me"), retry: false, staleTime: 60_000 });

export const useActiveOrg = (enabled = true) =>
  useQuery({ queryKey: keys.org, queryFn: () => api.get<Organization>("/orgs/active"), enabled, retry: false });

export const useMembers = () =>
  useQuery({
    queryKey: keys.members,
    queryFn: () => api.get<{ members: Member[]; seats: { used: number; max: number } }>("/orgs/members"),
  });

export const useInvitations = (enabled = true) =>
  useQuery({ queryKey: keys.invitations, queryFn: () => api.get<Invitation[]>("/orgs/invitations"), enabled });

export const useProjects = (params: { search?: string; archived?: boolean } = {}) =>
  useQuery({
    queryKey: keys.projects(params),
    queryFn: () => {
      const q = new URLSearchParams();
      if (params.search) q.set("search", params.search);
      if (params.archived) q.set("archived", "true");
      const s = q.toString();
      return api.get<Project[]>(`/projects${s ? `?${s}` : ""}`);
    },
    placeholderData: (prev) => prev,
  });

export const useRecentProjects = () =>
  useQuery({ queryKey: keys.recent, queryFn: () => api.get<Project[]>("/projects/recent") });

export const useProject = (key: string) =>
  useQuery({ queryKey: keys.project(key), queryFn: () => api.get<Project>(`/projects/${key}`), retry: false });

export const useTeams = (key: string) =>
  useQuery({ queryKey: keys.teams(key), queryFn: () => api.get<Team[]>(`/projects/${key}/teams`) });

export const useInvitable = (key: string, teamId: string | null) =>
  useQuery({
    queryKey: ["project", key, "teams", teamId, "invitable"],
    queryFn: () => api.get<{ user: Person; role: string }[]>(`/projects/${key}/teams/${teamId}/invitable`),
    enabled: !!teamId,
  });

/** Switch the active organization and drop every cached org-scoped query. */
export function useSwitchOrg() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (organizationId: string) => api.put<Organization>("/orgs/active", { organization_id: organizationId }),
    onSuccess: () => {
      qc.clear();
    },
  });
}
