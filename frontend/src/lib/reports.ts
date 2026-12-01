"use client";

import { useQuery } from "@tanstack/react-query";

import { api, ApiError } from "./api";
import type { Question, ReviewStatus, Section } from "./review";

export interface ReportDoc { id: string; name: string; index: string; review_status: ReviewStatus; comments: number }
export interface ReportTemplateNode { id: string; name: string; kind: string; documents: ReportDoc[] }
export interface ReportTree {
  project: { id: string; name: string; kind: string; comments: number }[];
  chapters: { id: string; name: string; templates: ReportTemplateNode[] }[];
  documents: number;
  can_manage: boolean;
}

export interface Term {
  question_id: string;
  row: string;
  question: string;
  type: string;
  scope: string;
  description: string;
  value: string;
  documents: { id: string; name: string }[];
}

export interface ReportSection {
  template: { id: string; name: string; kind: string; kind_label: string; system: boolean };
  item: { id: string; name: string; index: string; review_status: ReviewStatus } | null;
  pages: string[];
  terms: Record<string, Term>;
  answered: number;
  empty: number;
  comments: number;
}

export interface ReportComment {
  id: string;
  body: string;
  created_at: string;
  user: { id: string; name: string; email: string };
  resolved_at: string | null;
  resolved_by: string | null;
}

export const reportsBase = (project: string) => `/projects/${project}/reports`;

export const useReportTree = (project: string) =>
  useQuery({ queryKey: ["report-tree", project], queryFn: () => api.get<ReportTree>(reportsBase(project)) });

export const useReportSection = (project: string, template: string | null, item: string | null) =>
  useQuery({
    queryKey: ["report-section", project, template, item],
    queryFn: () => api.get<ReportSection>(`${reportsBase(project)}/${template}${item ? `?item=${item}` : ""}`),
    enabled: !!template,
    placeholderData: (p) => p,
  });

export const useReportComments = (project: string, template: string | null, item: string | null) =>
  useQuery({
    queryKey: ["report-comments", project, template, item],
    queryFn: () => api.get<ReportComment[]>(`${reportsBase(project)}/${template}/comments${item ? `?item=${item}` : ""}`),
    enabled: !!template,
  });

export interface DetailsData {
  sections: Section[];
  questions: Record<string, Question>;
  values: Record<string, unknown>;
  can_answer: boolean;
}

export const useProjectDetails = (project: string) =>
  useQuery({ queryKey: ["report-details", project], queryFn: () => api.get<DetailsData>(`${reportsBase(project)}/details`) });

/** Fetches an export and saves it, so a server error can be shown instead
 * of a broken download. */
export async function downloadExport(project: string, as: "pdf" | "docx", section?: { template: string; item?: string | null }, entityFields?: string[]) {
  const q = new URLSearchParams({ as });
  if (entityFields?.length) q.set("entity_fields", entityFields.join(","));
  if (section) {
    q.set("template", section.template);
    if (section.item) q.set("item", section.item);
  }
  const res = await fetch(`/api/v1${reportsBase(project)}/export?${q}`, { credentials: "same-origin" });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(res.status, data?.code ?? "error", data?.message ?? "The export failed. Try again.");
  }
  const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? `report.${as}`;
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
