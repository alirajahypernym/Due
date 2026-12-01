import { api } from "./api";

/** Scale (and for covers, centre-crop) an image in the browser before upload, so a
 *  12 MB phone photo goes up as a ~200 KB WebP. */
export async function prepareImage(file: File, opts: { width: number; height?: number }): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const { width: tw, height: th } = opts;
  let sx = 0, sy = 0, sw = bitmap.width, sh = bitmap.height, dw: number, dh: number;
  if (th) {
    const want = tw / th;
    if (sw / sh > want) { const w = sh * want; sx = (sw - w) / 2; sw = w; } else { const h = sw / want; sy = (sh - h) / 2; sh = h; }
    dw = tw; dh = th;
  } else {
    const scale = Math.min(1, tw / Math.max(sw, sh));
    dw = Math.round(sw * scale); dh = Math.round(sh * scale);
  }
  const canvas = document.createElement("canvas");
  canvas.width = dw; canvas.height = dh;
  canvas.getContext("2d")!.drawImage(bitmap, sx, sy, sw, sh, 0, 0, dw, dh);
  bitmap.close();
  return await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The image couldn't be prepared."))), "image/webp", 0.86));
}

/** Upload through the API's start/finish pair at `path` (POST for a link, PUT {key}). */
export async function uploadImage<T>(path: string, blob: Blob): Promise<T> {
  const type = blob.type || "image/webp";
  const start = await api.post<{ key: string; upload: { url: string; headers: Record<string, string> } }>(path, { content_type: type, size: blob.size });
  const put = await fetch(start.upload.url, { method: "PUT", body: blob, headers: start.upload.headers });
  if (!put.ok) throw new Error("The upload didn't go through. Try again.");
  return api.put<T>(path, { key: start.key });
}
