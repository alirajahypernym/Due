"use client";

import { useCallback } from "react";
import { toast } from "sonner";

import { ApiError, api } from "@/lib/api";
import { type ZipJob, formatBytes, roomBase, triggerDownload } from "@/lib/dataroom";

/** Starts a zip of the picked items and follows it until it's ready, then
 * downloads every part. Progress lives in one toast. */
export function useZipDownload(project: string) {
  return useCallback(
    async (itemIds: string[]) => {
      const id = toast.loading("Preparing your zip…", { description: "Large folders can take a minute." });
      try {
        let job = await api.post<ZipJob>(`${roomBase(project)}/downloads`, { item_ids: itemIds });
        toast.loading(`Zipping ${job.file_count} file${job.file_count === 1 ? "" : "s"}…`, { id, description: formatBytes(job.total_size) });
        const started = Date.now();
        while (job.status === "queued" || job.status === "processing") {
          await new Promise((r) => setTimeout(r, 1500));
          job = await api.get<ZipJob>(`${roomBase(project)}/downloads/${job.id}`);
          if (Date.now() - started > 30 * 60_000) break;
        }
        if (job.status !== "ready") throw new Error("The zip couldn't be built. Try again.");
        job.parts.forEach((p, i) => setTimeout(() => triggerDownload(p.url), i * 400));
        toast.success("Your zip is downloading", { id, description: `${job.file_count} files · ${formatBytes(job.total_size)}` });
      } catch (e) {
        toast.error(e instanceof ApiError || e instanceof Error ? e.message : "The download failed.", { id, description: undefined });
      }
    },
    [project],
  );
}
