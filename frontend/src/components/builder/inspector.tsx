"use client";

import { AlignCenterIcon, AlignJustifyIcon, AlignLeftIcon, AlignRightIcon, Columns2Icon, PlusIcon, Rows3Icon, XIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { ChoiceSelect } from "@/components/nx/choice-select";
import { SwitchRow } from "@/components/switch-row";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type El, grid, newId, type Page, resizeTable, updateEl } from "@/lib/builder";
import { cn } from "@/lib/utils";

import type { Apply } from "./canvas";
import { useBuilder } from "./context";

const NAME: Record<string, string> = { CONTAINER: "Section", TEXT: "Text", TABLE: "Table", IMAGE: "Image" };
const WIDTHS = ["25%", "33%", "50%", "67%", "75%", "100%"].map((w) => ({ value: w, label: w }));

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5 border-b px-4 py-4 last:border-0">
      <h3 className="text-muted-foreground text-[0.7rem] font-medium tracking-[0.08em] uppercase">{title}</h3>
      {children}
    </section>
  );
}

function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string; icon?: React.ReactNode }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="bg-muted flex gap-0.5 rounded-md p-0.5">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} aria-label={o.label} title={o.label} onClick={() => onChange(o.value)} className={cn("flex h-7 flex-1 items-center justify-center gap-1.5 rounded-[5px] text-xs transition-colors", value === o.value ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground")}>
          {o.icon ?? o.label}
        </button>
      ))}
    </div>
  );
}

export function Inspector({ el, parent, apply }: { el: El | null; parent: El | null; pages: Page[]; apply: Apply }) {
  const b = useBuilder();
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div key={el?.id ?? "none"} initial={{ opacity: 0, x: 6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -6 }} transition={{ duration: 0.15 }}>
        {!el ? (
          <div className="flex flex-col gap-2 p-5">
            <p className="text-sm font-medium">Nothing selected</p>
            <p className="text-muted-foreground text-sm/relaxed text-pretty">Click a block on the page to edit it. Text edits in place; use <span className="text-foreground font-medium">Insert answer</span> to pull a review answer into the sentence.</p>
          </div>
        ) : (
          <Fields el={el} parent={parent} apply={apply} editable={b.editable} />
        )}
      </motion.div>
    </AnimatePresence>
  );
}

function Fields({ el, parent, apply, editable }: { el: El; parent: El | null; apply: Apply; editable: boolean }) {
  const b = useBuilder();
  const set = (patch: Partial<El>) => apply((p) => updateEl(p, el.id, patch));
  const rows = grid(el.tableCells ?? []);
  const nRows = rows.length;
  const nCols = Math.max(0, ...rows.map((r) => r.length));

  const addRule = async () => {
    const q = await b.pickQuestion({ title: "Show this block only when…" });
    if (!q) return;
    b.remember(q);
    const value = q.type === "BOOL" ? "true" : q.choices[0]?.name ?? "true";
    set({ rules: [...el.rules, { id: newId(), reference: q.id, value, condition: "EQUAL_TO" }] });
  };
  const pickCollection = async () => {
    const q = await b.pickQuestion({ title: "Repeat rows for each entry of…", types: ["COLLECTION"] });
    if (!q) return;
    b.remember(q);
    set({ dataSource: { type: "COLLECTION", value: q.id } });
  };

  return (
    <fieldset disabled={!editable} className="flex flex-col">
      <div className="flex items-center gap-2 border-b px-4 py-3">
        <span className="text-sm font-medium">{NAME[el.type]}</span>
        {!editable && <span className="text-muted-foreground ml-auto text-xs">Read-only</span>}
      </div>

      {parent?.orientation === "HORIZONTAL" && (
        <Group title="Width">
          <ChoiceSelect value={el.style?.width ?? "50%"} onValueChange={(w) => set({ style: { ...el.style, width: w } })} options={WIDTHS} label="Column width" size="compact" />
        </Group>
      )}

      {el.type === "CONTAINER" && (
        <Group title="Layout">
          <Seg label="Layout" value={el.orientation === "HORIZONTAL" ? "HORIZONTAL" : "VERTICAL"} onChange={(v) => set({ orientation: v })} options={[{ value: "VERTICAL", label: "Stacked", icon: <><Rows3Icon className="size-3.5" />Stacked</> }, { value: "HORIZONTAL", label: "Side by side", icon: <><Columns2Icon className="size-3.5" />Side by side</> }]} />
        </Group>
      )}

      {el.type === "TEXT" && (
        <Group title="Alignment">
          <Seg label="Alignment" value={el.textHorizontalAlignment ?? "LEFT"} onChange={(v) => set({ textHorizontalAlignment: v })} options={[
            { value: "LEFT", label: "Left", icon: <AlignLeftIcon className="size-3.5" /> },
            { value: "CENTER", label: "Center", icon: <AlignCenterIcon className="size-3.5" /> },
            { value: "RIGHT", label: "Right", icon: <AlignRightIcon className="size-3.5" /> },
            { value: "JUSTIFY", label: "Justify", icon: <AlignJustifyIcon className="size-3.5" /> },
          ]} />
        </Group>
      )}

      {el.type === "TABLE" && (
        <>
          <Group title="Size">
            <div className="grid grid-cols-2 gap-2">
              <Stepper label="Rows" value={nRows} min={1} max={60} onChange={(n) => set({ tableCells: resizeTable(el.tableCells ?? [], n, nCols) })} />
              <Stepper label="Columns" value={nCols} min={1} max={8} onChange={(n) => set({ tableCells: resizeTable(el.tableCells ?? [], nRows, n) })} />
            </div>
            <p className="text-muted-foreground text-xs/relaxed">A first row without answers is the header.</p>
          </Group>
          <Group title="Repeat rows">
            {el.dataSource?.type === "COLLECTION" ? (
              <div className="flex items-start gap-2 rounded-md border px-3 py-2">
                <p className="flex-1 text-sm/snug">{b.questions[el.dataSource.value]?.text ?? "A collection"}</p>
                <button type="button" aria-label="Stop repeating" onClick={() => set({ dataSource: null })} className="text-muted-foreground hover:text-foreground"><XIcon className="size-3.5" /></button>
              </div>
            ) : (
              <Button variant="outline" className="h-8 justify-start text-sm" onClick={pickCollection}><PlusIcon data-icon="inline-start" /> For each entry of a collection</Button>
            )}
            <p className="text-muted-foreground text-xs/relaxed">Body rows repeat once per entry, such as each director or each lease. With no entries the report says &ldquo;None identified&rdquo;.</p>
          </Group>
          <Group title="Title">
            <Input value={el.tableTitle ?? ""} onChange={(e) => set({ tableTitle: e.target.value })} placeholder="Table title" className="h-8 text-sm" />
            <SwitchRow title="Show the title" checked={!!el.tableTitleVisible} onCheckedChange={(v) => set({ tableTitleVisible: v })} />
          </Group>
        </>
      )}

      {el.type === "IMAGE" && el.imageSource && (
        <Group title="Image">
          <Button variant="outline" className="h-8 text-sm" onClick={() => set({ imageSource: null })}>Remove image</Button>
        </Group>
      )}

      <Group title="Show when">
        {el.rules.length === 0 && <p className="text-muted-foreground text-xs/relaxed">Always shown. Add a condition to show this block only for some answers, such as a clause that only applies when there&apos;s a change of control.</p>}
        <ul className="flex flex-col gap-2">
          {el.rules.map((r, i) => {
            const q = b.questions[r.reference];
            const opts = q?.type === "BOOL" ? [{ value: "true", label: "Yes" }, { value: "false", label: "No" }]
              : q && ["SINGLE_CHOICE", "MULTI_CHOICES"].includes(q.type) ? q.choices.map((c) => ({ value: c.name, label: c.name }))
              : [{ value: "true", label: "Is answered" }, { value: "false", label: "Is empty" }];
            return (
              <li key={r.id} className="flex flex-col gap-1.5 rounded-md border p-2.5">
                <div className="flex items-start gap-2">
                  <span className="text-muted-foreground pt-0.5 text-[0.7rem]">{i === 0 ? "When" : "and"}</span>
                  <p className="flex-1 text-xs/snug">{q?.text ?? "A question no longer in the library"}</p>
                  <button type="button" aria-label="Remove condition" onClick={() => set({ rules: el.rules.filter((x) => x.id !== r.id) })} className="text-muted-foreground hover:text-foreground"><XIcon className="size-3.5" /></button>
                </div>
                <ChoiceSelect size="compact" label="Answer" value={String(r.value ?? "true")} onValueChange={(v) => set({ rules: el.rules.map((x) => (x.id === r.id ? { ...x, value: v } : x)) })} options={opts} />
              </li>
            );
          })}
        </ul>
        <Button variant="outline" className="h-8 justify-start text-sm" onClick={addRule}><PlusIcon data-icon="inline-start" /> Add a condition</Button>
      </Group>
    </fieldset>
  );
}

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center justify-between rounded-md border px-2 py-1">
      <span className="text-muted-foreground text-xs">{label}</span>
      <span className="flex items-center gap-1">
        <button type="button" aria-label={`Fewer ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(value - 1)} className="hover:bg-muted grid size-6 place-items-center rounded disabled:opacity-40">−</button>
        <span className="ref w-5 text-center text-sm">{value}</span>
        <button type="button" aria-label={`More ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(value + 1)} className="hover:bg-muted grid size-6 place-items-center rounded disabled:opacity-40">+</button>
      </span>
    </div>
  );
}
