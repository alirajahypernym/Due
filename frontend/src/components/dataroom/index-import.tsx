"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FileSpreadsheetIcon, FolderIcon, UploadIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { FormAlert, SubmitButton } from "@/components/form";
import { ChoiceSelect } from "@/components/nx/choice-select";
import { DialogCancel } from "@/components/nx/dialog-cancel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { ApiError, api } from "@/lib/api";
import { roomBase, roomKeys } from "@/lib/dataroom";
import { cn } from "@/lib/utils";

type Parsed = { headers: string[]; rows: string[][] };
const STEPS = ["Upload index", "Map columns", "Review"];

function guess(headers: string[], words: string[]) {
  const i = headers.findIndex((h) => words.some((w) => h.toLowerCase().includes(w)));
  return i >= 0 ? String(i) : "";
}

async function parse(project: string, file: File): Promise<Parsed> {
  const fd = new FormData();
  fd.append("file", file);
  const csrf = decodeURIComponent(document.cookie.match(/(?:^|; )due_csrf=([^;]*)/)?.[1] ?? "");
  const res = await fetch(`/api/v1${roomBase(project)}/index-imports/parse`, {
    method: "POST",
    body: fd,
    credentials: "same-origin",
    headers: { "X-CSRFToken": csrf },
  });
  const body = await res.json();
  if (!res.ok) throw new ApiError(res.status, body.code, body.message, body.fields ?? {});
  return body;
}

/** Import a VDR index: the spreadsheet becomes folders and placeholders. Rows
 * nest by their index numbers (1, 1.1, 1.1.2). Nothing is created until Review. */
export function IndexImportDialog({
  project,
  parentId,
  open,
  onOpenChange,
}: {
  project: string;
  parentId: string | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [sheet, setSheet] = useState<Parsed | null>(null);
  const [cols, setCols] = useState({ index: "", name: "" });
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);

  const reset = () => {
    setStep(0);
    setFile(null);
    setSheet(null);
    setProblem(null);
  };

  const read = async (f: File) => {
    setProblem(null);
    setBusy(true);
    try {
      const s = await parse(project, f);
      setFile(f);
      setSheet(s);
      setCols({ index: guess(s.headers, ["index", "ref", "no", "#", "number"]), name: guess(s.headers, ["name", "title", "document", "description"]) });
    } catch (e) {
      setFile(null);
      setSheet(null);
      setProblem(e instanceof Error ? e.message : "We couldn't read that file.");
    } finally {
      setBusy(false);
    }
  };

  const rows = useMemo(() => {
    if (!sheet || cols.name === "") return [];
    return sheet.rows
      .map((r) => ({ index: cols.index === "" ? "" : r[+cols.index] ?? "", name: r[+cols.name] ?? "" }))
      .filter((r) => r.name.trim());
  }, [sheet, cols]);
  const skipped = (sheet?.rows.length ?? 0) - rows.length;
  const parents = useMemo(() => new Set(rows.map((r) => r.index.split(".").slice(0, -1).join(".")).filter(Boolean)), [rows]);

  const run = useMutation({
    mutationFn: () => api.post<{ created: number }>(`${roomBase(project)}/index-imports`, { parent_id: parentId, rows }),
    meta: { silent: true },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: roomKeys.all(project) });
      toast.success(`Imported ${r.created} folders and placeholders`);
      onOpenChange(false);
      reset();
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) reset();
      }}
    >
      <DialogContent className="gap-5 sm:max-w-2xl">
        <DialogHeader className="gap-1">
          <DialogTitle className="text-lg">Import a data room index</DialogTitle>
          <DialogDescription className="text-sm">Upload a spreadsheet, map its columns, then review before anything is created.</DialogDescription>
        </DialogHeader>
        <ol className="flex items-center gap-3 text-xs">
          {STEPS.map((s, i) => (
            <li key={s} className={cn("flex items-center gap-2", i <= step ? "text-foreground" : "text-muted-foreground")}>
              <span className={cn("grid size-5 place-items-center rounded-full border text-[0.65rem]", i < step && "bg-primary border-primary text-primary-foreground", i === step && "border-primary text-primary-text")}>{i + 1}</span>
              {s}
              {i < STEPS.length - 1 && <span className="bg-border ml-1 h-px w-6" />}
            </li>
          ))}
        </ol>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={step}
            initial={{ opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -10 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            className="flex min-w-0 flex-col gap-4"
          >
            {step === 0 && (
              <>
                <button
                  type="button"
                  onClick={() => input.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDrag(true);
                  }}
                  onDragLeave={() => setDrag(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDrag(false);
                    const f = e.dataTransfer.files[0];
                    if (f) void read(f);
                  }}
                  className={cn(
                    "flex flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-10 text-center transition-colors duration-150",
                    drag ? "border-primary bg-primary/5" : "hover:border-foreground/30 hover:bg-muted/40",
                  )}
                >
                  {busy ? <Spinner className="size-5" /> : file ? <FileSpreadsheetIcon className="size-6 text-emerald-600" /> : <UploadIcon className="text-muted-foreground size-6" />}
                  <span className="text-sm font-medium">{file ? file.name : "Drop an .xlsx or .csv file, or browse"}</span>
                  <span className="text-muted-foreground text-xs">
                    {sheet ? `${sheet.rows.length} rows, ${sheet.headers.length} columns` : "One row per folder or document, with an index like 1.2.3"}
                  </span>
                </button>
                <input ref={input} type="file" accept=".xlsx,.csv" hidden onChange={(e) => e.target.files?.[0] && read(e.target.files[0])} />
                <FormAlert message={problem} />
              </>
            )}
            {step === 1 && sheet && (
              <div className="grid gap-4 sm:grid-cols-2">
                {(["index", "name"] as const).map((k) => (
                  <div key={k} className="flex flex-col gap-1.5">
                    <span className="text-sm font-medium">{k === "index" ? "Index column" : "Name column"}</span>
                    <ChoiceSelect
                      value={cols[k]}
                      onValueChange={(v) => setCols({ ...cols, [k]: v })}
                      options={[...(k === "index" ? [{ value: "", label: "No index (all at the top)" }] : []), ...sheet.headers.map((h, i) => ({ value: String(i), label: h || `Column ${i + 1}` }))]}
                      label={k}
                      className="h-9 w-full"
                    />
                    <span className="text-muted-foreground text-xs">
                      {k === "index" ? "Numbers like 1, 1.1, 1.1.2 decide what nests inside what." : "What each folder or document is called."}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {step === 2 && (
              <>
                <FormAlert message={run.error?.message} />
                <p className="text-muted-foreground text-sm">
                  {rows.length} rows: {rows.filter((r) => parents.has(r.index)).length} folders and {rows.filter((r) => !parents.has(r.index)).length} placeholders.
                  {skipped > 0 && ` ${skipped} rows without a name are skipped.`}
                </p>
                <ul className="max-h-72 overflow-y-auto rounded-lg border py-1 text-sm">
                  {rows.slice(0, 300).map((r, i) => {
                    const depth = r.index ? r.index.split(".").length - 1 : 0;
                    const isFolder = parents.has(r.index);
                    return (
                      <li key={i} className="flex items-center gap-2 py-1 pr-3" style={{ paddingLeft: `${12 + depth * 18}px` }}>
                        {isFolder ? <FolderIcon className="text-muted-foreground size-3.5 shrink-0" /> : <span className="border-foreground/30 size-3.5 shrink-0 rounded-[3px] border border-dashed" />}
                        <span className="text-muted-foreground w-12 shrink-0 text-xs tabular-nums">{r.index}</span>
                        <span className="truncate">{r.name}</span>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </motion.div>
        </AnimatePresence>

        <DialogFooter className="items-center">
          {step > 0 ? (
            <Button variant="ghost" className="h-7 px-2.5 text-sm" onClick={() => setStep(step - 1)}>
              Back
            </Button>
          ) : (
            <DialogCancel />
          )}
          {step < 2 ? (
            <Button className="h-8 px-3 text-sm" disabled={!sheet || (step === 1 && cols.name === "")} onClick={() => setStep(step + 1)}>
              Continue
            </Button>
          ) : (
            <SubmitButton type="button" className="h-8" pending={run.isPending} disabled={!rows.length} onClick={() => run.mutate()}>
              Import {rows.length} rows
            </SubmitButton>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
