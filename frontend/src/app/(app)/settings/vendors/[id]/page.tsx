"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, BuildingIcon, InboxIcon, MailIcon, MapPinIcon, PencilIcon, UserIcon } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { FormAlert, SubmitButton, TextField } from "@/components/form";
import { ChoiceSelect } from "@/components/nx/choice-select";
import { DialogCancel } from "@/components/nx/dialog-cancel";
import { SupplyChain } from "@/components/vendors/supply-chain";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formErrors } from "@/lib/use-form-error";

import { StatusBadge } from "@/components/requests/parts";
import { EmptyState } from "@/components/nx/empty-state";
import { ErrorScreen } from "@/components/nx/error-screen";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { LEVEL_TONE } from "@/lib/review";
import type { RfiStatus } from "@/lib/rfi";
import { cn } from "@/lib/utils";
import { useTitle } from "@/lib/use-title";

type Supplier = {
  id: string; name: string; abn: string; address: string; contact_person: string; email: string; goods_and_services: string; category: string;
  risk_level: "" | "LOW" | "MEDIUM" | "HIGH"; rfi_count: number; outstanding: number;
  projects: { project: { id: string; name: string; slug: string }; total: number; approved: number; due_date: string | null; outstanding: { number: number; question: string; status: RfiStatus; due_date: string | null }[] }[];
};

export default function SupplierPage() {
  const { id } = useParams<{ id: string }>();
  const { data: v, isLoading, error } = useQuery({ queryKey: ["vendor", id], queryFn: () => api.get<Supplier>(`/vendors/${id}`), retry: false });
  const [editing, setEditing] = useState(false);
  useTitle(v?.name, "Vendors");
  if (error) return <ErrorScreen scene="lost" title="We can't find this vendor" description="It may have been removed." homeHref="/settings/vendors" homeLabel="All vendors" />;
  if (isLoading || !v) return <div className="flex flex-col gap-3"><Skeleton className="h-8 w-64" /><Skeleton className="h-40 w-full" /></div>;
  const facts = [
    { icon: UserIcon, value: v.contact_person },
    { icon: MailIcon, value: v.email, href: `mailto:${v.email}` },
    { icon: BuildingIcon, value: v.abn && `ABN ${v.abn}` },
    { icon: MapPinIcon, value: v.address },
  ].filter((f) => f.value);

  return (
    <div className="flex flex-col gap-6">
      <Link href="/settings/vendors" className="text-muted-foreground hover:text-foreground inline-flex w-fit items-center gap-1.5 text-sm transition-colors"><ArrowLeftIcon className="size-3.5" /> Vendors</Link>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-heading text-[2rem]/[1.05]">{v.name}</h2>
          <p className="text-muted-foreground mt-1 text-sm">{[v.category, v.goods_and_services].filter(Boolean).join(" · ") || "No category"}</p>
          <ul className="text-muted-foreground mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
            {facts.map((f, i) => <li key={i} className="inline-flex items-center gap-1.5"><f.icon className="size-3.5" />{f.href ? <a href={f.href} className="hover:text-foreground hover:underline">{f.value}</a> : f.value}</li>)}
          </ul>
        </div>
        <div className="flex items-center gap-6">
          <Button variant="outline" className="h-8 text-sm" onClick={() => setEditing(true)}><PencilIcon data-icon="inline-start" /> Edit</Button>
          {v.risk_level && <span className={cn("rounded-full px-2.5 py-1 text-xs font-medium", LEVEL_TONE[v.risk_level])}>{v.risk_level.toLowerCase()} risk</span>}
          <div className="text-right"><p className="font-heading text-[1.8rem]/none tabular-nums">{v.outstanding}</p><p className="text-muted-foreground text-xs">outstanding</p></div>
          <div className="text-right"><p className="font-heading text-[1.8rem]/none tabular-nums">{v.rfi_count}</p><p className="text-muted-foreground text-xs">requests</p></div>
        </div>
      </header>
      <SupplyChain vendorId={v.id} />
      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-medium">Projects and questionnaires</h3>
        {!v.projects.length ? (
          <EmptyState scene="inbox" compact title="Not part of any project you can see" description="Send this vendor a questionnaire from a project's Requests, or attach a questionnaire set from Knowledge." />
        ) : (
          <ul className="flex flex-col gap-3">
            {v.projects.map((p) => {
              const pct = p.total ? Math.round((p.approved / p.total) * 100) : 0;
              return (
                <li key={p.project.id} className="rounded-xl border">
                  <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
                    <Link href={`/projects/${p.project.slug}/requests?vendor=${v.id}`} className="font-medium hover:underline">{p.project.name}</Link>
                    <span className="text-muted-foreground text-xs">{p.approved} of {p.total} approved</span>
                    <span className="bg-muted ml-auto h-1.5 w-32 overflow-hidden rounded-full" aria-label={`${pct}% approved`}><span className="block h-full origin-left rounded-full bg-[oklch(0.627_0.194_149)]" style={{ transform: `scaleX(${pct / 100})` }} /></span>
                    <span className="ref text-muted-foreground w-9 text-right text-xs">{pct}%</span>
                  </div>
                  {p.outstanding.length ? (
                    <ul className="divide-y">
                      {p.outstanding.map((r) => (
                        <li key={r.number}>
                          <Link href={`/projects/${p.project.slug}/requests?open=${r.number}`} className="hover:bg-muted/50 grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2 text-sm transition-colors">
                            <span className="ref text-muted-foreground text-xs">#{r.number}</span>
                            <span className="truncate">{r.question}</span>
                            <StatusBadge status={r.status} />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-muted-foreground flex items-center gap-2 px-4 py-3 text-sm"><InboxIcon className="size-4" /> Every request is approved.</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {editing && <EditVendor vendor={v} onClose={() => setEditing(false)} />}
    </div>
  );
}

function EditVendor({ vendor, onClose }: { vendor: Supplier; onClose: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    name: vendor.name, abn: vendor.abn, address: vendor.address, contact_person: vendor.contact_person, email: vendor.email,
    goods_and_services: vendor.goods_and_services, category: vendor.category, risk_level: vendor.risk_level as string,
  });
  const save = useMutation({
    mutationFn: () => api.patch(`/vendors/${vendor.id}`, form),
    meta: { silent: true },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["vendor", vendor.id] }); qc.invalidateQueries({ queryKey: ["vendors"] }); toast.success("Vendor saved"); onClose(); },
  });
  const { fields, message } = formErrors(save.error);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="gap-5 sm:max-w-xl">
        <DialogHeader className="gap-1"><DialogTitle className="text-lg">Edit vendor</DialogTitle><DialogDescription className="text-sm">Changes show wherever this vendor appears.</DialogDescription></DialogHeader>
        <form noValidate className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <FormAlert message={message} />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Company name" value={form.name} onChange={set("name")} error={fields.name} autoFocus />
            <TextField label="Business number (ABN)" value={form.abn} onChange={set("abn")} error={fields.abn} />
            <TextField label="Contact person" value={form.contact_person} onChange={set("contact_person")} />
            <TextField label="Email" type="email" value={form.email} onChange={set("email")} error={fields.email} />
          </div>
          <TextField label="Registered address" value={form.address} onChange={set("address")} />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Category" value={form.category} onChange={set("category")} />
            <TextField label="Goods and services" value={form.goods_and_services} onChange={set("goods_and_services")} />
          </div>
          <div className="flex flex-col gap-1.5 sm:w-48"><span className="text-sm font-medium">Risk level</span><ChoiceSelect value={form.risk_level} onValueChange={(r) => setForm({ ...form, risk_level: r })} options={[{ value: "", label: "Not set" }, { value: "LOW", label: "Low" }, { value: "MEDIUM", label: "Medium" }, { value: "HIGH", label: "High" }]} label="Risk level" className="h-9 w-full" /></div>
          <DialogFooter className="items-center"><DialogCancel disabled={save.isPending} /><SubmitButton pending={save.isPending} disabled={!form.name.trim() || !form.email.trim()} className="h-8">Save</SubmitButton></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
