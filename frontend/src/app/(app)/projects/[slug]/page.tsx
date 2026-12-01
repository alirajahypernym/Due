"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { PencilIcon } from "lucide-react";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { PersonAvatar } from "@/components/nx/person-avatar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { longDate, relativeDay } from "@/lib/format";
import { keys, useProject, useTeams } from "@/lib/queries";
import type { Project } from "@/lib/types";

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

function Description({ project }: { project: Project }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(project.description);
  const save = useMutation({
    mutationFn: () => api.patch<Project>(`/projects/${project.id}`, { description: text }),
    onSuccess: (p) => {
      qc.setQueryData(keys.project(project.slug), p);
      setEditing(false);
      toast.success("Description saved");
    },
  });
  const canEdit = project.access?.is_manager && !project.is_archived;

  if (editing) {
    return (
      <div className="flex flex-col gap-2">
        <Textarea
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save.mutate();
            if (e.key === "Escape") {
              setText(project.description);
              setEditing(false);
            }
          }}
          placeholder="What is this project for, who is involved, and what does done look like?"
          className="min-h-32 text-sm md:text-sm"
        />
        <div className="flex items-center gap-2">
          <Button className="h-7 px-2.5 text-sm" disabled={save.isPending} onClick={() => save.mutate()}>
            Save
          </Button>
          <Button
            variant="ghost"
            className="h-7 px-2.5 text-sm"
            onClick={() => {
              setText(project.description);
              setEditing(false);
            }}
          >
            Cancel
          </Button>
          <span className="text-muted-foreground ml-auto hidden text-xs sm:block">⌘ Enter to save · Esc to cancel</span>
        </div>
      </div>
    );
  }
  return project.description ? (
    <div className="group relative">
      <p className="text-sm/relaxed whitespace-pre-line text-pretty">{project.description}</p>
      {canEdit && (
        <Button variant="ghost" size="sm" className="text-muted-foreground mt-2 text-xs" onClick={() => setEditing(true)}>
          <PencilIcon data-icon="inline-start" /> Edit description
        </Button>
      )}
    </div>
  ) : canEdit ? (
    <button
      type="button"
      onClick={() => setEditing(true)}
      className="text-muted-foreground hover:border-foreground/25 hover:text-foreground w-full rounded-lg border border-dashed px-4 py-6 text-left text-sm transition-colors"
    >
      Add a description so everyone knows what this project is for…
    </button>
  ) : (
    <p className="text-muted-foreground text-sm">No description yet.</p>
  );
}

function Progress({ slug }: { slug: string }) {
  const { data } = useQuery({
    queryKey: ["metrics", slug],
    queryFn: () => api.get<{ documents: number; review: { TO_REVIEW: number; IN_PROGRESS: number; REVIEWED: number }; open_risks: number }>(`/projects/${slug}/metrics`),
  });
  if (!data) return null;
  const total = data.documents || 1;
  const parts = [
    { k: "REVIEWED", l: "Reviewed", v: data.review.REVIEWED, c: "bg-[oklch(0.627_0.194_149)]" },
    { k: "IN_PROGRESS", l: "In progress", v: data.review.IN_PROGRESS, c: "bg-primary" },
    { k: "TO_REVIEW", l: "To review", v: data.review.TO_REVIEW, c: "bg-foreground/15" },
  ];
  return (
    <section aria-labelledby="progress" className="nx-rise flex flex-col gap-4" style={{ ["--nx-delay" as string]: "30ms" }}>
      <div className="rule-lead flex items-baseline justify-between pb-3">
        <h2 id="progress" className="text-base font-medium">Progress</h2>
        <Link href={`/projects/${slug}/review`} className="text-muted-foreground hover:text-foreground text-sm underline-offset-4 hover:underline">Open reviews</Link>
      </div>
      {data.documents === 0 ? (
        <p className="text-muted-foreground text-sm">No documents yet. <Link className="text-primary-text underline-offset-4 hover:underline" href={`/projects/${slug}/data-room`}>Upload to the data room</Link> to start reviewing.</p>
      ) : (
        <>
          <p className="flex items-baseline gap-2">
            <span className="font-heading text-[2.4rem]/[0.95]">{data.review.REVIEWED}</span>
            <span className="text-muted-foreground text-sm">of {data.documents} documents reviewed · {data.open_risks} open risk{data.open_risks === 1 ? "" : "s"}</span>
          </p>
          <div className="bg-muted flex h-2 overflow-hidden rounded-full">
            {parts.map((p) => <span key={p.k} className={`nx-grow h-full ${p.c}`} style={{ width: `${(p.v / total) * 100}%` }} />)}
          </div>
          <ul className="text-muted-foreground flex flex-wrap gap-x-5 gap-y-1 text-xs">
            {parts.map((p) => (
              <li key={p.k} className="inline-flex items-center gap-1.5"><span className={`size-2 rounded-full ${p.c}`} />{p.l} {p.v}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export default function ProjectOverview() {
  const { slug } = useParams<{ slug: string }>();
  const { data: project } = useProject(slug);
  const { data: teams } = useTeams(slug);
  if (!project) return null;

  return (
    <div className="grid max-w-6xl gap-x-16 gap-y-12 xl:grid-cols-[minmax(0,1fr)_15rem]">
      <div className="flex flex-col gap-12">
        <Progress slug={slug} />
        <section aria-labelledby="about" className="nx-rise flex flex-col gap-4" style={{ ["--nx-delay" as string]: "60ms" }}>
          <h2 id="about" className="rule-lead pb-3 text-base font-medium">
            About this project
          </h2>
          <Description key={project.updated_at} project={project} />
        </section>

        <section aria-labelledby="details" className="nx-rise flex flex-col gap-4" style={{ ["--nx-delay" as string]: "120ms" }}>
          <h2 id="details" className="rule-lead pb-3 text-base font-medium">
            Details
          </h2>
          <dl className="grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-3">
            <Fact label="Transaction type">{project.transaction_type_label}</Fact>
            <Fact label="Industry">{project.industry || <span className="text-muted-foreground">Not set</span>}</Fact>
            <Fact label="Sector">{project.sector || <span className="text-muted-foreground">Not set</span>}</Fact>
            <Fact label="Target date">
              {project.target_date ? longDate(project.target_date) : <span className="text-muted-foreground">Not set</span>}
            </Fact>
            <Fact label="Created">{relativeDay(project.created_at)}</Fact>
            <Fact label="Created by">{project.creator.name}</Fact>
          </dl>
        </section>
      </div>

      <aside className="nx-rise flex flex-col gap-8 text-sm" style={{ ["--nx-delay" as string]: "160ms" }}>
        <div className="flex flex-col gap-3">
          <h2 className="text-muted-foreground text-sm">People</h2>
          <ul className="flex flex-col gap-2.5">
            {project.people.map((p) => (
              <li key={p.id} className="flex items-center gap-2.5">
                <PersonAvatar name={p.name} size="sm" personId={p.id} />
                <span className="min-w-0">
                  <span className="block truncate">{p.name}</span>
                  <span className="text-muted-foreground block truncate text-xs">{p.email}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        {teams && (
          <div className="flex flex-col gap-3">
            <h2 className="text-muted-foreground text-sm">Teams</h2>
            <ul className="flex flex-col gap-1.5">
              {teams.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2">
                  <span className="truncate">{t.name}</span>
                  <span className="text-muted-foreground text-xs">
                    {t.members.length} {t.members.length === 1 ? "person" : "people"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>
    </div>
  );
}
