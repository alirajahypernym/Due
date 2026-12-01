"use client";

import { ImageIcon, Loader2Icon, Trash2Icon, UploadIcon } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { prepareImage, uploadImage } from "@/lib/images";
import { cn } from "@/lib/utils";

/** Pick, upload and remove a display image (an organization logo, a project cover). */
export function ImagePicker({
  path, url, shape, fallback, onChanged, onRemove, disabled, label,
}: {
  path: string;
  url: string | null | undefined;
  shape: "logo" | "cover";
  fallback: React.ReactNode;
  onChanged: () => void;
  onRemove: () => Promise<unknown>;
  disabled?: boolean;
  label: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const pick = async (file: File) => {
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) { toast.error("Choose a PNG, JPEG or WebP image."); return; }
    setBusy(true);
    try {
      const blob = await prepareImage(file, shape === "cover" ? { width: 1200, height: 800 } : { width: 512 });
      await uploadImage(path, blob);
      onChanged();
      toast.success(`${label} updated`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The image couldn't be uploaded.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-4">
      <div className={cn("bg-muted relative flex shrink-0 items-center justify-center overflow-hidden border", shape === "cover" ? "aspect-[3/2] w-40 rounded-lg" : "size-16 rounded-xl")}>
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link from the bucket
          <img src={url} alt="" className={cn("size-full", shape === "cover" ? "object-cover" : "object-contain p-1.5")} />
        ) : fallback ?? <ImageIcon className="text-muted-foreground size-5" />}
        {busy && <span className="bg-background/70 absolute inset-0 flex items-center justify-center"><Loader2Icon className="size-4 animate-spin" /></span>}
      </div>
      {!disabled && (
        <div className="flex flex-col items-start gap-1.5">
          <div className="flex gap-1">
            <Button type="button" variant="outline" className="h-8 text-sm" disabled={busy} onClick={() => input.current?.click()}><UploadIcon data-icon="inline-start" /> {url ? "Replace" : "Upload"}</Button>
            {url && <Button type="button" variant="ghost" className="text-muted-foreground h-8 text-sm" disabled={busy} onClick={async () => { setBusy(true); try { await onRemove(); onChanged(); toast.success(`${label} removed`); } finally { setBusy(false); } }}><Trash2Icon data-icon="inline-start" /> Remove</Button>}
          </div>
          <p className="text-muted-foreground text-xs">{shape === "cover" ? "PNG, JPEG or WebP up to 5 MB. Cropped to 3:2." : "PNG, JPEG or WebP up to 5 MB. A square works best."}</p>
        </div>
      )}
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void pick(f); e.target.value = ""; }} />
    </div>
  );
}
