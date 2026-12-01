"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { SwitchRow } from "@/components/switch-row";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { reportsBase } from "@/lib/reports";

type Row = { id: string; name: string; kind: string; kind_label: string; system: boolean; on: boolean };

/** Which project-wide templates (reports, generated documents, questionnaires)
 * the report includes, rendered once for the whole project. */
export function ReportTemplatesDialog({ project, open, onOpenChange }: { project: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["report-templates", project], queryFn: () => api.get<Row[]>(`${reportsBase(project)}/templates`), enabled: open });
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const on = picked ?? new Set((data ?? []).filter((r) => r.on).map((r) => r.id));
  const save = useMutation({
    mutationFn: () => api.put(`${reportsBase(project)}/templates`, { template_ids: [...on] }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["report-templates", project] });
      qc.invalidateQueries({ queryKey: ["report-tree", project] });
      toast.success("Report updated");
      onOpenChange(false);
      setPicked(null);
    },
    onError: (e) => toast.error(e.message),
  });
  const groups: [string, Row[]][] = [];
  for (const r of data ?? []) {
    const g = groups.find(([l]) => l === r.kind_label);
    if (g) g[1].push(r);
    else groups.push([r.kind_label, [r]]);
  }
  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setPicked(null); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Project-wide sections</DialogTitle>
          <DialogDescription>These templates are filled once for the whole project and open the report. Document reviews are added automatically.</DialogDescription>
        </DialogHeader>
        <div className="-mx-1 flex max-h-[55svh] flex-col gap-4 overflow-y-auto px-1">
          {groups.map(([label, rows]) => (
            <div key={label}>
              <p className="text-muted-foreground mb-1 text-xs font-medium">{label}</p>
              {rows.map((r) => (
                <SwitchRow key={r.id} title={r.name} hint={r.system ? "Built-in" : "Your organization's"} checked={on.has(r.id)} onCheckedChange={(v) => { const n = new Set(on); if (v) n.add(r.id); else n.delete(r.id); setPicked(n); }} />
              ))}
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => save.mutate()} disabled={!picked || save.isPending}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
