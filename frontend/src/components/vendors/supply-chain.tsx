"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheckIcon, FileSpreadsheetIcon, PencilIcon, PlusIcon, SendIcon, Trash2Icon, UsersIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { DatePicker } from "@/components/date-picker";
import { FormAlert, SubmitButton, TextField } from "@/components/form";
import { ChoiceSelect } from "@/components/nx/choice-select";
import { ConfirmDialog } from "@/components/nx/confirm-dialog";
import { DialogCancel } from "@/components/nx/dialog-cancel";
import { EmptyState } from "@/components/nx/empty-state";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, api } from "@/lib/api";
import { toCalendarDate } from "@/lib/calendar-date";
import { useSets } from "@/lib/knowledge";
import { formErrors } from "@/lib/use-form-error";
import { cn } from "@/lib/utils";

export type Certificate = "ISO_9001" | "ISO_14001" | "OHSAS_18001";
export interface Supplier {
  id: string; parent_id: string | null; vendor_id: string; name: string; email: string; address: string; category: string; goods: string;
  workforce_size: number | null; certificates: Certificate[]; children_ids: string[];
}
interface Chain { vendor: { id: string; name: string; email: string }; suppliers: Supplier[]; certificates: { value: Certificate; label: string }[] }

const CERT_LABEL: Record<Certificate, string> = { ISO_9001: "ISO 9001", ISO_14001: "ISO 14001", OHSAS_18001: "OHSAS 18001" };
const ROOT = "__vendor__";
const BLANK = { name: "", email: "", address: "", category: "", goods: "", workforce_size: "", certificates: [] as Certificate[], parent_id: ROOT };
type Form = typeof BLANK & { id?: string };

const key = (vendorId: string) => ["vendor", vendorId, "suppliers"];

export function SupplyChain({ vendorId }: { vendorId: string }) {
  const { data, isLoading } = useQuery({ queryKey: key(vendorId), queryFn: () => api.get<Chain>(`/vendors/${vendorId}/suppliers`) });
  const [selected, setSelected] = useState<string | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [importing, setImporting] = useState(false);
  const [sending, setSending] = useState<string[] | null>(null);
  const [removing, setRemoving] = useState<Supplier | null>(null);
  const qc = useQueryClient();

  const byId = useMemo(() => new Map((data?.suppliers ?? []).map((s) => [s.id, s])), [data]);
  const kids = useMemo(() => {
    const m = new Map<string, Supplier[]>();
    for (const s of data?.suppliers ?? []) {
      const p = s.parent_id ?? ROOT;
      m.set(p, [...(m.get(p) ?? []), s]);
    }
    return m;
  }, [data]);
  const current = selected ? byId.get(selected) ?? null : null;

  const remove = useMutation({
    mutationFn: (s: Supplier) => api.delete(`/vendors/${vendorId}/suppliers/${s.id}`),
    onSuccess: (_, s) => { qc.invalidateQueries({ queryKey: key(vendorId) }); toast.success(`${s.name} removed`); setRemoving(null); setSelected(null); },
  });

  if (isLoading || !data) return <Skeleton className="h-48 w-full" />;
  const total = data.suppliers.length;

  const edit = (s: Supplier) => setForm({
    id: s.id, name: s.name, email: s.email, address: s.address, category: s.category, goods: s.goods,
    workforce_size: s.workforce_size == null ? "" : String(s.workforce_size), certificates: s.certificates, parent_id: s.parent_id ?? ROOT,
  });

  const node = (s: Supplier, depth: number): React.ReactNode => (
    <li key={s.id} className="relative">
      <button
        type="button"
        onClick={() => setSelected(s.id === selected ? null : s.id)}
        aria-current={s.id === selected || undefined}
        className={cn(
          "hover:bg-muted/60 relative flex w-full items-center gap-3 rounded-lg py-2 pr-3 text-left transition-colors",
          s.id === selected && "bg-muted",
        )}
        style={{ paddingLeft: `${0.75 + depth * 1.5}rem` }}
      >
        <span aria-hidden className="bg-border absolute top-0 bottom-0 w-px" style={{ left: `${0.25 + depth * 1.5}rem` }} />
        <span className="ref text-muted-foreground w-14 shrink-0 text-[0.7rem] whitespace-nowrap">Tier {depth}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{s.name}</span>
          <span className="text-muted-foreground block truncate text-xs">{[s.category, s.goods].filter(Boolean).join(" · ") || s.email}</span>
        </span>
        <span className="hidden shrink-0 gap-1 sm:flex">
          {s.certificates.map((c) => <span key={c} className="ref rounded border px-1.5 py-0.5 text-[0.65rem]">{CERT_LABEL[c]}</span>)}
        </span>
      </button>
      {!!kids.get(s.id)?.length && <ul>{kids.get(s.id)!.map((k) => node(k, depth + 1))}</ul>}
    </li>
  );

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-medium">Supply chain</h3>
        <span className="text-muted-foreground text-xs">{total ? `${total} supplier${total === 1 ? "" : "s"}` : "No suppliers yet"}</span>
        <div className="ml-auto flex gap-1">
          <Button variant="ghost" className="text-muted-foreground h-8 px-2.5 text-sm" disabled={!total} onClick={() => setSending(current ? [current.id] : [])}><SendIcon data-icon="inline-start" /> Send questionnaire</Button>
          <Button variant="ghost" className="text-muted-foreground h-8 px-2.5 text-sm" onClick={() => setImporting(true)}><FileSpreadsheetIcon data-icon="inline-start" /> Import</Button>
          <Button className="h-8 px-3 text-sm" onClick={() => setForm({ ...BLANK, parent_id: current?.id ?? ROOT })}><PlusIcon data-icon="inline-start" /> Add supplier</Button>
        </div>
      </div>

      {!total ? (
        <EmptyState scene="list" compact title="Map who supplies this vendor" description="Add the suppliers behind this vendor, and the suppliers behind those, to see the whole chain and send them questionnaires." />
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="rounded-xl border p-2">
            <div className="flex items-center gap-3 px-3 py-2">
              <span className="ref text-muted-foreground w-14 shrink-0 text-[0.7rem] whitespace-nowrap">Vendor</span>
              <span className="truncate text-sm font-medium">{data.vendor.name}</span>
            </div>
            <ul>{(kids.get(ROOT) ?? []).map((s) => node(s, 1))}</ul>
          </div>
          {current ? (
            <SupplierCard
              supplier={current}
              parentName={current.parent_id ? byId.get(current.parent_id)?.name ?? "" : data.vendor.name}
              onEdit={() => edit(current)}
              onRemove={() => setRemoving(current)}
              onSend={() => setSending([current.id])}
              onAddBelow={() => setForm({ ...BLANK, parent_id: current.id })}
            />
          ) : (
            <p className="text-muted-foreground hidden rounded-xl border border-dashed p-6 text-sm xl:block">Choose a supplier to see its details.</p>
          )}
        </div>
      )}

      <SupplierDialog vendorId={vendorId} chain={data} form={form} setForm={setForm} onSaved={(s) => setSelected(s.id)} />
      <ImportDialog vendorId={vendorId} chain={data} open={importing} onOpenChange={setImporting} />
      {sending && <SendDialog vendorId={vendorId} chain={data} initial={sending} onClose={() => setSending(null)} />}
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={`Remove ${removing?.name ?? "supplier"}?`}
        description={removing?.children_ids.length ? `The ${removing.children_ids.length} supplier${removing.children_ids.length === 1 ? "" : "s"} below it move up one level. Requests already sent stay in their projects.` : "Requests already sent stay in their projects."}
        confirmLabel="Remove supplier"
        pending={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing)}
      />
    </section>
  );
}

function SupplierCard({ supplier: s, parentName, onEdit, onRemove, onSend, onAddBelow }: { supplier: Supplier; parentName: string; onEdit: () => void; onRemove: () => void; onSend: () => void; onAddBelow: () => void }) {
  const rows: [string, React.ReactNode][] = [
    ["Email", <a key="e" href={`mailto:${s.email}`} className="hover:underline">{s.email}</a>],
    ["Supplies", parentName],
    ["Address", s.address || "Not given"],
    ["Category", s.category || "Not given"],
    ["Goods and services", s.goods || "Not given"],
    ["Workforce", s.workforce_size == null ? "Unknown" : s.workforce_size.toLocaleString()],
  ];
  return (
    <aside className="flex flex-col gap-4 rounded-xl border p-4">
      <div className="flex items-start gap-2">
        <h4 className="font-heading min-w-0 flex-1 text-xl/tight">{s.name}</h4>
        <Button variant="ghost" size="icon-sm" aria-label={`Edit ${s.name}`} onClick={onEdit}><PencilIcon /></Button>
        <Button variant="ghost" size="icon-sm" aria-label={`Remove ${s.name}`} onClick={onRemove}><Trash2Icon /></Button>
      </div>
      <dl className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
        {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted-foreground">{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>)}
        <dt className="text-muted-foreground">Certificates</dt>
        <dd className="flex flex-wrap gap-1">
          {s.certificates.length ? s.certificates.map((c) => <span key={c} className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs"><BadgeCheckIcon className="size-3" />{CERT_LABEL[c]}</span>) : "None"}
        </dd>
      </dl>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="h-8 text-sm" onClick={onSend}><SendIcon data-icon="inline-start" /> Send questionnaire</Button>
        <Button variant="ghost" className="h-8 text-sm" onClick={onAddBelow}><PlusIcon data-icon="inline-start" /> Add its supplier</Button>
      </div>
    </aside>
  );
}

function parentOptions(chain: Chain, exclude?: string) {
  // A supplier can't sit under itself or anything below it.
  const banned = new Set<string>();
  if (exclude) {
    const stack = [exclude];
    while (stack.length) {
      const id = stack.pop()!;
      banned.add(id);
      chain.suppliers.filter((s) => s.parent_id === id).forEach((s) => stack.push(s.id));
    }
  }
  return [{ value: ROOT, label: `${chain.vendor.name} (vendor)` }, ...chain.suppliers.filter((s) => !banned.has(s.id)).map((s) => ({ value: s.id, label: s.name }))];
}

function SupplierDialog({ vendorId, chain, form, setForm, onSaved }: { vendorId: string; chain: Chain; form: Form | null; setForm: (f: Form | null) => void; onSaved: (s: Supplier) => void }) {
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: (f: Form) => {
      const body = { ...f, id: undefined, parent_id: f.parent_id === ROOT ? null : f.parent_id, workforce_size: f.workforce_size.trim() ? Number(f.workforce_size) : null };
      return f.id ? api.patch<Supplier>(`/vendors/${vendorId}/suppliers/${f.id}`, body) : api.post<Supplier>(`/vendors/${vendorId}/suppliers`, body);
    },
    meta: { silent: true },
    onSuccess: (s, f) => { qc.invalidateQueries({ queryKey: key(vendorId) }); toast.success(f.id ? "Supplier saved" : `${s.name} added`); setForm(null); onSaved(s); },
  });
  const { fields, message } = formErrors(save.error);
  const toggle = (c: Certificate) => form && setForm({ ...form, certificates: form.certificates.includes(c) ? form.certificates.filter((x) => x !== c) : [...form.certificates, c] });
  return (
    <Dialog open={!!form} onOpenChange={(o) => { if (!o) { setForm(null); save.reset(); } }}>
      <DialogContent className="gap-5 sm:max-w-xl">
        <DialogHeader className="gap-1"><DialogTitle className="text-lg">{form?.id ? "Edit supplier" : "Add a supplier"}</DialogTitle><DialogDescription className="text-sm">Who they supply, and what you know about them.</DialogDescription></DialogHeader>
        {form && (
          <form noValidate className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); save.mutate(form); }}>
            <FormAlert message={message} />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} error={fields.name} autoFocus />
              <TextField label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} error={fields.email} />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Supplies</span>
              <ChoiceSelect value={form.parent_id} onValueChange={(v) => setForm({ ...form, parent_id: v })} options={parentOptions(chain, form.id)} label="Supplies" className="h-9 w-full" />
              {fields.parent_id && <p className="text-destructive text-xs">{fields.parent_id}</p>}
            </div>
            <TextField label="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_8rem]">
              <TextField label="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
              <TextField label="Goods and services" value={form.goods} onChange={(e) => setForm({ ...form, goods: e.target.value })} />
              <TextField label="Workforce" inputMode="numeric" value={form.workforce_size} onChange={(e) => setForm({ ...form, workforce_size: e.target.value.replace(/[^0-9]/g, "") })} error={fields.workforce_size} />
            </div>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1.5 text-sm font-medium">Certificates</legend>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {chain.certificates.map((c) => (
                  <label key={c.value} className="flex items-center gap-2 text-sm"><Checkbox aria-label={c.label} checked={form.certificates.includes(c.value)} onCheckedChange={() => toggle(c.value)} />{c.label}</label>
                ))}
              </div>
            </fieldset>
            <DialogFooter className="items-center"><DialogCancel disabled={save.isPending} /><SubmitButton pending={save.isPending} disabled={!form.name.trim() || !form.email.trim()} className="h-8">{form.id ? "Save" : "Add supplier"}</SubmitButton></DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

const COLUMNS: { key: keyof typeof BLANK; label: string; words: string[]; required?: boolean }[] = [
  { key: "name", label: "Name", words: ["name", "supplier", "company"], required: true },
  { key: "email", label: "Email", words: ["email", "e-mail"], required: true },
  { key: "address", label: "Address", words: ["address"] },
  { key: "category", label: "Category", words: ["category", "material"] },
  { key: "goods", label: "Goods and services", words: ["goods", "service"] },
  { key: "workforce_size", label: "Workforce", words: ["workforce", "employees", "staff"] },
  { key: "certificates", label: "Certificates", words: ["certif", "iso"] },
];
const NONE = "-1";

function ImportDialog({ vendorId, chain, open, onOpenChange }: { vendorId: string; chain: Chain; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const file = useRef<HTMLInputElement>(null);
  const [sheet, setSheet] = useState<{ name: string; headers: string[]; rows: string[][] } | null>(null);
  const [map, setMap] = useState<Record<string, string>>({});
  const [parent, setParent] = useState(ROOT);
  const [error, setError] = useState<string | null>(null);
  const reset = () => { setSheet(null); setMap({}); setParent(ROOT); setError(null); };

  const read = async (f: File) => {
    setError(null);
    const fd = new FormData();
    fd.append("file", f);
    const csrf = decodeURIComponent(document.cookie.match(/(?:^|; )due_csrf=([^;]*)/)?.[1] ?? "");
    const res = await fetch("/api/v1/vendors/parse", { method: "POST", body: fd, credentials: "same-origin", headers: { "X-CSRFToken": csrf } });
    const body = await res.json();
    if (!res.ok) { setError(body.message ?? "We couldn't read that file."); return; }
    setSheet({ name: f.name, headers: body.headers, rows: body.rows });
    setMap(Object.fromEntries(COLUMNS.map((c) => [c.key, String(body.headers.findIndex((h: string) => c.words.some((w) => h.toLowerCase().includes(w))))])));
  };

  const rows = useMemo(() => {
    if (!sheet) return [];
    const cell = (r: string[], k: string) => { const i = Number(map[k] ?? NONE); return i >= 0 ? (r[i] ?? "").trim() : ""; };
    return sheet.rows.filter((r) => r.some((c) => c.trim())).map((r) => ({
      name: cell(r, "name"), email: cell(r, "email"), address: cell(r, "address"), category: cell(r, "category"), goods: cell(r, "goods"),
      workforce_size: cell(r, "workforce_size") ? Number(cell(r, "workforce_size").replace(/[^0-9]/g, "")) || null : null,
      certificates: cell(r, "certificates").split(/[,;|]/).map((x) => x.trim()).filter(Boolean),
    }));
  }, [sheet, map]);

  const run = useMutation({
    mutationFn: () => api.post<{ created: number }>(`/vendors/${vendorId}/suppliers`, { parent_id: parent === ROOT ? null : parent, suppliers: rows }),
    meta: { silent: true },
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: key(vendorId) }); toast.success(`Added ${r.created} supplier${r.created === 1 ? "" : "s"}`); onOpenChange(false); reset(); },
    onError: (e) => setError(e instanceof ApiError ? e.message : "The list couldn't be imported."),
  });
  const ready = sheet && COLUMNS.every((c) => !c.required || Number(map[c.key] ?? NONE) >= 0) && rows.length > 0;

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) reset(); }}>
      <DialogContent className="gap-5 sm:max-w-2xl">
        <DialogHeader className="gap-1"><DialogTitle className="text-lg">Import suppliers</DialogTitle><DialogDescription className="text-sm">From an .xlsx or .csv file with a name and email for each supplier. Nothing is added unless every row is valid.</DialogDescription></DialogHeader>
        <FormAlert message={error} />
        {!sheet ? (
          <button type="button" onClick={() => file.current?.click()} className="hover:bg-muted/50 flex flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-10 text-center transition-colors">
            <FileSpreadsheetIcon className="text-muted-foreground size-6" />
            <span className="text-sm font-medium">Choose a spreadsheet</span>
            <span className="text-muted-foreground text-xs">Columns: Name, Email, Address, Category, Goods and services, Workforce, Certificates</span>
          </button>
        ) : (
          <div className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto">
            <p className="text-muted-foreground text-sm"><span className="text-foreground font-medium">{sheet.name}</span> · {rows.length} row{rows.length === 1 ? "" : "s"} <Button variant="link" className="h-auto px-1 text-sm" onClick={reset}>Choose another</Button></p>
            <div className="grid gap-3 sm:grid-cols-2">
              {COLUMNS.map((c) => (
                <div key={c.key} className="flex flex-col gap-1">
                  <span className="text-xs font-medium">{c.label}{c.required && <span className="text-muted-foreground"> · required</span>}</span>
                  <ChoiceSelect value={map[c.key] ?? NONE} onValueChange={(v) => setMap({ ...map, [c.key]: v })} label={c.label} className="h-8 w-full text-sm"
                    options={[{ value: NONE, label: "Not in the file" }, ...sheet.headers.map((h, i) => ({ value: String(i), label: h || `Column ${i + 1}` }))]} />
                </div>
              ))}
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium">They all supply</span>
              <ChoiceSelect value={parent} onValueChange={setParent} options={parentOptions(chain)} label="They all supply" className="h-8 w-full text-sm" />
            </div>
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-xs">
                <thead className="bg-muted/50 text-muted-foreground"><tr>{["Name", "Email", "Category", "Certificates"].map((h) => <th key={h} className="px-3 py-1.5 text-left font-medium">{h}</th>)}</tr></thead>
                <tbody className="divide-y">{rows.slice(0, 3).map((r, i) => <tr key={i}><td className="px-3 py-1.5">{r.name}</td><td className="px-3 py-1.5">{r.email}</td><td className="px-3 py-1.5">{r.category}</td><td className="px-3 py-1.5">{r.certificates.join(", ")}</td></tr>)}</tbody>
              </table>
            </div>
          </div>
        )}
        <input ref={file} type="file" accept=".xlsx,.csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void read(f); e.target.value = ""; }} />
        <DialogFooter className="items-center"><DialogCancel disabled={run.isPending} /><Button className="h-8" disabled={!ready || run.isPending} onClick={() => run.mutate()}>Import {rows.length || ""} supplier{rows.length === 1 ? "" : "s"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface LibraryTemplate { id: string; name: string; kind: string; kind_label: string }

function SendDialog({ vendorId, chain, initial, onClose }: { vendorId: string; chain: Chain; initial: string[]; onClose: () => void }) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [due, setDue] = useState<Date | null>(null);
  const [picked, setPicked] = useState<string[]>(initial);
  const [setIds, setSetIds] = useState<string[]>([]);
  const [templateIds, setTemplateIds] = useState<string[]>([]);
  const sets = useSets("questionnaire-sets", "");
  const templates = useQuery({ queryKey: ["library", "templates", "questionnaires"], queryFn: async () => (await api.get<LibraryTemplate[]>("/library/templates")).filter((t) => t.kind === "QUESTIONNAIRE" || t.kind === "RFI_LIST") });
  const send = useMutation({
    mutationFn: () => api.post<{ project: { slug: string }; requests: number; invited: number }>(`/vendors/${vendorId}/suppliers/send`, {
      name, due_date: toCalendarDate(due), supplier_ids: picked, questionnaire_set_ids: setIds, template_ids: templateIds,
    }),
    meta: { silent: true },
    onSuccess: (r) => {
      toast.success(`Sent ${r.requests} request${r.requests === 1 ? "" : "s"}${r.invited ? `, and invited ${r.invited} supplier${r.invited === 1 ? "" : "s"} to Due` : ""}`);
      onClose();
      router.push(`/projects/${r.project.slug}/requests`);
    },
  });
  const { message } = formErrors(send.error);
  const toggle = (list: string[], set: (v: string[]) => void, id: string) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const canNext = step === 1 ? !!name.trim() : step === 2 ? picked.length > 0 : setIds.length + templateIds.length > 0;
  const steps = ["Project", "Suppliers", "Questionnaires"];

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="gap-5 sm:max-w-xl">
        <DialogHeader className="gap-1">
          <DialogTitle className="text-lg">Send a questionnaire</DialogTitle>
          <DialogDescription className="text-sm">Creates a questionnaire project. Each supplier sees only its own requests; suppliers not yet in Due are invited.</DialogDescription>
        </DialogHeader>
        <ol className="flex w-fit items-center gap-2 text-xs" aria-label="Steps">
          {steps.map((s, i) => (
            <li key={s} className={cn("flex items-center gap-2", i + 1 === step ? "text-foreground" : "text-muted-foreground")} aria-current={i + 1 === step ? "step" : undefined}>
              <span className={cn("ref flex size-5 items-center justify-center rounded-full border text-[0.65rem]", i + 1 <= step && "bg-foreground text-background border-foreground")}>{i + 1}</span>{s}
              {i < steps.length - 1 && <span aria-hidden className="bg-border h-px w-5" />}
            </li>
          ))}
        </ol>
        <FormAlert message={message} />
        {step === 1 && (
          <div className="flex flex-col gap-4">
            <TextField label="Project name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Supplier questionnaire 2027" autoFocus />
            <div className="flex flex-col gap-1.5"><span className="text-sm font-medium">Due date</span><DatePicker selected={due} onSelect={setDue} placeholder="No due date" className="h-9 w-full justify-start text-sm" /></div>
          </div>
        )}
        {step === 2 && (
          <ul className="-mx-1 flex max-h-72 flex-col overflow-y-auto">
            {chain.suppliers.map((s) => (
              <li key={s.id}><label className="hover:bg-muted/50 flex items-center gap-3 rounded-md px-2 py-1.5 text-sm"><Checkbox aria-label={s.name} checked={picked.includes(s.id)} onCheckedChange={() => toggle(picked, setPicked, s.id)} /><span className="min-w-0 flex-1 truncate">{s.name}</span><span className="text-muted-foreground truncate text-xs">{s.email}</span></label></li>
            ))}
          </ul>
        )}
        {step === 3 && (
          <div className="flex max-h-80 flex-col gap-4 overflow-y-auto">
            <Group title="Questionnaire sets" empty="No questionnaire sets in Knowledge yet." loading={sets.isLoading}
              items={(sets.data ?? []).map((s) => ({ id: s.id, name: s.name, note: `${s.question_count ?? 0} questions` }))} picked={setIds} onToggle={(id) => toggle(setIds, setSetIds, id)} />
            <Group title="Library templates" empty="No questionnaire templates in the library." loading={templates.isLoading}
              items={(templates.data ?? []).map((t) => ({ id: t.id, name: t.name, note: t.kind_label }))} picked={templateIds} onToggle={(id) => toggle(templateIds, setTemplateIds, id)} />
          </div>
        )}
        <DialogFooter className="items-center">
          {step > 1 ? <Button variant="ghost" className="h-8" onClick={() => setStep(step - 1)}>Back</Button> : <DialogCancel />}
          {step < 3
            ? <Button className="h-8" disabled={!canNext} onClick={() => setStep(step + 1)}>Next</Button>
            : <Button className="h-8" disabled={!canNext || send.isPending} onClick={() => send.mutate()}><SendIcon data-icon="inline-start" /> Send to {picked.length} supplier{picked.length === 1 ? "" : "s"}</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Group({ title, items, picked, onToggle, empty, loading }: { title: string; items: { id: string; name: string; note: string }[]; picked: string[]; onToggle: (id: string) => void; empty: string; loading: boolean }) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-1 flex items-center gap-1.5 text-sm font-medium"><UsersIcon className="text-muted-foreground size-3.5" />{title}</legend>
      {loading ? <Skeleton className="h-16 w-full" /> : !items.length ? <p className="text-muted-foreground text-sm">{empty}</p> : items.map((i) => (
        <label key={i.id} className="hover:bg-muted/50 flex items-center gap-3 rounded-md px-2 py-1.5 text-sm"><Checkbox aria-label={i.name} checked={picked.includes(i.id)} onCheckedChange={() => onToggle(i.id)} /><span className="min-w-0 flex-1 truncate">{i.name}</span><span className="text-muted-foreground text-xs">{i.note}</span></label>
      ))}
    </fieldset>
  );
}
