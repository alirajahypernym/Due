"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Editor } from "@tiptap/react";
import { ArrowLeftIcon, CheckIcon, CopyIcon, EyeIcon, LoaderIcon, PencilRulerIcon, PlusIcon, Redo2Icon, Settings2Icon, Trash2Icon, Undo2Icon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { Canvas } from "@/components/builder/canvas";
import { Ctx } from "@/components/builder/context";
import { Inspector } from "@/components/builder/inspector";
import { QuestionPicker } from "@/components/builder/question-picker";
import { TemplateSettings } from "@/components/builder/settings";
import { ConfirmDialog } from "@/components/nx/confirm-dialog";
import { ErrorScreen } from "@/components/nx/error-screen";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { useTitle } from "@/lib/use-title";
import { blank, find, type Page, pageTitle, type TemplateDetail } from "@/lib/builder";
import type { Question } from "@/lib/review";
import { cn } from "@/lib/utils";

type SaveState = "saved" | "dirty" | "saving" | "error";
const HISTORY = 60;

export default function BuilderPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const { data, error } = useQuery({ queryKey: ["template", id], queryFn: () => api.get<TemplateDetail>(`/library/templates/${id}`), staleTime: Infinity });
  useTitle(data?.name, "Template builder");
  const [pages, setPages] = useState<Page[] | null>(null);
  const [name, setName] = useState("");
  const [pageId, setPageId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [settings, setSettings] = useState(false);
  const [save, setSave] = useState<SaveState>("saved");
  const [activeEditor, setActiveEditor] = useState<Editor | null>(null);
  const [questions, setQuestions] = useState<Record<string, Question>>({});
  const [picker, setPicker] = useState<{ title: string; types?: string[]; resolve: (q: Question | null) => void } | null>(null);
  const [deletingPage, setDeletingPage] = useState<string | null>(null);
  const past = useRef<Page[][]>([]);
  const future = useRef<Page[][]>([]);
  const [, bump] = useState(0);

  useEffect(() => {
    if (data && !pages) {
      setPages(data.pages.length ? data.pages : [blank.page()]);
      setName(data.name);
      setQuestions(data.questions);
      setPageId(data.pages[0]?.id ?? null);
    }
  }, [data, pages]);

  const editable = !!data?.editable;

  // Autosave: a second after the last change.
  const persist = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch<TemplateDetail>(`/library/templates/${id}`, body),
    onMutate: () => setSave("saving"),
    onSuccess: () => {
      setSave((s) => (s === "saving" ? "saved" : s));
      qc.invalidateQueries({ queryKey: ["library", "templates"] });
    },
    onError: (e) => { setSave("error"); toast.error(e.message); },
  });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const schedule = useCallback((next: Page[]) => {
    setSave("dirty");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => persist.mutate({ pages: next }), 1000);
  }, [persist]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (save === "dirty" || save === "saving") e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [save]);

  const apply = useCallback((fn: (p: Page[]) => Page[], record = true) => {
    if (!editable) return;
    setPages((cur) => {
      if (!cur) return cur;
      const next = fn(cur);
      if (record) {
        past.current = [...past.current.slice(-HISTORY), cur];
        future.current = [];
        bump((n) => n + 1);
      }
      schedule(next);
      return next;
    });
  }, [editable, schedule]);

  const undo = () => {
    const prev = past.current.pop();
    if (!prev || !pages) return;
    future.current.push(pages);
    setPages(prev);
    schedule(prev);
    bump((n) => n + 1);
  };
  const redo = () => {
    const next = future.current.pop();
    if (!next || !pages) return;
    past.current.push(pages);
    setPages(next);
    schedule(next);
    bump((n) => n + 1);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const inText = (e.target as HTMLElement).closest(".ProseMirror, input, textarea");
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !inText) {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
      if (e.key === "Escape" && !inText) { setSelected(null); setEditing(null); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const pickQuestion = useCallback((opts?: { types?: string[]; title?: string }) => new Promise<Question | null>((resolve) => setPicker({ title: opts?.title ?? "Pick a question", types: opts?.types, resolve })), []);
  const ctx = useMemo(() => ({
    editable: editable && !preview, questions, activeEditor, setActiveEditor, pickQuestion,
    remember: (q: Question) => setQuestions((s) => ({ ...s, [q.id]: q })),
  }), [editable, preview, questions, activeEditor, pickQuestion]);

  const copy = useMutation({
    mutationFn: () => api.post<TemplateDetail>("/library/templates", { from: id }),
    onSuccess: (t) => { toast.success("Copied. You're editing your own version now."); qc.invalidateQueries({ queryKey: ["library", "templates"] }); router.push(`/library/templates/${t.id}`); },
    onError: (e) => toast.error(e.message),
  });
  const rename = () => {
    const n = name.trim();
    if (!n || n === data?.name) return setName(data?.name ?? "");
    persist.mutate({ name: n });
    qc.setQueryData(["template", id], (d: TemplateDetail | undefined) => (d ? { ...d, name: n } : d));
  };

  if (error) return <ErrorScreen scene="missing" title="This template isn't available" description="It may have been deleted, or it belongs to another organization." homeHref="/library/templates" homeLabel="Back to templates" />;
  if (!data || !pages) return <div className="grid gap-4 lg:grid-cols-[12rem_1fr_18rem]"><Skeleton className="h-80 rounded-xl" /><Skeleton className="h-[80svh] rounded-xl" /><Skeleton className="h-80 rounded-xl" /></div>;

  const page = pages.find((p) => p.id === pageId) ?? pages[0];
  const hit = selected ? find(pages, selected) : null;

  return (
    <Ctx.Provider value={ctx}>
      <div className="flex flex-col gap-5">
        <header className="nx-rise flex flex-wrap items-center gap-3">
          <Button variant="ghost" className="text-muted-foreground h-8 px-2" nativeButton={false} render={<Link href="/library/templates" aria-label="Back to templates" />}>
            <ArrowLeftIcon />
          </Button>
          <div className="min-w-0 flex-1">
            {editable ? (
              <input value={name} onChange={(e) => setName(e.target.value)} onBlur={rename} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} aria-label="Template name" maxLength={255} className="font-heading hover:bg-muted/60 focus:bg-muted/60 -mx-1.5 w-full rounded-md px-1.5 text-[1.9rem]/tight tracking-[-0.01em] outline-none transition-colors" />
            ) : (
              <h1 className="font-heading truncate text-[1.9rem]/tight tracking-[-0.01em]">{data.name}</h1>
            )}
            <p className="text-muted-foreground text-xs">{data.kind_label} · {pages.length} page{pages.length === 1 ? "" : "s"} · {data.system ? "Due library, read-only" : "Your organization"}</p>
          </div>
          {editable && <SaveMark state={save} />}
          {editable && (
            <div className="flex items-center gap-0.5">
              <Button variant="ghost" className="size-8 p-0" disabled={!past.current.length} onClick={undo} aria-label="Undo" title="Undo (⌘Z)"><Undo2Icon /></Button>
              <Button variant="ghost" className="size-8 p-0" disabled={!future.current.length} onClick={redo} aria-label="Redo" title="Redo (⇧⌘Z)"><Redo2Icon /></Button>
            </div>
          )}
          <div role="radiogroup" aria-label="Mode" className="bg-muted flex gap-0.5 rounded-md p-0.5">
            {[{ v: false, l: "Design", i: <PencilRulerIcon className="size-3.5" /> }, { v: true, l: "Preview", i: <EyeIcon className="size-3.5" /> }].map((m) => (
              <button key={m.l} type="button" role="radio" aria-checked={preview === m.v} onClick={() => { setPreview(m.v); setSelected(null); setEditing(null); }} className={cn("relative flex h-7 items-center gap-1.5 rounded-[5px] px-2.5 text-xs transition-colors", preview === m.v ? "text-foreground font-medium" : "text-muted-foreground hover:text-foreground")}>
                {preview === m.v && <motion.span layoutId="builder-mode" className="bg-background absolute inset-0 rounded-[5px] shadow-xs" transition={{ type: "spring", duration: 0.3, bounce: 0.1 }} />}
                <span className="relative flex items-center gap-1.5">{m.i}{m.l}</span>
              </button>
            ))}
          </div>
          <Button variant="outline" className="h-8 text-sm" onClick={() => setSettings(true)}><Settings2Icon data-icon="inline-start" /> Settings</Button>
          {!editable && <Button className="h-8 text-sm active:scale-[0.97]" onClick={() => copy.mutate()} disabled={copy.isPending}><CopyIcon data-icon="inline-start" /> Make a copy to edit</Button>}
        </header>

        <div className={cn("grid items-start gap-5", preview ? "lg:grid-cols-[11rem_minmax(0,1fr)]" : "lg:grid-cols-[11rem_minmax(0,1fr)] xl:grid-cols-[11rem_minmax(0,1fr)_19rem]")}>
          <nav aria-label="Pages" className="nx-rise flex flex-col gap-1.5 lg:sticky lg:top-4" style={{ ["--nx-delay" as string]: "60ms" }}>
            <p className="text-muted-foreground px-1 text-[0.7rem] font-medium tracking-[0.08em] uppercase">Pages</p>
            <ol className="flex gap-1.5 overflow-x-auto lg:flex-col lg:overflow-visible">
              {pages.map((p, i) => (
                <li key={p.id} className="group relative shrink-0">
                  <button type="button" onClick={() => { setPageId(p.id); setSelected(null); setEditing(null); }} aria-current={p.id === page.id ? "page" : undefined} className={cn("flex w-40 items-start gap-2 rounded-lg border p-2.5 text-left transition-[border-color,background-color,box-shadow] lg:w-full", p.id === page.id ? "border-primary bg-primary/[0.04] shadow-[0_0_0_1px_var(--primary)]" : "hover:border-foreground/20 bg-card")}>
                    <span className="ref text-muted-foreground pt-px text-[0.7rem]">{String(i + 1).padStart(2, "0")}</span>
                    <span className="line-clamp-2 text-xs/snug">{pageTitle(p)}</span>
                  </button>
                  {editable && !preview && pages.length > 1 && (
                    <button type="button" aria-label={`Delete page ${i + 1}`} onClick={() => setDeletingPage(p.id)} className="bg-background text-muted-foreground hover:text-destructive absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full border opacity-0 shadow-xs transition-opacity group-hover:opacity-100 focus-visible:opacity-100"><Trash2Icon className="size-3" /></button>
                  )}
                </li>
              ))}
            </ol>
            {editable && !preview && (
              <Button variant="ghost" className="text-muted-foreground h-8 justify-start text-sm" onClick={() => { const np = blank.page(); apply((ps) => [...ps, np]); setPageId(np.id); }}>
                <PlusIcon data-icon="inline-start" /> Add page
              </Button>
            )}
          </nav>

          <main className="nx-rise min-w-0" style={{ ["--nx-delay" as string]: "120ms" }}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={`${page.id}-${preview}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }} className={cn("bg-card mx-auto rounded-xl border px-6 py-8 shadow-[0_24px_48px_-32px_oklch(0.2_0.05_264/0.3)] sm:px-12 sm:py-12", preview ? "max-w-3xl" : "max-w-4xl")}>
                <Canvas page={page} preview={preview} selected={selected} editing={editing} onSelect={setSelected} onEdit={setEditing} apply={apply} />
              </motion.div>
            </AnimatePresence>
            {!editable && !preview && <p className="text-muted-foreground mt-3 text-center text-xs">Built-in templates are read-only. Make a copy to change one; your projects can then use your copy.</p>}
          </main>

          {!preview && (
            <aside className="nx-rise bg-card min-w-0 rounded-xl border lg:col-span-2 xl:sticky xl:top-4 xl:col-span-1 xl:max-h-[calc(100svh-2rem)] xl:overflow-y-auto" style={{ ["--nx-delay" as string]: "180ms" }}>
              <Inspector el={hit?.el ?? null} parent={hit?.parent ?? null} pages={pages} apply={apply} />
            </aside>
          )}
        </div>
      </div>

      <QuestionPicker open={!!picker} title={picker?.title ?? ""} types={picker?.types} onPick={(q) => { picker?.resolve(q); setPicker(null); }} />
      <TemplateSettings open={settings} onOpenChange={setSettings} template={data} editable={editable} onSaved={(t) => qc.setQueryData(["template", id], { ...t, pages })} onDeleted={() => router.push("/library/templates")} />
      <ConfirmDialog
        open={!!deletingPage}
        onOpenChange={(o) => !o && setDeletingPage(null)}
        title="Delete this page?"
        description="Everything on it goes too. You can undo this right after."
        confirmLabel="Delete page"
        destructive
        onConfirm={() => {
          const gone = deletingPage;
          apply((ps) => ps.filter((p) => p.id !== gone));
          if (gone === page.id) setPageId(pages.find((p) => p.id !== gone)?.id ?? null);
          setDeletingPage(null);
        }}
      />
    </Ctx.Provider>
  );
}

function SaveMark({ state }: { state: SaveState }) {
  return (
    <span aria-live="polite" className={cn("flex items-center gap-1.5 text-xs", state === "error" ? "text-destructive" : "text-muted-foreground")}>
      {state === "saving" && <><LoaderIcon className="size-3 animate-spin" /> Saving</>}
      {state === "dirty" && <><span className="bg-warning size-1.5 rounded-full" /> Unsaved</>}
      {state === "saved" && <><CheckIcon className="size-3" /> Saved</>}
      {state === "error" && "Not saved"}
    </span>
  );
}
