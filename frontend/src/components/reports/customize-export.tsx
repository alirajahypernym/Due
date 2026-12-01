"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DialogCancel } from "@/components/nx/dialog-cancel";
import { ChoiceSelect } from "@/components/nx/choice-select";
import { useEntities } from "@/lib/entities";

/** Choose what an export prints about each entity (legacy "Customize export"). */
export function CustomizeExport({ project, open, onOpenChange, hasSection, onDownload }: {
  project: string; open: boolean; onOpenChange: (o: boolean) => void; hasSection: boolean;
  onDownload: (as: "pdf" | "docx", whole: boolean, fields: string[]) => void;
}) {
  const { data } = useEntities(project, open);
  const all = data?.export_fields ?? [];
  const [picked, setPicked] = useState<string[]>(["name", "kind", "acting_role"]);
  const [as, setAs] = useState<"pdf" | "docx">("pdf");
  const [scope, setScope] = useState<"whole" | "section">("whole");
  const toggle = (v: string) => setPicked((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-5 sm:max-w-lg">
        <DialogHeader className="gap-1">
          <DialogTitle className="text-lg">Customize export</DialogTitle>
          <DialogDescription className="text-sm">Choose what the report prints about each entity it names.</DialogDescription>
        </DialogHeader>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 flex w-full items-center justify-between text-sm font-medium">
            Entity details
            <button type="button" className="text-muted-foreground hover:text-foreground text-xs font-normal" onClick={() => setPicked(picked.length === all.length ? ["name"] : all.map((f) => f.value))}>{picked.length === all.length ? "Just the name" : "Select all"}</button>
          </legend>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2">
            {all.map((f) => <label key={f.value} className="flex items-center gap-2 text-sm"><Checkbox aria-label={f.label} checked={picked.includes(f.value)} onCheckedChange={() => toggle(f.value)} />{f.label}</label>)}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5"><span className="text-sm font-medium">Format</span><ChoiceSelect value={as} onValueChange={(v) => setAs(v as "pdf" | "docx")} options={[{ value: "pdf", label: "PDF" }, { value: "docx", label: "Word document" }]} label="Format" className="h-9 w-full" /></div>
          <div className="flex flex-col gap-1.5"><span className="text-sm font-medium">What</span><ChoiceSelect value={scope} onValueChange={(v) => setScope(v as "whole" | "section")} options={[{ value: "whole", label: "Full report" }, ...(hasSection ? [{ value: "section", label: "This section" }] : [])]} label="What" className="h-9 w-full" /></div>
        </div>
        <DialogFooter className="items-center">
          <DialogCancel />
          <Button className="h-8" disabled={!picked.length} onClick={() => { onOpenChange(false); onDownload(as, scope === "whole", picked); }}>Download</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
