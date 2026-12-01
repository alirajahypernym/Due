"use client";

import { useQuery } from "@tanstack/react-query";

import { api } from "./api";

export type EntityKind = "PERSON" | "ORGANIZATION";
export type ActingRole = "" | "ACTING_ALONE" | "ACTING_AS_TRUSTEE";
export type Region = "US" | "UK" | "AU" | "OTHER";

export interface Entity {
  id: string; name: string; title: string; kind: EntityKind; acting_role: ActingRole; reg_address: string; region: Region;
  company_number: string; abn: string; arbn: string; trust_name: string; trust_abn: string;
  kind_label: string; acting_role_label: string; region_label: string;
}

export const KIND_OPTIONS = [{ value: "ORGANIZATION", label: "Organization" }, { value: "PERSON", label: "Person" }];
export const ROLE_OPTIONS = [{ value: "ACTING_ALONE", label: "Acting alone" }, { value: "ACTING_AS_TRUSTEE", label: "Acting as trustee" }];
export const REGION_OPTIONS = [{ value: "AU", label: "Australia" }, { value: "UK", label: "United Kingdom" }, { value: "US", label: "United States" }, { value: "OTHER", label: "Other" }];

export const entitiesKey = (project: string) => ["entities", project];
export const useEntities = (project: string, enabled = true) =>
  useQuery({
    queryKey: entitiesKey(project),
    queryFn: () => api.get<{ entities: Entity[]; export_fields: { value: string; label: string }[] }>(`/projects/${project}/entities`),
    enabled,
    staleTime: 30_000,
  });
