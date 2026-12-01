"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Checkbox } from "@/components/ui/checkbox";
import { format, parseISO } from "date-fns";
import { ArchiveIcon, ArchiveRestoreIcon, Trash2Icon } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";

import { DatePicker } from "@/components/date-picker";
import { FormAlert, SubmitButton, TextField } from "@/components/form";
import { ChoiceSelect } from "@/components/nx/choice-select";
import { ConfirmDialog } from "@/components/nx/confirm-dialog";
import { EntitiesSection } from "@/components/entities/entities-section";
import { ImagePicker } from "@/components/settings/image-picker";
import { Button } from "@/components/ui/button";
import { SwitchRow } from "@/components/switch-row";
import { api } from "@/lib/api";
import { keys, useActiveOrg, useProject } from "@/lib/queries";
import { type Project, TRANSACTION_TYPES } from "@/lib/types";
import { formErrors } from "@/lib/use-form-error";

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="grid gap-x-12 gap-y-4 border-t py-8 first:border-t-0 first:pt-0 md:grid-cols-[16rem_minmax(0,1fr)]">
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-medium">{title}</h2>
        {description && <p className="text-muted-foreground text-sm text-pretty">{description}</p>}
      </div>
      <div className="max-w-xl">{children}</div>
    </section>
  );
}

function DetailsForm({ project }: { project: Project }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    name: project.name,
    transaction_type: project.transaction_type,
    industry: project.industry,
    sector: project.sector,
    target_date: project.target_date,
    review_date: project.review_date,
    ai_assistant_enabled: project.ai_assistant_enabled,
    show_index_to_clients: project.show_index_to_clients,
  });
  const save = useMutation({
    mutationFn: () => api.patch<Project>(`/projects/${project.id}`, form),
    meta: { silent: true },
    onSuccess: (p) => {
      qc.setQueryData(keys.project(project.slug), p);
      qc.invalidateQueries({ queryKey: ["projects"] });
      toast.success("Project saved");
    },
  });
  const { fields, message } = formErrors(save.error);
  const dirty = JSON.stringify(form) !== JSON.stringify({
    name: project.name,
    transaction_type: project.transaction_type,
    industry: project.industry,
    sector: project.sector,
    target_date: project.target_date,
    review_date: project.review_date,
    ai_assistant_enabled: project.ai_assistant_enabled,
    show_index_to_clients: project.show_index_to_clients,
  });

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
      className="flex flex-col gap-4"
    >
      <FormAlert message={message} />
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Cover image</span>
        <ImagePicker
          path={`/projects/${project.id}/cover`}
          url={project.cover_url}
          shape="cover"
          label="Cover"
          fallback={null}
          onChanged={() => { qc.invalidateQueries({ queryKey: keys.project(project.slug) }); qc.invalidateQueries({ queryKey: ["projects"] }); }}
          onRemove={() => api.delete(`/projects/${project.id}/cover`)}
        />
      </div>
      <TextField label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} error={fields.name} />
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Transaction type</span>
        <ChoiceSelect
          value={form.transaction_type}
          onValueChange={(v) => setForm({ ...form, transaction_type: v })}
          options={TRANSACTION_TYPES}
          label="Transaction type"
          className="h-9 w-full sm:w-72"
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Industry" value={form.industry} onChange={(e) => setForm({ ...form, industry: e.target.value })} placeholder="e.g. Logistics" />
        <TextField label="Sector" value={form.sector} onChange={(e) => setForm({ ...form, sector: e.target.value })} placeholder="e.g. Freight forwarding" />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Target date</span>
        <DatePicker
          selected={form.target_date ? parseISO(form.target_date) : null}
          onSelect={(d) => setForm({ ...form, target_date: d ? format(d, "yyyy-MM-dd") : null })}
          placeholder="No target date"
          className="h-9 w-full justify-start text-sm sm:w-72"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Review date</span>
        <DatePicker
          selected={form.review_date ? parseISO(form.review_date) : null}
          onSelect={(d) => setForm({ ...form, review_date: d ? format(d, "yyyy-MM-dd") : null })}
          placeholder="No review date"
          className="h-9 w-full justify-start text-sm sm:w-72"
        />
        <p className="text-muted-foreground text-xs">When the project&apos;s material is next due for a check. It shows among upcoming deadlines.</p>
      </div>
      <SwitchRow className="border-t pt-4" title="AI assistant" hint="Suggest answers to requests from the data room, with citations." checked={form.ai_assistant_enabled} onCheckedChange={(v) => setForm({ ...form, ai_assistant_enabled: v })} />
      <SwitchRow title="Show the data room index to clients" hint="Clients see the folder structure, not just what is shared with them." checked={form.show_index_to_clients} onCheckedChange={(v) => setForm({ ...form, show_index_to_clients: v })} />
      <div className="pt-2">
        <SubmitButton pending={save.isPending} disabled={!dirty || !form.name.trim()} className="h-8">
          Save changes
        </SubmitButton>
      </div>
    </form>
  );
}

export default function ProjectSettings() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const { data: project } = useProject(slug);
  const { data: org } = useActiveOrg();
  const [confirm, setConfirm] = useState<"archive" | "delete" | null>(null);

  const action = useMutation({
    mutationFn: (a: "archive" | "restore") => api.post<Project>(`/projects/${project!.id}/${a}`),
    onSuccess: (_p, a) => {
      qc.invalidateQueries({ queryKey: keys.project(slug) });
      qc.invalidateQueries({ queryKey: ["projects"] });
      setConfirm(null);
      toast.success(a === "archive" ? "Project archived" : "Project restored");
    },
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/projects/${project!.id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      toast.success("Project deleted");
      router.replace("/projects");
    },
  });

  if (!project) return null;
  if (!project.access?.is_manager) {
    return <p className="text-muted-foreground text-sm">Only project managers can change these settings.</p>;
  }
  const isOrgManager = org?.role === "OWNER" || org?.role === "ADMIN";

  return (
    <div className="max-w-6xl">
      <Section title="Project details" description="What the project is and when it should be done.">
        {project.is_archived ? (
          <p className="text-muted-foreground text-sm">Restore the project to edit its details.</p>
        ) : (
          <DetailsForm key={project.updated_at} project={project} />
        )}
      </Section>

      <Section title="Entities" description="The people and organizations that are parties to this deal. Reviews pick them by name; reports can print their details.">
        <EntitiesSection project={slug} disabled={project.is_archived} />
      </Section>

      <Section title="Review templates" description="The checklists documents are reviewed against. Each applies to the document types it names.">
        <ReviewTemplates slug={slug} disabled={project.is_archived} />
      </Section>

      <Section
        title={project.is_archived ? "Restore" : "Archive"}
        description="An archived project stays readable for everyone on it, but nothing in it can change."
      >
        {project.is_archived ? (
          <Button variant="outline" className="h-8 px-3 text-sm" disabled={action.isPending} onClick={() => action.mutate("restore")}>
            <ArchiveRestoreIcon data-icon="inline-start" /> Restore project
          </Button>
        ) : (
          <Button
            variant="outline"
            className="text-destructive hover:text-destructive h-8 px-3 text-sm"
            onClick={() => setConfirm("archive")}
          >
            <ArchiveIcon data-icon="inline-start" /> Archive project
          </Button>
        )}
      </Section>

      {isOrgManager && (
        <Section title="Delete" description="Removes the project for everyone. Owners and admins only.">
          <Button
            variant="outline"
            className="text-destructive hover:text-destructive h-8 px-3 text-sm"
            onClick={() => setConfirm("delete")}
          >
            <Trash2Icon data-icon="inline-start" /> Delete project
          </Button>
        </Section>
      )}

      <ConfirmDialog
        open={confirm === "archive"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={`Archive ${project.name}?`}
        description="Everyone keeps read access, but no one can upload, answer or change anything until it's restored."
        word="archive"
        confirmLabel="Archive project"
        pending={action.isPending}
        onConfirm={() => action.mutate("archive")}
      />
      <ConfirmDialog
        open={confirm === "delete"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={`Delete ${project.name}?`}
        description="The project, its data room and every request in it disappear for everyone. Due support can restore it if it was a mistake."
        word={project.name}
        confirmLabel="Delete project"
        pending={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </div>
  );
}

type TemplateRow = { id: string; name: string; system: boolean; document_types: string[]; on: boolean };

function ReviewTemplates({ slug, disabled }: { slug: string; disabled: boolean }) {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["project-templates", slug], queryFn: () => api.get<{ customized: boolean; templates: TemplateRow[] }>(`/projects/${slug}/templates`) });
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const current = picked ?? new Set((data?.templates ?? []).filter((t) => t.on).map((t) => t.id));
  const save = useMutation({
    mutationFn: () => api.put(`/projects/${slug}/templates`, { template_ids: [...current] }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["project-templates", slug] });
      setPicked(null);
      toast.success("Review templates saved");
    },
  });
  if (!data) return null;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted-foreground text-xs">{data.customized ? `${current.size} of ${data.templates.length} in use.` : "All review templates are in use until you choose."}</p>
      <ul className="flex max-h-80 flex-col overflow-y-auto rounded-lg border">
        {data.templates.map((t) => {
          const on = current.has(t.id);
          return (
            <li key={t.id} className="border-b last:border-0">
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                disabled={disabled}
                onClick={() => { const n = new Set(current); if (on) n.delete(t.id); else n.add(t.id); setPicked(n); }}
                className="hover:bg-muted/50 flex w-full items-center gap-3 px-3 py-2 text-left"
              >
                <Checkbox checked={on} tabIndex={-1} aria-hidden className="pointer-events-none" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{t.name}</span>
                  <span className="text-muted-foreground block truncate text-xs">{t.document_types.length ? t.document_types.join(", ") : "Fallback for untyped documents"}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div>
        <Button className="h-8 px-3 text-sm" disabled={!picked || save.isPending || disabled} onClick={() => save.mutate()}>Save templates</Button>
      </div>
    </div>
  );
}
