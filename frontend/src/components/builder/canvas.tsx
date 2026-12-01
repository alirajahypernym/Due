"use client";

import { ArrowDownIcon, ArrowUpIcon, CopyIcon, EyeOffIcon, ImageIcon, PlusIcon, RepeatIcon, Trash2Icon } from "lucide-react";
import { motion } from "motion/react";
import { useRef } from "react";
import { toast } from "sonner";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { blank, cloneEl, type El, grid, insertEl, moveEl, ordered, type Page, removeEl, updateEl } from "@/lib/builder";
import { cn } from "@/lib/utils";

import { useBuilder } from "./context";
import { RichText } from "./rich-text";

export type Apply = (fn: (pages: Page[]) => Page[], record?: boolean) => void;
type Sel = { selected: string | null; editing: string | null; onSelect: (id: string | null) => void; onEdit: (id: string | null) => void; apply: Apply };

const KINDS = [
  { key: "text", label: "Text" },
  { key: "table", label: "Table" },
  { key: "image", label: "Image" },
  { key: "columns", label: "Two columns" },
  { key: "section", label: "Section" },
] as const;

export function InsertMenu({ onPick, className, label = "Add a block" }: { onPick: (el: El) => void; className?: string; label?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<button type="button" aria-label={label} className={cn("bg-background text-muted-foreground hover:text-primary-foreground hover:bg-primary hover:border-primary grid size-6 place-items-center rounded-full border shadow-xs transition-[background-color,color,border-color,transform] duration-150 active:scale-95", className)} />}>
        <PlusIcon className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" className="w-44">
        {KINDS.map((k) => (
          <DropdownMenuItem key={k.key} onClick={() => onPick(blank[k.key]())}>{k.label}</DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function Canvas({ page, preview, ...sel }: Sel & { page: Page; preview: boolean }) {
  const els = ordered(page.elements);
  return (
    <div className={cn("tpl-canvas flex flex-col", preview ? "gap-2" : "gap-3")} onClick={() => { sel.onSelect(null); sel.onEdit(null); }}>
      {els.map((el) => <Block key={el.id} el={el} parent={null} preview={preview} {...sel} />)}
      {!preview && (
        <div className="flex justify-center pt-2">
          <InsertMenu label="Add a section" onPick={(el) => { sel.apply((p) => insertEl(p, el, { page: page.id })); sel.onSelect(el.id); }} />
        </div>
      )}
    </div>
  );
}

function Block({ el, parent, preview, ...sel }: Sel & { el: El; parent: El | null; preview: boolean }) {
  const b = useBuilder();
  const isSel = sel.selected === el.id;
  const horizontal = parent?.orientation === "HORIZONTAL";
  const style = horizontal ? { flex: `1 1 ${el.style?.width ?? "50%"}` } : undefined;
  const can = b.editable && !preview;

  const body = (() => {
    switch (el.type) {
      case "CONTAINER": {
        const kids = ordered(el.children);
        return (
          <div className={cn("flex", el.orientation === "HORIZONTAL" ? "flex-row gap-4" : "flex-col gap-1.5")}>
            {kids.map((k) => <Block key={k.id} el={k} parent={el} preview={preview} {...sel} />)}
            {!kids.length && <p className="text-muted-foreground rounded-md border border-dashed px-3 py-4 text-center text-xs">Empty section</p>}
          </div>
        );
      }
      case "TEXT":
        return sel.editing === el.id && can ? (
          <RichText autofocus html={el.htmlContent ?? ""} onChange={(html) => sel.apply((p) => updateEl(p, el.id, { htmlContent: html }), false)} onDone={() => sel.onEdit(null)} />
        ) : (
          <div className="tpl-prose" style={{ textAlign: el.textHorizontalAlignment?.toLowerCase() as never }} dangerouslySetInnerHTML={{ __html: el.htmlContent || (can ? '<p class="tpl-placeholder">Write something</p>' : "") }} />
        );
      case "TABLE":
        return <TableBlock el={el} can={can} {...sel} />;
      case "IMAGE":
        return <ImageBlock el={el} can={can} apply={sel.apply} />;
    }
  })();

  if (preview) return <div style={style} className={cn(el.type === "CONTAINER" && "py-1")}>{body}</div>;

  return (
    <div
      style={style}
      data-el={el.id}
      onClick={(e) => {
        e.stopPropagation();
        sel.onSelect(el.id);
        if (el.type === "TEXT" && can) sel.onEdit(el.id);
        else if (el.type !== "TABLE") sel.onEdit(null);
      }}
      className={cn(
        "group/el relative min-w-0 rounded-lg transition-[box-shadow,background-color] duration-150",
        el.type === "CONTAINER" ? "p-2.5" : "px-2.5 py-1.5",
        isSel ? "shadow-[0_0_0_1.5px_var(--primary)]" : "hover:shadow-[0_0_0_1px_color-mix(in_oklch,var(--primary)_35%,transparent)]",
        el.type === "CONTAINER" && !isSel && "shadow-[0_0_0_1px_var(--border)] hover:shadow-[0_0_0_1px_color-mix(in_oklch,var(--primary)_35%,transparent)]",
      )}
    >
      {(el.rules.length > 0 || el.dataSource) && (
        <div className="mb-1 flex flex-wrap gap-1">
          {el.rules.length > 0 && <Chip icon={<EyeOffIcon className="size-3" />}>Shown when {el.rules.length === 1 ? "1 condition holds" : `${el.rules.length} conditions hold`}</Chip>}
          {el.dataSource?.type === "COLLECTION" && <Chip icon={<RepeatIcon className="size-3" />}>Repeats for each: {b.questions[el.dataSource.value]?.text ?? "collection"}</Chip>}
        </div>
      )}
      {body}
      {isSel && can && (
        <motion.div initial={{ opacity: 0, x: -4, scale: 0.97 }} animate={{ opacity: 1, x: 0, scale: 1 }} transition={{ duration: 0.14 }} className="bg-popover absolute top-0 -right-10 z-30 flex flex-col items-center gap-0.5 rounded-md border p-0.5 shadow-[0_8px_24px_-12px_oklch(0.2_0.05_264/0.35)]" onClick={(e) => e.stopPropagation()}>
          <Tool label="Move up" onClick={() => sel.apply((p) => moveEl(p, el.id, -1))}><ArrowUpIcon className="size-3.5" /></Tool>
          <Tool label="Move down" onClick={() => sel.apply((p) => moveEl(p, el.id, 1))}><ArrowDownIcon className="size-3.5" /></Tool>
          <Tool label="Duplicate" onClick={() => { const c = cloneEl(el); sel.apply((p) => insertEl(p, c, { after: el.id })); sel.onSelect(c.id); }}><CopyIcon className="size-3.5" /></Tool>
          <Tool label="Delete" danger onClick={() => { sel.apply((p) => removeEl(p, el.id)); sel.onSelect(null); sel.onEdit(null); }}><Trash2Icon className="size-3.5" /></Tool>
        </motion.div>
      )}
      {isSel && can && (
        <div className="absolute -bottom-3 left-1/2 z-30 -translate-x-1/2" onClick={(e) => e.stopPropagation()}>
          <InsertMenu onPick={(n) => { sel.apply((p) => (el.type === "CONTAINER" ? insertEl(p, n, { container: el.id }) : insertEl(p, n, { after: el.id }))); sel.onSelect(n.id); sel.onEdit(n.type === "TEXT" ? n.id : null); }} label={el.type === "CONTAINER" ? "Add a block inside" : "Add a block below"} />
        </div>
      )}
    </div>
  );
}

function Chip({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return <span className="bg-primary/[0.08] text-primary-text inline-flex max-w-full items-center gap-1 truncate rounded-full px-2 py-0.5 text-[0.7rem]">{icon}<span className="truncate">{children}</span></span>;
}

function Tool({ label, onClick, children, danger }: { label: string; onClick: () => void; children: React.ReactNode; danger?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className={cn("text-muted-foreground grid size-6 place-items-center rounded transition-colors", danger ? "hover:bg-destructive/10 hover:text-destructive" : "hover:bg-muted hover:text-foreground")}>
      {children}
    </button>
  );
}

function TableBlock({ el, can, ...sel }: Sel & { el: El; can: boolean }) {
  const rows = grid(el.tableCells ?? []);
  const headerFirst = rows[0]?.every((c) => !c.htmlContent.includes("data-reference-id"));
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full border-collapse text-sm">
        {el.tableTitle && el.tableTitleVisible && <caption className="px-3 pt-2 text-left font-medium">{el.tableTitle}</caption>}
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri} className={cn("border-b last:border-0", ri === 0 && headerFirst && "bg-muted/70 font-medium")}>
              {r.map((c) => {
                const key = `${el.id}:${c.id}`;
                return (
                  <td
                    key={c.id}
                    className={cn("min-w-32 border-r px-2.5 py-1.5 align-top last:border-r-0", can && "hover:bg-primary/[0.04] cursor-text", sel.editing === key && "bg-background")}
                    onClick={(e) => { if (!can) return; e.stopPropagation(); sel.onSelect(el.id); sel.onEdit(key); }}
                  >
                    {sel.editing === key && can ? (
                      <RichText compact autofocus html={c.htmlContent} collection={el.dataSource?.type === "COLLECTION" ? el.dataSource.value : null} onChange={(html) => sel.apply((p) => updateEl(p, el.id, (t) => ({ ...t, tableCells: (t.tableCells ?? []).map((x) => (x.id === c.id ? { ...x, htmlContent: html } : x)) })), false)} onDone={() => sel.onEdit(null)} />
                    ) : (
                      <div className="tpl-prose min-h-5" dangerouslySetInnerHTML={{ __html: c.htmlContent }} />
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const MAX_IMAGE = 1024 * 1024;

function ImageBlock({ el, can, apply }: { el: El; can: boolean; apply: Apply }) {
  const input = useRef<HTMLInputElement>(null);
  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!/^image\/(png|jpeg|gif|webp)$/.test(f.type)) return toast.error("Choose a PNG, JPEG, GIF or WebP image.");
    if (f.size > MAX_IMAGE) return toast.error("Images can be up to 1 MB.");
    const r = new FileReader();
    r.onload = () => apply((p) => updateEl(p, el.id, { imageSource: String(r.result) }));
    r.readAsDataURL(f);
  };
  return (
    <div>
      {el.imageSource ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={el.imageSource} alt="" className="max-w-full rounded-md" />
      ) : (
        <button type="button" disabled={!can} onClick={(e) => { e.stopPropagation(); input.current?.click(); }} className="text-muted-foreground hover:text-foreground hover:border-foreground/30 flex w-full flex-col items-center gap-2 rounded-md border border-dashed py-8 text-sm transition-colors">
          <ImageIcon className="size-5" /> Choose an image
          <span className="text-xs">PNG, JPEG, GIF or WebP, up to 1 MB</span>
        </button>
      )}
      <input ref={input} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
    </div>
  );
}

