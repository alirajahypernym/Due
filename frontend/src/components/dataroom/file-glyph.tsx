import { createElement } from "react";
import { cn } from "@/lib/utils";
import {
  FileArchiveIcon,
  FileChartPieIcon,
  FileCodeIcon,
  FileIcon,
  FileImageIcon,
  FileMusicIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  FileTypeIcon,
  FileVideoCameraIcon,
  MailIcon,
  type LucideIcon,
} from "lucide-react";

/** The kinds of file that get their own icon; anything else is "other". */
type FileKind =
  | "pdf"
  | "document"
  | "spreadsheet"
  | "presentation"
  | "image"
  | "video"
  | "audio"
  | "archive"
  | "email"
  | "code"
  | "other";

const ICONS: Record<FileKind, LucideIcon> = {
  pdf: FileTextIcon,
  document: FileTypeIcon,
  spreadsheet: FileSpreadsheetIcon,
  presentation: FileChartPieIcon,
  image: FileImageIcon,
  video: FileVideoCameraIcon,
  audio: FileMusicIcon,
  archive: FileArchiveIcon,
  email: MailIcon,
  code: FileCodeIcon,
  other: FileIcon,
};

/**
 * Each kind's colour, as people know it from the apps that make the files
 * (red PDF, blue Word, green Excel, orange PowerPoint), darker in light
 * mode for contrast. "other" has none and keeps the caller's grey.
 */
const TONES: Record<FileKind, string> = {
  pdf: "text-red-600 dark:text-red-400",
  document: "text-blue-600 dark:text-blue-400",
  spreadsheet: "text-emerald-600 dark:text-emerald-400",
  presentation: "text-orange-600 dark:text-orange-400",
  image: "text-violet-600 dark:text-violet-400",
  video: "text-pink-600 dark:text-pink-400",
  audio: "text-teal-600 dark:text-teal-400",
  archive: "text-amber-600 dark:text-amber-400",
  email: "text-sky-600 dark:text-sky-400",
  code: "text-slate-500 dark:text-slate-400",
  other: "",
};

/** Each kind by the extensions that name it, in lower case. */
const EXTENSIONS: Partial<Record<FileKind, readonly string[]>> = {
  pdf: ["pdf"],
  document: [
    "doc",
    "docx",
    "docm",
    "dot",
    "dotx",
    "dotm",
    "odt",
    "rtf",
    "pages",
    "txt",
    "md",
  ],
  spreadsheet: [
    "xls",
    "xlsx",
    "xlsm",
    "xlsb",
    "xlt",
    "xltx",
    "csv",
    "tsv",
    "ods",
    "numbers",
  ],
  presentation: [
    "ppt",
    "pptx",
    "pptm",
    "pps",
    "ppsx",
    "pot",
    "potx",
    "odp",
    "key",
  ],
  image: [
    "png",
    "jpg",
    "jpeg",
    "jpe",
    "gif",
    "webp",
    "bmp",
    "tif",
    "tiff",
    "heic",
    "heif",
    "svg",
  ],
  video: ["mp4", "mov", "m4v", "avi", "mkv", "webm", "wmv"],
  audio: ["mp3", "m4a", "wav", "aac", "ogg", "flac", "wma"],
  archive: ["zip", "rar", "7z", "tar", "gz", "tgz", "bz2", "xz"],
  email: ["msg", "eml"],
  code: ["json", "xml", "html", "htm", "yaml", "yml"],
};

/** The kind of a stored media type, or null when it says nothing useful. */
function kindOfType(contentType: string | null): FileKind | null {
  const type = (contentType ?? "").split(";")[0].trim().toLowerCase();
  if (!type || type === "application/octet-stream") return null;
  if (type === "application/pdf") return "pdf";
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("video/")) return "video";
  if (type.startsWith("audio/")) return "audio";
  if (type === "message/rfc822" || type === "application/vnd.ms-outlook") {
    return "email";
  }
  if (
    type === "text/csv" ||
    type === "text/tab-separated-values" ||
    type.includes("spreadsheet") ||
    type.includes("ms-excel")
  ) {
    return "spreadsheet";
  }
  if (type.includes("presentation") || type.includes("ms-powerpoint")) {
    return "presentation";
  }
  if (
    type === "application/msword" ||
    type.includes("wordprocessingml") ||
    type === "application/vnd.oasis.opendocument.text" ||
    type.endsWith("/rtf") ||
    type === "text/plain" ||
    type === "text/markdown"
  ) {
    return "document";
  }
  if (
    /zip|x-7z|x-rar|vnd\.rar|x-tar|gzip|x-bzip/.test(type) ||
    type === "application/x-xz"
  ) {
    return "archive";
  }
  if (/json|xml|html|yaml/.test(type)) return "code";
  return null;
}

/** The kind of a name's extension, or "other". */
function kindOfName(name: string): FileKind {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return "other";
  const extension = name.slice(dot + 1).toLowerCase();
  for (const [kind, extensions] of Object.entries(EXTENSIONS)) {
    if (extensions.includes(extension)) return kind as FileKind;
  }
  return "other";
}

/**
 * The icon of a file: one per kind people tell apart in a data room (PDF,
 * word processing and text, spreadsheet, presentation, image, video,
 * audio, archive, email, code and data), and a plain file for anything
 * else. Judged by the stored media type, or by the name's extension when
 * the type is missing or generic; only a hint for the eye, never a reason
 * to treat the file differently. Each kind has its colour (`TONES`), one
 * of DESIGN.md's exceptions to colour having one meaning; anything else
 * keeps the colour `className` gives. Decorative: hidden from assistive
 * technology.
 */
export function FileGlyph({
  name,
  contentType,
  className,
}: {
  name: string;
  contentType: string | null;
  className?: string;
}) {
  const kind = kindOfType(contentType) ?? kindOfName(name);
  return createElement(ICONS[kind], {
    "aria-hidden": true,
    // The kind's colour after the caller's classes, so it wins over a grey.
    className: cn(className, TONES[kind]),
  });
}
