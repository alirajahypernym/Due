"use client";

import { useQueryClient } from "@tanstack/react-query";
import { CheckIcon, ChevronDownIcon, RotateCcwIcon, XIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { createContext, type ReactNode, useCallback, useContext, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ApiError, api } from "@/lib/api";
import { type RoomItem, formatBytes, roomBase, roomKeys } from "@/lib/dataroom";
import { cn } from "@/lib/utils";

import { FileGlyph } from "./file-glyph";
import { type LocalFolder, type LocalUpload, treeOf } from "./folder-upload";

type Status = "waiting" | "uploading" | "finishing" | "done" | "failed";
type Job = {
  id: string;
  project: string;
  file: File;
  parentId: string | null;
  placeholderId?: string;
  progress: number;
  status: Status;
  error?: string;
};

type Ctx = {
  addFiles: (project: string, parentId: string | null, files: File[]) => void;
  addUpload: (project: string, parentId: string | null, upload: LocalUpload) => Promise<void>;
  fillPlaceholder: (project: string, placeholder: RoomItem, file: File) => void;
};

const UploadCtx = createContext<Ctx | null>(null);
export const useUploads = () => {
  const c = useContext(UploadCtx);
  if (!c) throw new Error("UploadProvider missing");
  return c;
};

const CONCURRENCY = 3;
let seq = 0;

/** Uploads straight to storage with a presigned PUT (XHR for progress), then
 * tells the API the file arrived. Three at a time; failures can be retried. */
export function UploadProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [open, setOpen] = useState(true);
  const running = useRef(0);
  const queue = useRef<Job[]>([]);

  const patch = useCallback((id: string, p: Partial<Job>) => {
    setJobs((all) => all.map((j) => (j.id === id ? { ...j, ...p } : j)));
  }, []);

  const runOne = useCallback(
    async (job: Job) => {
      running.current++;
      patch(job.id, { status: "uploading", progress: 0, error: undefined });
      try {
        const start = await api.post<{ upload_id: string; url: string; headers: Record<string, string> }>(
          `${roomBase(job.project)}/uploads`,
          {
            parent_id: job.parentId,
            placeholder_id: job.placeholderId ?? null,
            name: job.file.name,
            content_type: job.file.type || "application/octet-stream",
            size: job.file.size,
          },
        );
        await new Promise<void>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open("PUT", start.url);
          Object.entries(start.headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));
          xhr.upload.onprogress = (e) => e.lengthComputable && patch(job.id, { progress: e.loaded / e.total });
          xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error("The storage refused the file.")));
          xhr.onerror = () => reject(new Error("The upload was interrupted."));
          xhr.send(job.file);
        });
        patch(job.id, { status: "finishing", progress: 1 });
        await api.post(`${roomBase(job.project)}/uploads/${start.upload_id}/complete`);
        patch(job.id, { status: "done" });
        qc.invalidateQueries({ queryKey: roomKeys.all(job.project) });
      } catch (e) {
        patch(job.id, { status: "failed", error: e instanceof ApiError || e instanceof Error ? e.message : "Upload failed" });
      } finally {
        running.current--;
        pump();
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [patch, qc],
  );

  const pump = useCallback(() => {
    while (running.current < CONCURRENCY && queue.current.length) {
      const next = queue.current.shift()!;
      void runOne(next);
    }
  }, [runOne]);

  const enqueue = useCallback(
    (items: Omit<Job, "id" | "progress" | "status">[]) => {
      const made = items.map((i) => ({ ...i, id: `u${++seq}`, progress: 0, status: "waiting" as Status }));
      setJobs((all) => [...all.filter((j) => j.status !== "done"), ...made]);
      queue.current.push(...made);
      setOpen(true);
      pump();
    },
    [pump],
  );

  const addFiles = useCallback(
    (project: string, parentId: string | null, files: File[]) =>
      enqueue(files.map((file) => ({ project, file, parentId }))),
    [enqueue],
  );

  const addUpload = useCallback(
    async (project: string, parentId: string | null, upload: LocalUpload) => {
      const items: Omit<Job, "id" | "progress" | "status">[] = upload.files.map((file) => ({ project, file, parentId }));
      if (upload.folders.length) {
        try {
          const res = await api.post<{ folders: { id: string; name: string; folders: unknown[] }[] }>(
            `${roomBase(project)}/folder-trees`,
            { parent_id: parentId, folders: treeOf(upload.folders) },
          );
          type Made = { id: string; name: string; folders: Made[] };
          const walk = (local: LocalFolder[], made: Made[]) =>
            local.forEach((lf, i) => {
              const m = made[i];
              lf.files.forEach((file) => items.push({ project, file, parentId: m.id }));
              walk(lf.folders, m.folders);
            });
          walk(upload.folders, res.folders as Made[]);
          qc.invalidateQueries({ queryKey: roomKeys.all(project) });
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "The folders couldn't be created.");
          return;
        }
      }
      if (items.length) enqueue(items);
    },
    [enqueue, qc],
  );

  const fillPlaceholder = useCallback(
    (project: string, placeholder: RoomItem, file: File) =>
      enqueue([{ project, file, parentId: placeholder.parent_id, placeholderId: placeholder.id }]),
    [enqueue],
  );

  const value = useMemo(() => ({ addFiles, addUpload, fillPlaceholder }), [addFiles, addUpload, fillPlaceholder]);
  const active = jobs.filter((j) => j.status !== "done").length;
  const done = jobs.filter((j) => j.status === "done").length;
  const overall = jobs.length ? jobs.reduce((s, j) => s + (j.status === "done" ? 1 : j.progress), 0) / jobs.length : 0;

  return (
    <UploadCtx.Provider value={value}>
      {children}
      <AnimatePresence>
        {jobs.length > 0 && (
          <motion.section
            aria-label="Uploads"
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ duration: 0.25, ease: [0.23, 1, 0.32, 1] }}
            className="bg-popover fixed right-4 bottom-4 z-40 w-[22rem] overflow-hidden rounded-xl border shadow-[0_20px_44px_-18px_oklch(0.2_0.05_265/0.35)]"
          >
            <header className="flex items-center gap-2 border-b px-3 py-2.5">
              <span className="text-sm font-medium">
                {active ? `Uploading ${active} file${active === 1 ? "" : "s"}` : `${done} uploaded`}
              </span>
              <span className="text-muted-foreground ml-auto text-xs tabular-nums">{Math.round(overall * 100)}%</span>
              <Button variant="ghost" size="icon-sm" aria-label={open ? "Collapse" : "Expand"} onClick={() => setOpen((o) => !o)}>
                <ChevronDownIcon className={cn("transition-transform duration-200", !open && "rotate-180")} />
              </Button>
              {!active && (
                <Button variant="ghost" size="icon-sm" aria-label="Close uploads" onClick={() => setJobs([])}>
                  <XIcon />
                </Button>
              )}
            </header>
            <div className="bg-muted h-0.5">
              <div className="bg-primary h-full transition-[width] duration-300 ease-out" style={{ width: `${overall * 100}%` }} />
            </div>
            <AnimatePresence initial={false}>
              {open && (
                <motion.ul
                  initial={{ height: 0 }}
                  animate={{ height: "auto" }}
                  exit={{ height: 0 }}
                  transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
                  className="max-h-72 overflow-y-auto"
                >
                  {jobs.map((j) => (
                    <li key={j.id} className="flex items-center gap-2.5 px-3 py-2">
                      <FileGlyph name={j.file.name} contentType={j.file.type || null} className="size-4 shrink-0" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{j.file.name}</span>
                        <span className={cn("block truncate text-xs", j.status === "failed" ? "text-destructive" : "text-muted-foreground")}>
                          {j.status === "failed"
                            ? j.error
                            : j.status === "done"
                              ? formatBytes(j.file.size)
                              : j.status === "waiting"
                                ? "Waiting…"
                                : j.status === "finishing"
                                  ? "Finishing…"
                                  : `${formatBytes(j.file.size * j.progress)} of ${formatBytes(j.file.size)}`}
                        </span>
                      </span>
                      {j.status === "done" ? (
                        <CheckIcon className="text-success size-4" />
                      ) : j.status === "failed" ? (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Retry ${j.file.name}`}
                          onClick={() => {
                            patch(j.id, { status: "waiting" });
                            queue.current.push({ ...j, status: "waiting" });
                            pump();
                          }}
                        >
                          <RotateCcwIcon />
                        </Button>
                      ) : (
                        <svg width="16" height="16" viewBox="0 0 16 16" className="text-primary -rotate-90" aria-hidden>
                          <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" opacity=".15" />
                          <circle
                            cx="8"
                            cy="8"
                            r="6.5"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeDasharray={40.84}
                            strokeDashoffset={40.84 * (1 - j.progress)}
                            className="transition-[stroke-dashoffset] duration-300"
                          />
                        </svg>
                      )}
                    </li>
                  ))}
                </motion.ul>
              )}
            </AnimatePresence>
          </motion.section>
        )}
      </AnimatePresence>
    </UploadCtx.Provider>
  );
}
