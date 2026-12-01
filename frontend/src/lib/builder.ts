"use client";

/** The template builder's model: legacy's v2 page format (pages of
 * containers holding text, tables and images), edited immutably. */

import type { Question } from "./review";

export type ElType = "CONTAINER" | "TEXT" | "TABLE" | "IMAGE";
export interface Rule { id: string; reference: string; value: string | null; condition?: string; order?: number; isCustomValue?: boolean }
export interface Cell { id: string; rowNum: number; colNum: number; htmlContent: string; width?: string | null }
export interface El {
  id: string;
  type: ElType;
  order: number;
  rules: Rule[];
  style?: { width?: string | null; height?: string | null } | null;
  orientation?: "VERTICAL" | "HORIZONTAL" | null;
  children?: El[] | null;
  htmlContent?: string | null;
  tableCells?: Cell[] | null;
  dataSource?: { type: "COLLECTION" | "DOCUMENT"; value: string } | null;
  tableTitle?: string | null;
  tableTitleVisible?: boolean | null;
  imageSource?: string | null;
  textHorizontalAlignment?: "LEFT" | "CENTER" | "RIGHT" | "JUSTIFY" | null;
  [k: string]: unknown;
}
export interface Page { id: string; pageNumber?: number; elements: El[] }

export interface TemplateDetail {
  id: string;
  name: string;
  slug: string;
  kind: string;
  kind_label: string;
  system: boolean;
  editable: boolean;
  priority: number;
  pages: Page[];
  theme: Record<string, string> | null;
  document_type_ids: string[];
  chapter_ids: string[];
  questions: Record<string, Question>;
  updated_at: string;
}

export const TOKEN = "due-template-editor-reference-token";
export const KINDS = [
  { value: "REVIEW", label: "Review summary" },
  { value: "REPORT", label: "Report" },
  { value: "QUESTIONNAIRE", label: "Questionnaire" },
  { value: "RFI_LIST", label: "RFI list" },
  { value: "DOCUMENT", label: "Document" },
];

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";
export function newId(size = 21) {
  const bytes = crypto.getRandomValues(new Uint8Array(size));
  return Array.from(bytes, (b) => ALPHABET[b & 63]).join("");
}

export const blank = {
  text: (html = "<p></p>"): El => ({ id: newId(), type: "TEXT", order: 0, rules: [], style: { width: "100%" }, htmlContent: html, textHorizontalAlignment: "LEFT" }),
  table: (): El => {
    const id = newId();
    const cells: Cell[] = [];
    for (let r = 1; r <= 3; r++) for (let c = 1; c <= 2; c++) cells.push({ id: newId(), rowNum: r, colNum: c, htmlContent: r === 1 ? `<b>Heading ${c}</b>` : "" });
    return { id, type: "TABLE", order: 0, rules: [], style: { width: "100%" }, tableCells: cells, dataSource: null, tableTitle: null, tableTitleVisible: false };
  },
  image: (): El => ({ id: newId(), type: "IMAGE", order: 0, rules: [], style: { width: "100%" }, imageSource: null }),
  columns: (): El => ({ id: newId(), type: "CONTAINER", order: 0, rules: [], orientation: "HORIZONTAL", style: { width: "100%" }, children: [blank.text("<p>Left</p>"), blank.text("<p>Right</p>")].map((e) => ({ ...e, style: { width: "50%" } })) }),
  section: (): El => ({ id: newId(), type: "CONTAINER", order: 0, rules: [], orientation: "VERTICAL", style: { width: "100%" }, children: [blank.text("<h3>New section</h3>")] }),
  page: (): Page => ({ id: newId(), elements: [blank.section()] }),
};

const sorted = (els: El[]) => [...els].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
const renumber = (els: El[]) => els.map((e, i) => ({ ...e, order: i + 1 }));

/** Elements in display order, with their nesting, for a whole page. */
export function ordered(els: El[] | null | undefined): El[] {
  return sorted(els ?? []);
}

export function find(pages: Page[], id: string): { el: El; parent: El | null; page: Page } | null {
  for (const page of pages) {
    const walk = (els: El[], parent: El | null): ReturnType<typeof find> => {
      for (const el of els) {
        if (el.id === id) return { el, parent, page };
        const hit = el.children ? walk(el.children, el) : null;
        if (hit) return hit;
      }
      return null;
    };
    const hit = walk(page.elements, null);
    if (hit) return hit;
  }
  return null;
}

function mapEls(els: El[], fn: (els: El[], parent: El | null) => El[], parent: El | null = null): El[] {
  return fn(els, parent).map((e) => (e.children ? { ...e, children: mapEls(e.children, fn, e) } : e));
}

export function updateEl(pages: Page[], id: string, patch: Partial<El> | ((e: El) => El)): Page[] {
  return pages.map((p) => ({
    ...p,
    elements: mapEls(p.elements, (els) => els.map((e) => (e.id === id ? (typeof patch === "function" ? patch(e) : { ...e, ...patch }) : e))),
  }));
}

export function removeEl(pages: Page[], id: string): Page[] {
  return pages.map((p) => ({ ...p, elements: mapEls(p.elements, (els) => renumber(sorted(els.filter((e) => e.id !== id)))) }));
}

/** Moves an element up or down among its siblings. */
export function moveEl(pages: Page[], id: string, dir: -1 | 1): Page[] {
  return pages.map((p) => ({
    ...p,
    elements: mapEls(p.elements, (els) => {
      const list = sorted(els);
      const i = list.findIndex((e) => e.id === id);
      if (i < 0 || i + dir < 0 || i + dir >= list.length) return els;
      [list[i], list[i + dir]] = [list[i + dir], list[i]];
      return renumber(list);
    }),
  }));
}

/** Inserts `el` after an element, at the end of a container, or at the end of a page. */
export function insertEl(pages: Page[], el: El, where: { after?: string; container?: string; page?: string }): Page[] {
  if (where.after) {
    const after = where.after;
    return pages.map((p) => ({
      ...p,
      elements: mapEls(p.elements, (els) => {
        const list = sorted(els);
        const i = list.findIndex((e) => e.id === after);
        if (i < 0) return els;
        list.splice(i + 1, 0, el);
        return renumber(list);
      }),
    }));
  }
  if (where.container) return updateEl(pages, where.container, (c) => ({ ...c, children: renumber([...sorted(c.children ?? []), el]) }));
  return pages.map((p) => (p.id === where.page ? { ...p, elements: renumber([...sorted(p.elements), el]) } : p));
}

export function cloneEl(el: El): El {
  return {
    ...structuredClone(el),
    id: newId(),
    children: el.children?.map(cloneEl) ?? el.children,
    tableCells: el.tableCells?.map((c) => ({ ...c, id: newId() })) ?? el.tableCells,
  };
}

export function tokenHtml(q: Question, collection?: string | null) {
  const label = q.text.length > 60 ? `${q.text.slice(0, 57)}…` : q.text;
  const esc = label.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<${TOKEN} data-reference-id="${q.id}"${collection ? ` data-collection-id="${collection}"` : ""}>${esc}</${TOKEN}>`;
}

/** The table as rows of cells, in order. */
export function grid(cells: Cell[]): Cell[][] {
  const rows = new Map<number, Cell[]>();
  for (const c of cells) rows.set(c.rowNum, [...(rows.get(c.rowNum) ?? []), c]);
  return [...rows.keys()].sort((a, b) => a - b).map((k) => rows.get(k)!.sort((a, b) => a.colNum - b.colNum));
}

export function resizeTable(cells: Cell[], rows: number, cols: number): Cell[] {
  const out: Cell[] = [];
  for (let r = 1; r <= rows; r++)
    for (let c = 1; c <= cols; c++) out.push(cells.find((x) => x.rowNum === r && x.colNum === c) ?? { id: newId(), rowNum: r, colNum: c, htmlContent: "" });
  return out;
}

/** A first line of text for a page in the page list. */
export function pageTitle(page: Page): string {
  const walk = (els: El[]): string | null => {
    for (const e of ordered(els)) {
      if (e.type === "TEXT" && e.htmlContent) {
        const t = e.htmlContent.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        if (t) return t;
      }
      const inner = e.children ? walk(e.children) : null;
      if (inner) return inner;
    }
    return null;
  };
  return walk(page.elements) ?? "Empty page";
}
