"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileSpreadsheetIcon, XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { FormAlert } from "@/components/form";
import { ChoiceSelect } from "@/components/nx/choice-select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { useSets } from "@/lib/knowledge";
import { useMe, useMembers } from "@/lib/queries";
import type { ProjectKind } from "@/lib/types";
import { formErrors } from "@/lib/use-form-error";

type Guided = Extract<ProjectKind, "SEND_QUESTIONNAIRE" | "ANSWER_QUESTIONS" | "SELF_ASSESSMENT">;
export const GUIDED: ProjectKind[] = ["SEND_QUESTIONNAIRE", "ANSWER_QUESTIONS", "SELF_ASSESSMENT"];

interface Row { id: string; name: string; note?: string }

/** The second half of "New project" for kinds that need more than a name. */
export function GuidedSetup({ kind, name, due, onBack, onDone }: { kind: Guided; name: string; due: string | null; onBack: () => void; onDone: () => void }) {
  const router = useRouter();
  const qc = useQueryClient();
  const { data: me } = useMe();
  const [vendors, setVendors] = useState<string[]>([]);
  const [sets, setSets] = useState<string[]>([]);
  const [templates, setTemplates] = useState<string[]>([]);
  const [docSets, setDocSets] = useState<string[]>([]);
  const [members, setMembers] = useState<Record<string, boolean>>({}); // user id -> manager
  const [description, setDescription] = useState("");
  const [requests, setRequests] = useState<{ question: string; details: string; priority: string }[]>([]);
  const [sheet, setSheet] = useState<string | null>(null);
  const [assessment, setAssessment] = useState("MODERN_SLAVERY");
  const [laws, setLaws] = useState<string[]>([]);
  const file = useRef<HTMLInputElement>(null);

  const vendorList = useQuery({ queryKey: ["vendors", ""], queryFn: () => api.get<{ id: string; name: string; email: string }[]>("/vendors"), enabled: kind === "SEND_QUESTIONNAIRE" });
  const qSets = useSets("questionnaire-sets", "");
  const dSets = useSets("document-sets", "");
  const lib = useQuery({ queryKey: ["library", "templates", "questionnaires"], queryFn: async () => (await api.get<{ id: string; name: string; kind: string; kind_label: string }[]>("/library/templates")).filter((t) => t.kind === "QUESTIONNAIRE" || t.kind === "RFI_LIST"), enabled: kind !== "SELF_ASSESSMENT" });
  const people = useMembers();
  const options = useQuery({ queryKey: ["guided-options"], queryFn: () => api.get<{ assessment_types: { value: string; label: string }[]; laws: { value: string; label: string }[] }>("/projects/guided/options"), enabled: kind === "SELF_ASSESSMENT" });

  const create = useMutation({
    mutationFn: () => api.post<{ project: { slug: string }; requests: number; invited: number }>("/projects/guided", {
      kind, name, due_date: due, description,
      members: Object.entries(members).map(([user_id, manager]) => ({ user_id, manager })),
      document_set_ids: docSets, vendor_ids: vendors, questionnaire_set_ids: sets, template_ids: templates,
      requests, assessment_type: assessment, applicable_laws: laws,
    }),
    meta: { silent: true },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      toast.success(r.requests ? `Project created with ${r.requests} request${r.requests === 1 ? "" : "s"}${r.invited ? `; ${r.invited} invited` : ""}` : "Project created");
      onDone();
      router.push(`/projects/${r.project.slug}${kind === "SELF_ASSESSMENT" ? "/data-room" : r.requests ? "/requests" : ""}`);
    },
  });
  const { fields, message } = formErrors(create.error);

  const readSheet = async (f: File) => {
    const fd = new FormData();
    fd.append("file", f);
    const csrf = decodeURIComponent(document.cookie.match(/(?:^|; )due_csrf=([^;]*)/)?.[1] ?? "");
    const res = await fetch("/api/v1/knowledge/questionnaire-sets/parse", { method: "POST", body: fd, credentials: "same-origin", headers: { "X-CSRFToken": csrf } });
    const body = await res.json();
    if (!res.ok) { toast.error(body.message ?? "We couldn't read that file."); return; }
    const h = (body.headers as string[]).map((x) => x.toLowerCase());
    const col = (...words: string[]) => h.findIndex((x) => words.some((w) => x.includes(w)));
    const qi = col("question", "request", "rfi"), di = col("detail", "description", "guidance"), pi = col("priority");
    const rows = (body.rows as string[][]).map((r) => ({ question: (r[qi >= 0 ? qi : 0] ?? "").trim(), details: di >= 0 ? r[di] ?? "" : "", priority: pi >= 0 ? r[pi] ?? "" : "" })).filter((r) => r.question);
    setRequests(rows);
    setSheet(f.name);
  };

  const toggle = (list: string[], set: (v: string[]) => void, id: string) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const questionCount = (qSets.data ?? []).filter((s) => sets.includes(s.id)).reduce((n, s) => n + (s.question_count ?? 0), 0) + templates.length + requests.length;
  const ready = kind === "SEND_QUESTIONNAIRE" ? vendors.length > 0 && sets.length + templates.length > 0 : kind === "SELF_ASSESSMENT" ? laws.length > 0 : true;
  const teamMates = (people.data?.members ?? []).filter((m) => m.user.id !== me?.id && m.role !== "CLIENT" && m.role !== "VENDOR");

  return (
    <div className="flex flex-col gap-5">
      <FormAlert message={message ?? fields.vendor_ids ?? fields.applicable_laws ?? fields.members} />
      <div className="flex max-h-[58vh] flex-col gap-5 overflow-y-auto pr-1">
        {kind === "SEND_QUESTIONNAIRE" && (
          <Pick title="Vendors to send it to" empty="No vendors yet. Add them under Organization → Vendors." loading={vendorList.isLoading}
            rows={(vendorList.data ?? []).map((v) => ({ id: v.id, name: v.name, note: v.email }))} picked={vendors} onToggle={(id) => toggle(vendors, setVendors, id)} />
        )}
        {kind === "ANSWER_QUESTIONS" && (
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">The questions you&apos;ve been asked</h3>
            {sheet ? (
              <div className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm"><FileSpreadsheetIcon className="text-muted-foreground size-4" /><span className="min-w-0 flex-1 truncate">{sheet}</span><span className="text-muted-foreground text-xs">{requests.length} questions</span><Button variant="ghost" size="icon-sm" aria-label="Remove the file" onClick={() => { setSheet(null); setRequests([]); }}><XIcon /></Button></div>
            ) : (
              <Button variant="outline" className="h-9 w-fit text-sm" onClick={() => file.current?.click()}><FileSpreadsheetIcon data-icon="inline-start" /> Upload a request list (.xlsx, .csv)</Button>
            )}
            <input ref={file} type="file" accept=".xlsx,.csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void readSheet(f); e.target.value = ""; }} />
            <label className="flex flex-col gap-1.5"><span className="text-muted-foreground text-xs">What the team needs to know</span><Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Acme's vendor due diligence questionnaire, due before contract renewal" className="min-h-14 text-sm md:text-sm" /></label>
          </section>
        )}
        {kind !== "SELF_ASSESSMENT" && (
          <>
            <Pick title={kind === "SEND_QUESTIONNAIRE" ? "Questionnaires to send" : "Questions from your library"} empty="No questionnaire sets in Knowledge yet." loading={qSets.isLoading}
              rows={(qSets.data ?? []).map((s) => ({ id: s.id, name: s.name, note: `${s.question_count ?? 0} questions` }))} picked={sets} onToggle={(id) => toggle(sets, setSets, id)} />
            <Pick title="Library templates" empty="No questionnaire templates in the library." loading={lib.isLoading}
              rows={(lib.data ?? []).map((t) => ({ id: t.id, name: t.name, note: t.kind_label }))} picked={templates} onToggle={(id) => toggle(templates, setTemplates, id)} />
          </>
        )}
        {kind === "SELF_ASSESSMENT" && (
          <section className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5 sm:w-64"><span className="text-sm font-medium">What you&apos;re assessing</span>
              <ChoiceSelect value={assessment} onValueChange={setAssessment} options={options.data?.assessment_types ?? [{ value: "MODERN_SLAVERY", label: "Modern slavery" }]} label="Assessment type" className="h-9 w-full" />
            </div>
            <Pick title="Laws that apply" empty="" loading={options.isLoading} rows={(options.data?.laws ?? []).map((l) => ({ id: l.value, name: l.label }))} picked={laws} onToggle={(id) => toggle(laws, setLaws, id)} />
            <p className="text-muted-foreground text-xs">After it&apos;s created, upload your policies and statements to the data room.</p>
          </section>
        )}
        <Pick title="Document sets to copy in" empty="No document sets in Knowledge yet." loading={dSets.isLoading}
          rows={(dSets.data ?? []).map((s) => ({ id: s.id, name: s.name, note: s.file_count != null ? `${s.file_count} files` : undefined }))} picked={docSets} onToggle={(id) => toggle(docSets, setDocSets, id)} />
        {kind !== "SEND_QUESTIONNAIRE" && teamMates.length > 0 && (
          <section className="flex flex-col gap-1.5">
            <h3 className="text-sm font-medium">Who works on it</h3>
            <ul className="flex flex-col">
              {teamMates.map((m) => {
                const on = m.user.id in members;
                return (
                  <li key={m.user.id} className="hover:bg-muted/50 flex items-center gap-3 rounded-md px-2 py-1.5 text-sm">
                    <Checkbox aria-label={m.user.name} checked={on} onCheckedChange={() => setMembers((all) => { const n = { ...all }; if (on) delete n[m.user.id]; else n[m.user.id] = false; return n; })} />
                    <span className="min-w-0 flex-1 truncate">{m.user.name}</span>
                    {on && <ChoiceSelect size="compact" value={members[m.user.id] ? "manager" : "member"} onValueChange={(v) => setMembers((all) => ({ ...all, [m.user.id]: v === "manager" }))} options={[{ value: "member", label: "Contributor" }, { value: "manager", label: "Manager" }]} label={`Role of ${m.user.name}`} className="w-32" />}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4">
        {questionCount > 0 && kind !== "SELF_ASSESSMENT" && <span className="text-muted-foreground mr-auto text-xs">{kind === "SEND_QUESTIONNAIRE" ? `To ${vendors.length} vendor${vendors.length === 1 ? "" : "s"}` : `${requests.length} uploaded question${requests.length === 1 ? "" : "s"}`}</span>}
        <Button variant="ghost" className="h-8" onClick={onBack} disabled={create.isPending}>Back</Button>
        <Button className="h-8" disabled={!ready || create.isPending} onClick={() => create.mutate()}>{kind === "SEND_QUESTIONNAIRE" ? "Create and send" : "Create project"}</Button>
      </div>
    </div>
  );
}

function Pick({ title, rows, picked, onToggle, empty, loading }: { title: string; rows: Row[]; picked: string[]; onToggle: (id: string) => void; empty: string; loading: boolean }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="text-sm font-medium">{title}</h3>
      {loading ? <Skeleton className="h-14 w-full" /> : !rows.length ? <p className="text-muted-foreground text-sm">{empty}</p> : (
        <ul className="flex max-h-44 flex-col overflow-y-auto">
          {rows.map((r) => (
            <li key={r.id}><label className="hover:bg-muted/50 flex items-center gap-3 rounded-md px-2 py-1.5 text-sm"><Checkbox aria-label={r.name} checked={picked.includes(r.id)} onCheckedChange={() => onToggle(r.id)} /><span className="min-w-0 flex-1 truncate">{r.name}</span>{r.note && <span className="text-muted-foreground shrink-0 text-xs">{r.note}</span>}</label></li>
          ))}
        </ul>
      )}
    </section>
  );
}
