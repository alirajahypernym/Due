"use client";

import { useQuery } from "@tanstack/react-query";

import { api } from "./api";
import type { Person } from "./types";

export type TaskStatus = "TODO" | "IN_PROGRESS" | "IN_REVIEW" | "DONE";
export type TaskPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";

export interface Task {
  id: string;
  number: number;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  due_date: string | null;
  position: number;
  assignees: Person[];
  created_by: Person;
  created_at: string;
  updated_at: string;
  approved_by: Person | null;
  approved_at: string | null;
  archived_at: string | null;
  following: boolean;
  comment_count: number | null;
  links: { documents: number; risks: number; rfis: number };
  can: { edit: boolean; move: boolean; approve: boolean };
  project?: { id: string; name: string; slug: string };
  overdue?: boolean;
}

export interface TaskComment {
  id: string;
  body: string;
  author: Person;
  created_at: string;
  edited_at: string | null;
  mine: boolean;
}

export interface TaskDetail extends Task {
  description: string;
  notes: string;
  followers: Person[];
  documents: { id: string; name: string; index: string }[];
  risks: { id: string; reference: number; event: string; risk_level: string; status: string }[];
  rfis: { id: string; number: number; question: string; status: string }[];
  comments: TaskComment[];
  events: { kind: string; data: Record<string, unknown>; actor: Person | null; created_at: string }[];
}

export const STATUSES: { id: TaskStatus; label: string; dot: string; hint: string }[] = [
  { id: "TODO", label: "To do", dot: "bg-foreground/30", hint: "Not started" },
  { id: "IN_PROGRESS", label: "In progress", dot: "bg-primary", hint: "Being worked on" },
  { id: "IN_REVIEW", label: "Ready for review", dot: "bg-warning", hint: "Waiting for approval" },
  { id: "DONE", label: "Done", dot: "bg-[oklch(0.627_0.194_149)]", hint: "Approved" },
];
export const STATUS_LABEL = Object.fromEntries(STATUSES.map((s) => [s.id, s.label])) as Record<TaskStatus, string>;

export const PRIORITIES: { id: TaskPriority; label: string; bars: number; tone: string }[] = [
  { id: "URGENT", label: "Urgent", bars: 4, tone: "text-destructive" },
  { id: "HIGH", label: "High", bars: 3, tone: "text-[oklch(0.58_0.17_40)]" },
  { id: "MEDIUM", label: "Medium", bars: 2, tone: "text-[oklch(0.55_0.14_65)]" },
  { id: "LOW", label: "Low", bars: 1, tone: "text-muted-foreground" },
];

export const taskBase = (p: string) => `/projects/${p}/tasks`;

export const useTasks = (project: string, params: string) =>
  useQuery({
    queryKey: ["tasks", project, params],
    queryFn: () => api.get<{ results: Task[]; can_create: boolean; manages_all: boolean }>(`${taskBase(project)}${params ? `?${params}` : ""}`),
    placeholderData: (p) => p,
  });

export const useTask = (project: string, number: number | null) =>
  useQuery({
    queryKey: ["task", project, number],
    queryFn: () => api.get<TaskDetail>(`${taskBase(project)}/${number}`),
    enabled: number !== null,
  });

export const useTaskPeople = (project: string) =>
  useQuery({ queryKey: ["tasks", project, "people"], queryFn: () => api.get<{ people: Person[] }>(`${taskBase(project)}/people`), staleTime: 60_000 });

export interface TaskOverview {
  stats: Record<TaskStatus | "total" | "mine" | "overdue" | "due_week", number>;
  results: Task[];
}

export const useTaskOverview = (params: string) =>
  useQuery({ queryKey: ["tasks-overview", params], queryFn: () => api.get<TaskOverview>(`/tasks${params ? `?${params}` : ""}`), placeholderData: (p) => p });

/** Midpoint ordering: a dropped card sits between its new neighbours. */
export function positionBetween(before?: number, after?: number) {
  if (before === undefined && after === undefined) return 0;
  if (before === undefined) return (after as number) - 1;
  if (after === undefined) return before + 1;
  return (before + after) / 2;
}
