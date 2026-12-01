"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { FormAlert, SubmitButton } from "@/components/form";
import { ChoiceSelect } from "@/components/nx/choice-select";
import { DialogCancel } from "@/components/nx/dialog-cancel";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { rfiBase } from "@/lib/rfi";
import { cn } from "@/lib/utils";

type T = { id: string; name: string; kind: string; questions: number };
type V = { id: string; name: string; email: string };

/** Send a questionnaire or RFI list: one request per question, optionally to a vendor. */
export function TemplateDialog({ project, open, onOpenChange }: { project: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const { data: templates } = useQuery({ queryKey: ["rfi-templates", project], queryFn: () => api.get<T[]>(`${rfiBase(project)}/from-template`), enabled: open });
  const { data: vendors } = useQuery({ queryKey: ["vendors"], queryFn: () => api.get<V[]>("/vendors"), enabled: open });
  const [picked, setPicked] = useState<string | null>(null);
  const [vendor, setVendor] = useState("");
  const send = useMutation({
    mutationFn: () => api.post<{ created: number }>(`${rfiBase(project)}/from-template`, { template_id: picked, vendor_id: vendor || null }),
    meta: { silent: true },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["rfis", project] });
      toast.success(`${r.created} requests created`);
      onOpenChange(false);
      setPicked(null);
    },
  });
  const usable = (templates ?? []).filter((t) => t.questions > 0);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-5 sm:max-w-xl">
        <DialogHeader className="gap-1">
          <DialogTitle className="text-lg">Send a questionnaire</DialogTitle>
          <DialogDescription className="text-sm">Each question in the template becomes a request. Send it to a vendor to track their answers on the dashboard.</DialogDescription>
        </DialogHeader>
        <FormAlert message={send.error?.message} />
        <ul className="-mx-1 flex max-h-72 flex-col overflow-y-auto">
          {usable.map((t) => (
            <li key={t.id}>
              <button type="button" onClick={() => setPicked(t.id)} aria-pressed={picked === t.id} className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors", picked === t.id ? "bg-primary/8 ring-primary/30 ring-1" : "hover:bg-muted")}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{t.name}</span>
                  <span className="text-muted-foreground text-xs">{t.kind === "QUESTIONNAIRE" ? "Questionnaire" : "RFI list"} · {t.questions} questions</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Send to a vendor <span className="text-muted-foreground font-normal">· optional</span></span>
          <ChoiceSelect value={vendor} onValueChange={setVendor} options={[{ value: "", label: vendors?.length ? "No vendor" : "No vendors yet: add them in Organization → Vendors" }, ...(vendors ?? []).map((v) => ({ value: v.id, label: v.name }))]} label="Vendor" className="h-9 w-full" />
        </div>
        <DialogFooter className="items-center">
          <DialogCancel disabled={send.isPending} />
          <SubmitButton type="button" className="h-8" pending={send.isPending} disabled={!picked} onClick={() => send.mutate()}>Create requests</SubmitButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
