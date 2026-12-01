"use client";

import { useQuery } from "@tanstack/react-query";

import { api } from "./api";
import type { Person } from "./types";

export type RfiStatus = "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED" | "APPROVED";
export type Priority = "" | "LOW" | "MEDIUM" | "HIGH";

export interface RfiResponse {
  id: string;
  body: string;
  is_comment: boolean;
  private: boolean;
  author: Person;
  created_at: string;
  edited_at: string | null;
  accepted: boolean;
  documents: { id: string | null; name: string | null }[];
  can: { edit: boolean };
}

export interface Rfi {
  id: string;
  number: number;
  question: string;
  details: string;
  priority: Priority;
  status: RfiStatus;
  status_label: string;
  due_date: string | null;
  categories: { id: string; name: string; parent_id: string | null }[];
  assignees: Person[];
  audience_team_ids: string[];
  documents: { id: string | null; name: string | null }[];
  vendor: { id: string; name: string } | null;
  assessment_criteria: string;
  meets_criteria?: "" | "YES" | "PARTIALLY" | "NO";
  risk_rating?: Priority;
  weight?: string | null;
  notes?: string;
  recommendation?: string;
  created_by: Person | null;
  created_at: string;
  updated_at: string;
  following: boolean;
  answer_count: number | null;
  accepted_answer: { id: string; body: string; author: Person } | null;
  can: { edit: boolean; manage: boolean };
  responses?: RfiResponse[];
}

export interface RfiList {
  results: Rfi[];
  total: number;
  page: number;
  page_size: number;
  counts: Record<RfiStatus, number>;
  can_create: boolean;
  manages_all: boolean;
}

export const STATUS_META: Record<RfiStatus, { label: string; dot: string; tone: string }> = {
  NOT_STARTED: { label: "Not started", dot: "bg-foreground/30", tone: "text-muted-foreground" },
  IN_PROGRESS: { label: "In progress", dot: "bg-primary", tone: "text-primary-text" },
  COMPLETED: { label: "Awaiting approval", dot: "bg-warning", tone: "text-[oklch(0.5_0.13_60)] dark:text-warning" },
  APPROVED: { label: "Approved", dot: "bg-[oklch(0.627_0.194_149)]", tone: "text-[oklch(0.45_0.14_150)] dark:text-success" },
};

export const PRIORITY_META: Record<Exclude<Priority, "">, { label: string; bars: number; tone: string }> = {
  LOW: { label: "Low", bars: 1, tone: "text-muted-foreground" },
  MEDIUM: { label: "Medium", bars: 2, tone: "text-[oklch(0.55_0.14_65)]" },
  HIGH: { label: "High", bars: 3, tone: "text-destructive" },
};

export const rfiBase = (p: string) => `/projects/${p}/rfis`;

export const useRfis = (project: string, params: string) =>
  useQuery({
    queryKey: ["rfis", project, params],
    queryFn: () => api.get<RfiList>(`${rfiBase(project)}?${params}`),
    placeholderData: (p) => p,
  });

export const useRfi = (project: string, number: number | null) =>
  useQuery({
    queryKey: ["rfi", project, number],
    queryFn: () => api.get<Rfi>(`${rfiBase(project)}/${number}`),
    enabled: number !== null,
    retry: false,
  });

export const useRfiPeople = (project: string) =>
  useQuery({
    queryKey: ["rfi-people", project],
    queryFn: () => api.get<{ people: Person[]; teams: { id: string; name: string; side: string }[] }>(`${rfiBase(project)}/people`),
    staleTime: 60_000,
  });

export const useRfiCategories = (project: string) =>
  useQuery({
    queryKey: ["rfi-categories", project],
    queryFn: () => api.get<{ id: string; name: string; subcategories: { id: string; name: string }[] }[]>(`${rfiBase(project)}/categories`),
    staleTime: 300_000,
  });

/** "@[Name](id)" mentions render as names. */
export function plainMentions(body: string) {
  return body.replace(/@\[([^\]]+)\]\([^)]+\)/g, "@$1");
}
