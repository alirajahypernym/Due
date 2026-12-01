"use client";

import { useQuery } from "@tanstack/react-query";

import { api } from "./api";
import type { Person } from "./types";

export type Kind = "document-sets" | "questionnaire-sets";

export interface SetLink {
  project: { id: string; name: string; slug: string };
  version: number;
  attached_at: string;
  outdated: boolean;
  folder_id?: string | null;
  created?: number;
  vendor?: string | null;
}

export interface KnowledgeSet {
  id: string;
  name: string;
  description: string;
  review_date: string | null;
  review_due: boolean;
  version: number;
  owners: Person[];
  created_by: Person;
  created_at: string;
  updated_at: string;
  can_edit: boolean;
  file_count?: number | null;
  size?: number | null;
  question_count?: number;
  source_name?: string;
  links: number | SetLink[];
}

export interface SetFile { id: string; name: string; size: number; content_type: string; version: number; uploaded_by: Person; created_at: string }
export interface Question { question: string; details: string; category: string; priority: "" | "LOW" | "MEDIUM" | "HIGH" }

export interface KnowledgeSetDetail extends KnowledgeSet {
  links: SetLink[];
  files?: SetFile[];
  history?: { id: string; name: string; version: number; replaced_at: string | null; deleted_at: string | null; created_at: string }[];
  questions?: Question[];
}

export const KIND_META: Record<Kind, { title: string; one: string; blurb: string }> = {
  "document-sets": { title: "Document sets", one: "document set", blurb: "Policies, templates and standard documents you keep once and copy into any project's data room." },
  "questionnaire-sets": { title: "Questionnaire sets", one: "questionnaire set", blurb: "Question lists you send again and again. Attaching one raises its questions as a project's requests." },
};

export const useSets = (kind: Kind, q: string) =>
  useQuery({ queryKey: ["knowledge", kind, q], queryFn: () => api.get<KnowledgeSet[]>(`/knowledge/${kind}${q ? `?q=${encodeURIComponent(q)}` : ""}`), placeholderData: (p) => p });

export const useSet = (kind: Kind, id: string) =>
  useQuery({ queryKey: ["knowledge", kind, "one", id], queryFn: () => api.get<KnowledgeSetDetail>(`/knowledge/${kind}/${id}`) });

export const useAttachable = () =>
  useQuery({ queryKey: ["knowledge", "projects"], queryFn: () => api.get<{ id: string; name: string; slug: string; documents: boolean; requests: boolean }[]>("/knowledge/projects"), staleTime: 60_000 });

export const useOwners = () =>
  useQuery({ queryKey: ["knowledge", "owners"], queryFn: () => api.get<Person[]>("/knowledge/owners"), staleTime: 60_000 });
