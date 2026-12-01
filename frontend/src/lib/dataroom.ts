"use client";

import { useQuery } from "@tanstack/react-query";

import { api } from "./api";
import type { Person } from "./types";

export interface RoomItem {
  id: string;
  kind: "folder" | "file";
  name: string;
  parent_id: string | null;
  index: string;
  view: "full" | "navigation";
  item_count: number | null;
  updated_at: string;
  can: { view: boolean; download: boolean; upload: boolean; manage: boolean };
  created_at?: string;
  created_by?: Person | null;
  imported_index?: string | null;
  is_placeholder?: boolean;
  size?: number | null;
  content_type?: string;
  document_type?: { id: string; name: string } | null;
  uploaded_by?: Person | null;
  uploaded_at?: string | null;
  assignees?: Person[];
  path?: string[];
}

export interface Listing {
  folder: RoomItem | null;
  breadcrumbs: { id: string; name: string }[];
  items: RoomItem[];
  can_upload: boolean;
  can_manage: boolean;
  is_empty_room: boolean;
}

export interface ZipJob {
  id: string;
  status: "queued" | "processing" | "ready" | "failed" | "expired";
  file_count: number;
  total_size: number;
  created_at: string;
  parts: { number: number; size: number; url: string }[];
}

export const roomBase = (project: string) => `/projects/${project}/dataroom`;

export const roomKeys = {
  all: (p: string) => ["room", p] as const,
  items: (p: string, folder: string | null) => ["room", p, "items", folder ?? "root"] as const,
  search: (p: string, q: string) => ["room", p, "search", q] as const,
  types: ["document-types"] as const,
  deletions: (p: string) => ["room", p, "deletions"] as const,
  people: (p: string) => ["room", p, "people"] as const,
  access: (p: string, id: string) => ["room", p, "access", id] as const,
};

export const useListing = (project: string, folder: string | null) =>
  useQuery({
    queryKey: roomKeys.items(project, folder),
    queryFn: () => api.get<Listing>(`${roomBase(project)}/items${folder ? `?parent=${folder}` : ""}`),
    placeholderData: (prev) => prev,
    retry: false,
  });

export const useRoomSearch = (project: string, q: string) =>
  useQuery({
    queryKey: roomKeys.search(project, q),
    queryFn: () => api.get<{ items: RoomItem[]; total: number }>(`${roomBase(project)}/search?q=${encodeURIComponent(q)}`),
    enabled: q.trim().length > 0,
    placeholderData: (prev) => prev,
  });

export const useDocumentTypes = (project: string) =>
  useQuery({
    queryKey: roomKeys.types,
    queryFn: () => api.get<{ id: string; name: string }[]>(`${roomBase(project)}/document-types`),
    staleTime: Infinity,
  });

export const useRoomPeople = (project: string, enabled = true) =>
  useQuery({
    queryKey: roomKeys.people(project),
    queryFn: () => api.get<Person[]>(`${roomBase(project)}/people`),
    enabled,
  });

export function formatBytes(n: number | null | undefined) {
  if (n === null || n === undefined) return "";
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 10 ? v.toFixed(0) : v.toFixed(1)} ${units[i]}`;
}

/** Downloads a server-generated file (xlsx exports) through the session. */
export async function downloadFile(path: string, fallbackName: string) {
  const res = await fetch(`/api/v1${path}`, { credentials: "same-origin" });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.message ?? "The download failed.");
  }
  const blob = await res.blob();
  const cd = res.headers.get("Content-Disposition") ?? "";
  const name = /filename="([^"]+)"/.exec(cd)?.[1] ?? fallbackName;
  triggerDownload(URL.createObjectURL(blob), name);
}

export function triggerDownload(href: string, name?: string) {
  const a = document.createElement("a");
  a.href = href;
  if (name) a.download = name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}
