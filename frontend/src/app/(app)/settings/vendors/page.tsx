"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileDownIcon, FileSpreadsheetIcon, PlusIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { FormAlert, SubmitButton, TextField } from "@/components/form";
import { ChoiceSelect } from "@/components/nx/choice-select";
import { DialogCancel } from "@/components/nx/dialog-cancel";
import { EmptyState } from "@/components/nx/empty-state";
import { SearchField } from "@/components/nx/search-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ApiError, api } from "@/lib/api";
import { downloadFile } from "@/lib/dataroom";
import { LEVEL_TONE } from "@/lib/review";
import { formErrors } from "@/lib/use-form-error";
import { cn } from "@/lib/utils";

type Vendor = { id: string; name: string; abn: string; address: string; contact_person: string; email: string; goods_and_services: string; category: string; risk_level: "" | "LOW" | "MEDIUM" | "HIGH"; rfi_count: number };
const BLANK = { name: "", abn: "", address: "", contact_person: "", email: "", goods_and_services: "", category: "", risk_level: "" };
const COLS: [keyof typeof BLANK, string[]][] = [["name", ["company", "name", "supplier", "vendor"]], ["abn", ["abn", "business number", "registration"]], ["address", ["address"]], ["contact_person", ["contact"]], ["email", ["email"]], ["goods_and_services", ["goods", "services"]], ["category", ["category"]], ["risk_level", ["risk"]]];

export default function VendorsPage() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [form, setForm] = useState<typeof BLANK | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const { data } = useQuery({ queryKey: ["vendors", q], queryFn: () => api.get<Vendor[]>(`/vendors${q ? `?q=${encodeURIComponent(q)}` : ""}`), placeholderData: (p) => p });
  const create = useMutation({
    mutationFn: () => api.post("/vendors", form),
    meta: { silent: true },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["vendors"] }); toast.success("Vendor added"); setForm(null); },
  });
  const remove = useMutation({ mutationFn: (id: string) => api.delete(`/vendors/${id}`), onSuccess: () => { qc.invalidateQueries({ queryKey: ["vendors"] }); toast.success("Vendor removed"); } });
  const upload = async (f: File) => {
    const fd = new FormData();
    fd.append("file", f);
    const csrf = decodeURIComponent(document.cookie.match(/(?:^|; )due_csrf=([^;]*)/)?.[1] ?? "");
    try {
      const res = await fetch("/api/v1/vendors/parse", { method: "POST", body: fd, credentials: "same-origin", headers: { "X-CSRFToken": csrf } });
      const sheet = await res.json();
      if (!res.ok) throw new ApiError(res.status, sheet.code, sheet.message);
      const idx = COLS.map(([k, words]) => [k, sheet.headers.findIndex((h: string) => words.some((w) => h.toLowerCase().includes(w)))] as const);
      const vendors = (sheet.rows as string[][]).filter((r) => r.some((c) => c.trim())).map((r) => Object.fromEntries(idx.map(([k, i]) => [k, i >= 0 ? (k === "risk_level" ? (r[i] ?? "").toUpperCase() : (r[i] ?? "")) : ""])));
      const out = await api.post<{ created: number }>("/vendors", { vendors });
      qc.invalidateQueries({ queryKey: ["vendors"] });
      toast.success(`Added ${out.created} vendors`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The list couldn't be imported.");
    }
  };
  const { fields, message } = formErrors(create.error);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <SearchField value={q} onValueChange={setQ} label="Search vendors" className="sm:w-64" />
        <div className="ml-auto flex gap-1">
          <Button variant="ghost" className="text-muted-foreground h-8 px-2.5 text-sm" onClick={() => downloadFile("/vendors/export", "vendors.xlsx").catch((e) => toast.error(e.message))}><FileDownIcon data-icon="inline-start" /> Export</Button>
          <Button variant="ghost" className="text-muted-foreground h-8 px-2.5 text-sm" onClick={() => file.current?.click()}><FileSpreadsheetIcon data-icon="inline-start" /> Upload a list</Button>
          <Button className="h-8 px-3 text-sm" onClick={() => setForm({ ...BLANK })}><PlusIcon data-icon="inline-start" /> Add vendor</Button>
          <input ref={file} type="file" accept=".xlsx,.csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
        </div>
      </div>
      {!data?.length ? (
        <EmptyState scene="list" title={q ? "No vendors match" : "No vendors yet"} description="Add the suppliers you run due diligence on, then send them questionnaires from a project's Requests." />
      ) : (
        <ul className="-mx-3 flex flex-col">
          {data.map((v) => (
            <li key={v.id} className="hover:bg-muted/50 group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 rounded-lg px-3 py-3 md:grid-cols-[minmax(0,1fr)_14rem_6rem_6rem_2rem]">
              <div className="min-w-0">
                <Link href={`/settings/vendors/${v.id}`} className="truncate text-sm font-medium hover:underline">{v.name}</Link>
                <p className="text-muted-foreground truncate text-xs">{[v.contact_person, v.email, v.abn && `ABN ${v.abn}`].filter(Boolean).join(" · ")}</p>
              </div>
              <span className="text-muted-foreground hidden truncate text-sm md:block">{v.category || v.goods_and_services || "—"}</span>
              <span className="hidden md:block">{v.risk_level ? <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", LEVEL_TONE[v.risk_level])}>{v.risk_level.toLowerCase()} risk</span> : null}</span>
              <span className="ref text-muted-foreground hidden text-xs md:block">{v.rfi_count} requests</span>
              <Button variant="ghost" size="icon-sm" aria-label={`Remove ${v.name}`} className="opacity-0 group-hover:opacity-100" onClick={() => remove.mutate(v.id)}><Trash2Icon /></Button>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="gap-5 sm:max-w-xl">
          <DialogHeader className="gap-1"><DialogTitle className="text-lg">Add a vendor</DialogTitle><DialogDescription className="text-sm">The supplier you&apos;ll send questionnaires to.</DialogDescription></DialogHeader>
          {form && (
            <form noValidate className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
              <FormAlert message={message} />
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField label="Company name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} error={fields.name} autoFocus />
                <TextField label="Business number (ABN)" value={form.abn} onChange={(e) => setForm({ ...form, abn: e.target.value })} />
                <TextField label="Contact person" value={form.contact_person} onChange={(e) => setForm({ ...form, contact_person: e.target.value })} />
                <TextField label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} error={fields.email} />
              </div>
              <TextField label="Registered address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
              <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
                <TextField label="Goods and services" value={form.goods_and_services} onChange={(e) => setForm({ ...form, goods_and_services: e.target.value })} />
                <div className="flex flex-col gap-1.5"><span className="text-sm font-medium">Risk level</span><ChoiceSelect value={form.risk_level} onValueChange={(v) => setForm({ ...form, risk_level: v })} options={[{ value: "", label: "Not set" }, { value: "LOW", label: "Low" }, { value: "MEDIUM", label: "Medium" }, { value: "HIGH", label: "High" }]} label="Risk level" className="h-9 w-full" /></div>
              </div>
              <DialogFooter className="items-center"><DialogCancel disabled={create.isPending} /><SubmitButton pending={create.isPending} disabled={!form.name.trim() || !form.email.trim()} className="h-8">Add vendor</SubmitButton></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
