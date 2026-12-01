"use client";

import { useQuery } from "@tanstack/react-query";

import { api } from "./api";
import type { RfiStatus } from "./rfi";

type Ref = { slug: string; name: string };

export interface ProjectRow {
  id: string;
  slug: string;
  name: string;
  kind: string;
  transaction_type: string;
  target_date: string | null;
  days_left: number | null;
  documents: number;
  placeholders: number;
  review: { TO_REVIEW: number; IN_PROGRESS: number; REVIEWED: number };
  requests: Record<RfiStatus, number>;
  requests_total: number;
  requests_overdue: number;
  risks_open: number;
  risks_high: number;
  progress: number | null;
}

export interface Dashboard {
  range: { key: string; weeks: number; from: string; to: string; labels: string[] };
  all_projects: { id: string; slug: string; name: string }[];
  projects: ProjectRow[];
  totals: { projects: number; documents: number; reviewed: number; in_review: number; requests_open: number; requests_overdue: number; requests_total: number; risks_open: number; risks_high: number };
  trend: { raised: number[]; approved: number[]; uploads: number[]; reviewed: number[]; risks: number[]; previous: Record<string, number> };
  requests_by_status: Record<RfiStatus, number>;
  risks: { by_level: { LOW: number; MEDIUM: number; HIGH: number }; by_category: { key: string; label: string; count: number }[] };
  needs_you: {
    requests: { project: Ref; number: number; question: string; status: RfiStatus; priority: string; due_date: string | null; overdue: boolean }[];
    reviews: { project: Ref; id: string; name: string; document_type: string | null; status: string }[];
    risks: { project: Ref; id: string; reference: number; event: string; level: "LOW" | "MEDIUM" | "HIGH" }[];
  };
  deadlines: { kind: "project" | "request" | "risk"; date: string; label: string; project: Ref; href: string }[];
  feed: { kind: "approved" | "uploaded"; at: string; text: string; detail: string; project: Ref; href: string }[];
}

export const useDashboard = (range: string, projects: string[]) =>
  useQuery({
    queryKey: ["dashboard", range, projects],
    queryFn: () => api.get<Dashboard>(`/dashboard?range=${range}${projects.length ? `&projects=${projects.join(",")}` : ""}`),
    placeholderData: (p) => p,
    refetchInterval: 60_000,
  });

export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
