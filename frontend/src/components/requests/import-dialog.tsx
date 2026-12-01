"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FileSpreadsheetIcon, UploadIcon } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { FormAlert, SubmitButton } from "@/components/form";
import { ChoiceSelect } from "@/components/nx/choice-select";
import { DialogCancel } from "@/components/nx/dialog-cancel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { ApiError, api } from "@/lib/api";
import { rfiBase } from "@/lib/rfi";
import { cn } from "@/lib/utils";

const FIELDS = [
  { key: "question", label: "Request", required: true, words: ["request", "question", "rfi", "information"] },
  { key: "details", label: "Details", words: ["detail", "description", "context"] },
  { key: "assessment_criteria", label: "Assessment criteria", words: ["criteria", "assessment"] },
  { key: "priority", label: "Priority", words: ["priority", "urgency"] },
  { key: "category", label: "Category", words: ["category", "categories", "topic"] },
] as const;

type Sheet = { headers: string[]; rows: string[][] };

async function parse(project: string, file: File): Promise<Sheet> {
  const fd = new FormData();
  fd.append("file", file);
  const csrf = decodeURIComponent(document.cookie.match(/(?:^|; )due_csrf=([^;]*)/)?.[1] ?? "");
  const res = await fetch(`/api/v1${rfiBase(project)}/imports/parse`, { method: "POST", body: fd, credentials: "same-origin", headers: { "X-CSRFToken": csrf } });
  const body = await res.json();
  if (!res.ok) throw new ApiError(res.status, body.code, body.message, body.fields ?? {});
  return body;
}

export function ImportDialog({ project, open, onOpenChange }: { project: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [map, setMap] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reset = () => { setStep(0); setFile(null); setSheet(null); setMap({}); setProblem(null); };

  const read = async (f: File) => {
    setProblem(null);
    setBusy(true);
    try {
      const s = await parse(project, f);
      setFile(f);
      setSheet(s);
      const guess: Record<string, string> = {};
      FIELDS.forEach((fl) => {
        const i = s.headers.findIndex((h) => fl.words.some((w) => h.toLowerCase().includes(w)));
        if (i >= 0) guess[fl.key] = String(i);
      });
      setMap(guess);
    } catch (e) {
      setFile(null);
      setSheet(null);
      setProblem(e instanceof Error ? e.message : "We couldn't read that file.");
    } finally {
      setBusy(false);
    }
  };

  const rows = useMemo(
    () => (sheet?.rows ?? []).map((r) => Object.fromEntries(FIELDS.map((f) => [f.key, map[f.key] !== undefined && map[f.key] !== "" ? (r[+map[f.key]] ?? "") : ""]))),
    [sheet, map],
  );
  const blanks = rows.filter((r) => !String(r.question).trim()).length;
  const run = useMutation({
    mutationFn: () => api.post<{ created: number; skipped: number }>(`${rfiBase(project)}/imports`, { rows }),
    meta: { silent: true },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["rfis", project] });
      toast.success(`Imported ${r.created} request${r.created === 1 ? "" : "s"}`, { description: r.skipped ? `${r.skipped} empty row${r.skipped === 1 ? " was" : "s were"} skipped.` : undefined });
      onOpenChange(false);
      reset();
    },
  });

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) reset(); }}>
      <DialogContent className="gap-5 sm:max-w-2xl">
        <DialogHeader className="gap-1">
          <DialogTitle className="text-lg">Import requests from a spreadsheet</DialogTitle>
          <DialogDescription className="text-sm">One row per request. Map the columns, check the preview, then import.</DialogDescription>
        </DialogHeader>
        {step === 0 && (
          <>
            <button type="button" onClick={() => input.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) void read(f); }} className="hover:border-foreground/30 hover:bg-muted/40 flex flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-10 text-center transition-colors">
              {busy ? <Spinner className="size-5" /> : file ? <FileSpreadsheetIcon className="size-6 text-emerald-600" /> : <UploadIcon className="text-muted-foreground size-6" />}
              <span className="text-sm font-medium">{file ? file.name : "Drop an .xlsx or .csv file, or browse"}</span>
              <span className="text-muted-foreground text-xs">{sheet ? `${sheet.rows.length} rows` : "Columns for request, details, criteria, priority and category"}</span>
            </button>
            <input ref={input} type="file" accept=".xlsx,.csv" hidden onChange={(e) => e.target.files?.[0] && read(e.target.files[0])} />
            <FormAlert message={problem} />
          </>
        )}
        {step === 1 && sheet && (
          <div className="grid gap-3 sm:grid-cols-2">
            {FIELDS.map((fl) => (
              <div key={fl.key} className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">{fl.label}{"required" in fl && fl.required ? "" : <span className="text-muted-foreground font-normal"> · optional</span>}</span>
                <ChoiceSelect value={map[fl.key] ?? ""} onValueChange={(v) => setMap({ ...map, [fl.key]: v })} options={[{ value: "", label: "Not in this file" }, ...sheet.headers.map((h, i) => ({ value: String(i), label: h || `Column ${i + 1}` }))]} label={fl.label} className="h-9 w-full" />
              </div>
            ))}
            <p className="text-muted-foreground text-xs sm:col-span-2">Priority accepts High, Medium or Low. Categories must match existing names; separate several with a semicolon.</p>
          </div>
        )}
        {step === 2 && (
          <>
            <FormAlert message={run.error?.message} />
            <p className="text-muted-foreground text-sm">{rows.length - blanks} requests will be created.{blanks > 0 && ` ${blanks} row${blanks === 1 ? " has" : "s have"} no request and will be skipped.`}</p>
            <div className="max-h-72 overflow-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-muted-foreground sticky top-0 text-left text-xs"><tr>{FIELDS.map((f) => <th key={f.key} className="px-3 py-2 font-normal">{f.label}</th>)}</tr></thead>
                <tbody>
                  {rows.slice(0, 100).map((r, i) => (
                    <tr key={i} className={cn("border-t", !String(r.question).trim() && "text-muted-foreground line-through")}>
                      {FIELDS.map((f) => <td key={f.key} className="max-w-56 truncate px-3 py-1.5">{String(r[f.key] ?? "")}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {/* QA C9: the actions stay in a normal footer, always visible. */}
        <DialogFooter className="items-center">
          {step > 0 ? <Button variant="ghost" className="h-7 px-2.5 text-sm" onClick={() => setStep(step - 1)}>Back</Button> : <DialogCancel />}
          {step < 2 ? (
            <Button className="h-8 px-3 text-sm" disabled={!sheet || (step === 1 && !map.question)} onClick={() => setStep(step + 1)}>Continue</Button>
          ) : (
            <SubmitButton type="button" className="h-8" pending={run.isPending} disabled={rows.length - blanks === 0} onClick={() => run.mutate()}>Import {rows.length - blanks}</SubmitButton>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
