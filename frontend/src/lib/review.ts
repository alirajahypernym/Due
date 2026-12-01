"use client";

import { useQuery } from "@tanstack/react-query";

import { api } from "./api";
import type { RoomItem } from "./dataroom";
import type { Person } from "./types";

export type QType =
  | "BOOL"
  | "SHORT_TEXT"
  | "LONG_TEXT"
  | "NUMBER"
  | "CURRENCY"
  | "DATE"
  | "ADDRESS"
  | "SINGLE_CHOICE"
  | "MULTI_CHOICES"
  | "ENTITY"
  | "DOCUMENT"
  | "FILE"
  | "COLLECTION";

export interface Question {
  id: string;
  type: QType;
  scope: string;
  text: string;
  description: string;
  system: boolean;
  choices: { id: string; name: string; description: string; other: boolean }[];
  items: string[];
}

export type Condition = { question_id: string; answer: string | null };
export type Input =
  | { type: "question"; question_id: string }
  | { type: "collection"; question_id: string; items: string[] }
  | { type: "branch"; id: string; conditions: Condition[]; children: Input[] };

export interface Section {
  id: string;
  title: string;
  kind: "template" | "key_issues";
  inputs: Input[];
}

export type ReviewStatus = "TO_REVIEW" | "IN_PROGRESS" | "REVIEWED";

export interface ReviewData {
  item: RoomItem & { review_status: ReviewStatus; reviewed_at: string | null; reviewed_by: string | null };
  sections: Section[];
  questions: Record<string, Question>;
  values: Record<string, unknown>;
  can_answer: boolean;
  can_complete: boolean;
  watermark: string;
}

export interface Suggestion {
  key_issue: { id: string; title: string; content: string; recommendation_title: string; recommendation: string; risk_rating: "LOW" | "MEDIUM" | "HIGH" };
  item: { id: string; name: string; document_type: string };
}

export interface Risk {
  id: string;
  reference: number;
  key_issue_id: string | null;
  scope: string;
  status: "OPEN" | "IN_PROGRESS" | "CLOSED";
  status_label: string;
  event: string;
  description: string;
  category: string;
  category_label: string;
  causes: string;
  controls: string;
  consequences: string;
  risk_level: "LOW" | "MEDIUM" | "HIGH";
  risk_level_label: string;
  residual_risk: string;
  max_possible_loss_currency: string;
  max_possible_loss: string | null;
  max_probable_loss_currency: string;
  max_probable_loss: string | null;
  tolerance: string;
  key_risk_indicators: string;
  actions: string;
  critical_success_factors: string;
  review_date: string | null;
  insurance_types: string[];
  recommendation_title: string;
  recommendation: string;
  owners: Person[];
  documents: { id: string; name: string }[];
  created_by: Person;
  created_at: string;
  updated_at: string;
  comment_count: number;
  comments?: { id: number; body: string; user: { id: string; name: string }; created_at: string }[];
}

export const STATUS_LABEL: Record<ReviewStatus, string> = {
  TO_REVIEW: "To review",
  IN_PROGRESS: "In progress",
  REVIEWED: "Reviewed",
};

export const STATUS_TONE: Record<ReviewStatus, string> = {
  TO_REVIEW: "bg-muted text-muted-foreground",
  IN_PROGRESS: "bg-primary/10 text-primary-text",
  REVIEWED: "bg-[oklch(0.627_0.194_149/0.12)] text-[oklch(0.45_0.14_150)] dark:text-success",
};

export const LEVEL_TONE: Record<"LOW" | "MEDIUM" | "HIGH", string> = {
  LOW: "bg-muted text-muted-foreground",
  MEDIUM: "bg-warning/12 text-[oklch(0.5_0.13_60)] dark:text-warning",
  HIGH: "bg-destructive/10 text-destructive",
};

export const RISK_STATUS_TONE: Record<"OPEN" | "IN_PROGRESS" | "CLOSED", string> = {
  OPEN: "bg-muted text-foreground",
  IN_PROGRESS: "bg-primary/10 text-primary-text",
  CLOSED: "bg-[oklch(0.627_0.194_149/0.12)] text-[oklch(0.45_0.14_150)] dark:text-success",
};

export const reviewBase = (project: string) => `/projects/${project}`;

export const useReview = (project: string, itemId: string) =>
  useQuery({
    queryKey: ["review", project, itemId],
    queryFn: () => api.get<ReviewData>(`${reviewBase(project)}/reviews/${itemId}`),
    retry: false,
    refetchOnWindowFocus: false,
  });

export const useRisks = (project: string, params: string) =>
  useQuery({
    queryKey: ["risks", project, params],
    queryFn: () =>
      api.get<{ results: Risk[]; counts: { total: number; open: number; high: number }; suggestions: Suggestion[]; insurance_types: string[] }>(
        `${reviewBase(project)}/risks${params ? `?${params}` : ""}`,
      ),
    placeholderData: (p) => p,
  });

/** Mirrors the server's rules (apps/review/rules.py) so branches open and
 * close as answers change. */
export function asText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "boolean") return v ? "true" : "false";
  if (Array.isArray(v)) return v.map(asText).join(",");
  if (typeof v === "object") return String((v as { amount?: string }).amount ?? "");
  return String(v).trim();
}

export function conditionHolds(c: Condition, values: Record<string, unknown>, questions: Record<string, Question>, row = "") {
  if (!c.question_id) return true;
  const expected = (c.answer ?? "").toString().toLowerCase();
  const actual = values[`${row}:${c.question_id}`] ?? values[`:${c.question_id}`];
  const t = questions[c.question_id]?.type;
  if (t && !["BOOL", "SINGLE_CHOICE", "MULTI_CHOICES"].includes(t) && (expected === "true" || expected === "false")) {
    const answered = asText(actual) !== "";
    return expected === "true" ? answered : !answered;
  }
  if (actual === undefined || actual === null) return false;
  if (Array.isArray(actual)) return actual.map((x) => asText(x).toLowerCase()).includes(expected);
  return asText(actual).toLowerCase() === expected;
}
