"use client";

import { ArrowLeftIcon, ArrowRightIcon, ChevronDownIcon, DownloadIcon, ListChecksIcon, MessageSquareIcon, Settings2Icon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/nx/empty-state";
import { SearchField } from "@/components/nx/search-field";
import { flatten, Outline, type ReportPick } from "@/components/reports/outline";
import { Paper } from "@/components/reports/paper";
import { ReportTemplatesDialog } from "@/components/reports/report-templates-dialog";
import { type PanelTab, SidePanel } from "@/components/reports/side-panel";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { CustomizeExport } from "@/components/reports/customize-export";
import { ApiError } from "@/lib/api";
import { downloadExport, useReportSection, useReportTree } from "@/lib/reports";
import { STATUS_LABEL } from "@/lib/review";
import { cn } from "@/lib/utils";

const ease = [0.23, 1, 0.32, 1] as const;

export default function ReportsPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { data: tree, isLoading } = useReportTree(slug);
  const flat = useMemo(() => (tree ? flatten(tree) : []), [tree]);
  const urlPick = params.get("t") ? { template: params.get("t")!, item: params.get("d") } : null;
  const pick: ReportPick | null = urlPick ?? (flat[0] ? { template: flat[0].template, item: flat[0].item } : null);
  const { data: section, isFetching } = useReportSection(slug, pick?.template ?? null, pick?.item ?? null);
  const [filter, setFilter] = useState("");
  const [term, setTerm] = useState<string | null>(null);
  const [tab, setTab] = useState<PanelTab>("answer");
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [customizing, setCustomizing] = useState(false);
  const [outlineOpen, setOutlineOpen] = useState(false);

  const at = flat.findIndex((f) => f.template === pick?.template && f.item === pick?.item);
  const here = at >= 0 ? flat[at] : null;
  const go = (p: ReportPick) => {
    setTerm(null);
    const q = new URLSearchParams({ t: p.template });
    if (p.item) q.set("d", p.item);
    router.replace(`${pathname}?${q}`, { scroll: false });
  };

  useEffect(() => {
    // [ and ] step through sections, as in a document viewer.
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, [contenteditable]") || e.metaKey || e.ctrlKey) return;
      if (e.key === "]" && at < flat.length - 1) go(flat[at + 1]);
      if (e.key === "[" && at > 0) go(flat[at - 1]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const download = async (as: "pdf" | "docx", whole: boolean, entityFields?: string[]) => {
    const key = `${as}-${whole}`;
    setBusy(key);
    const id = toast.loading(whole ? "Preparing the full report…" : "Preparing this section…");
    try {
      await downloadExport(slug, as, whole || !pick ? undefined : { template: pick.template, item: pick.item }, entityFields);
      toast.success("Downloaded", { id });
    } catch (e) {
      if (e instanceof ApiError && e.code === "plan_required") toast.dismiss(id);
      else toast.error(e instanceof Error ? e.message : "The export failed", { id });
    } finally {
      setBusy(null);
    }
  };

  if (isLoading) {
    return (
      <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)_18rem]">
        <Skeleton className="h-96 rounded-xl" />
        <Skeleton className="h-[70svh] rounded-xl" />
        <Skeleton className="hidden h-64 rounded-xl lg:block" />
      </div>
    );
  }
  if (!tree || flat.length === 0) {
    return (
      <EmptyState
        scene="documents"
        title="Your report starts with a review"
        description="Upload documents, give them a document type and review them. Each review becomes a section here, grouped into chapters."
        action={tree?.can_manage ? <Button variant="outline" className="h-8 text-sm" onClick={() => setChoosing(true)}>Add project-wide sections</Button> : null}
      />
    );
  }

  const chapters = tree.chapters.length;
  return (
    <div className="flex flex-col gap-6">
      <header className="nx-rise flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-heading text-[2rem]/none tracking-[-0.01em]">Report</h2>
          <p className="text-muted-foreground mt-1.5 text-sm">
            {flat.length} sections from {tree.documents} documents{chapters ? `, in ${chapters} chapter${chapters === 1 ? "" : "s"}` : ""}. Built from the reviews as they stand.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" className="h-8 text-sm" nativeButton={false} render={<Link href={`/projects/${slug}/reports/details`} />}>
            <ListChecksIcon data-icon="inline-start" /> Project details
          </Button>
          {tree.can_manage && (
            <Button variant="outline" className="h-8 text-sm" onClick={() => setChoosing(true)}>
              <Settings2Icon data-icon="inline-start" /> Sections
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button className="h-8 text-sm active:scale-[0.97]" disabled={!!busy} />}>
              <DownloadIcon data-icon="inline-start" /> Download <ChevronDownIcon data-icon="inline-end" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="text-muted-foreground text-xs">Full report</DropdownMenuLabel>
              <DropdownMenuItem onClick={() => download("pdf", true)}>PDF, with cover and contents</DropdownMenuItem>
              <DropdownMenuItem onClick={() => download("docx", true)}>Word document</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-muted-foreground text-xs">This section</DropdownMenuLabel>
              <DropdownMenuItem onClick={() => download("pdf", false)}>PDF</DropdownMenuItem>
              <DropdownMenuItem onClick={() => download("docx", false)}>Word document</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setCustomizing(true)}>Customize export…</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      <CustomizeExport project={slug} open={customizing} onOpenChange={setCustomizing} hasSection={!!pick} onDownload={(as, whole, fields) => download(as, whole, fields)} />

      <div className="grid items-start gap-6 lg:grid-cols-[16rem_minmax(0,1fr)] xl:grid-cols-[16rem_minmax(0,1fr)_19rem]">
        <div className="nx-rise flex flex-col gap-3 lg:sticky lg:top-4 lg:max-h-[calc(100svh-2rem)] lg:overflow-y-auto" style={{ ["--nx-delay" as string]: "60ms" }}>
          <button type="button" onClick={() => setOutlineOpen((o) => !o)} aria-expanded={outlineOpen} className="bg-card flex items-center gap-3 rounded-lg border px-3 py-2.5 text-left lg:hidden">
            <span className="min-w-0 flex-1">
              <span className="text-muted-foreground block text-xs">Section {at + 1} of {flat.length}</span>
              <span className="block truncate text-sm">{here?.subtitle ?? here?.title}</span>
            </span>
            <ChevronDownIcon className={cn("text-muted-foreground size-4 transition-transform duration-200", outlineOpen && "rotate-180")} />
          </button>
          <div className={cn("flex-col gap-3 lg:flex", outlineOpen ? "flex" : "hidden")}>
            <SearchField value={filter} onValueChange={setFilter} label="Find a section" className="w-full" />
            <Outline tree={tree} pick={pick} onPick={(p) => { go(p); setOutlineOpen(false); }} filter={filter} />
          </div>
        </div>

        <article className="nx-rise bg-card relative min-w-0 rounded-xl border shadow-[0_1px_0_oklch(0.2_0.03_264/0.04),0_24px_48px_-32px_oklch(0.2_0.05_264/0.25)]" style={{ ["--nx-delay" as string]: "120ms" }}>
          <div aria-hidden className={cn("bg-primary absolute inset-x-0 top-0 h-0.5 origin-left rounded-t-xl transition-transform duration-500", isFetching ? "scale-x-100 opacity-100" : "scale-x-0 opacity-0")} style={{ transitionTimingFunction: "var(--ease-out)" }} />
          <AnimatePresence mode="wait" initial={false}>
            {section && (
              <motion.div key={`${section.template.id}-${section.item?.id ?? "p"}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25, ease }} className="px-6 py-8 sm:px-12 sm:py-12">
                <header className="mb-8 border-b pb-6">
                  {here?.chapter && <p className="text-primary-text mb-2 text-[0.7rem] font-medium tracking-[0.1em] uppercase">{here.chapter}</p>}
                  <h1 className="font-heading text-[2.2rem]/[1.04] tracking-[-0.015em] text-balance sm:text-[2.7rem]">{section.template.name}</h1>
                  <div className="text-muted-foreground mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    {section.item ? (
                      <>
                        <span className="ref">{section.item.index}</span>
                        <span className="text-foreground">{section.item.name}</span>
                        <span>· {STATUS_LABEL[section.item.review_status]}</span>
                      </>
                    ) : (
                      <span>Whole project · {section.template.kind_label}</span>
                    )}
                    <button type="button" onClick={() => setTab("comments")} className="hover:text-foreground ml-auto inline-flex items-center gap-1.5 transition-colors xl:hidden">
                      <MessageSquareIcon className="size-3.5" /> {section.comments}
                    </button>
                  </div>
                </header>
                {section.pages.length ? (
                  <Paper section={section} active={term} onRef={(k) => { setTerm(k); setTab("answer"); }} />
                ) : (
                  <p className="text-muted-foreground py-10 text-center text-sm">Nothing in this template applies to this document yet.</p>
                )}
                <nav aria-label="Sections" className="mt-12 grid grid-cols-2 gap-3 border-t pt-6">
                  {at > 0 ? <StepLink dir="prev" label={flat[at - 1].subtitle ?? flat[at - 1].title} onClick={() => go(flat[at - 1])} /> : <span />}
                  {at < flat.length - 1 ? <StepLink dir="next" label={flat[at + 1].subtitle ?? flat[at + 1].title} onClick={() => go(flat[at + 1])} /> : <span />}
                </nav>
              </motion.div>
            )}
          </AnimatePresence>
        </article>

        {section && (
          <div className="nx-rise lg:col-span-2 xl:col-span-1" style={{ ["--nx-delay" as string]: "180ms" }}>
            <SidePanel project={slug} section={section} term={term} tab={tab} onTab={setTab} onCloseTerm={() => setTerm(null)} canManage={tree.can_manage} />
          </div>
        )}
      </div>
      <ReportTemplatesDialog project={slug} open={choosing} onOpenChange={setChoosing} />
    </div>
  );
}

function StepLink({ dir, label, onClick }: { dir: "prev" | "next"; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={cn("group hover:bg-muted/60 flex min-w-0 flex-col gap-0.5 rounded-lg p-3 transition-colors", dir === "next" && "items-end text-right")}>
      <span className="text-muted-foreground flex items-center gap-1 text-xs">
        {dir === "prev" && <ArrowLeftIcon className="size-3 transition-transform duration-200 group-hover:-translate-x-0.5" />}
        {dir === "prev" ? "Previous" : "Next"} <kbd className="ref text-[0.65rem] opacity-60">{dir === "prev" ? "[" : "]"}</kbd>
        {dir === "next" && <ArrowRightIcon className="size-3 transition-transform duration-200 group-hover:translate-x-0.5" />}
      </span>
      <span className="max-w-full truncate text-sm">{label}</span>
    </button>
  );
}
