"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2Icon, ClipboardListIcon, SendIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/nx/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { api } from "@/lib/api";
import { relativeDay } from "@/lib/format";
import { rfiBase } from "@/lib/rfi";

interface Q {
  kind: "set" | "template"; id: string; name: string; total: number; answered: number; approved: number; submitted_at: string | null;
  submissions?: { user: { id: string; name: string; email: string }; submitted_at: string }[];
}

/** The questionnaires behind this project's requests. Vendors and clients submit each
 *  once they've answered it; managers see who has. */
export function Questionnaires({ project }: { project: string }) {
  const qc = useQueryClient();
  const key = ["rfi-questionnaires", project];
  const { data } = useQuery({ queryKey: key, queryFn: () => api.get<{ questionnaires: Q[]; can_submit: boolean }>(`${rfiBase(project)}/questionnaires`) });
  const [confirm, setConfirm] = useState<Q | null>(null);
  const submit = useMutation({
    mutationFn: (q: Q) => api.post(`${rfiBase(project)}/questionnaires/submit`, q.kind === "set" ? { set_id: q.id } : { template_id: q.id }),
    onSuccess: (_r, q) => { qc.invalidateQueries({ queryKey: key }); toast.success(`${q.name} submitted`); setConfirm(null); },
  });
  if (!data?.questionnaires.length) return null;

  return (
    <section aria-label="Questionnaires" className="flex flex-col gap-2">
      <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {data.questionnaires.map((q) => {
          const pct = q.total ? Math.round((q.answered / q.total) * 100) : 0;
          return (
            <li key={`${q.kind}-${q.id}`} className="flex flex-col gap-3 rounded-xl border p-3.5">
              <div className="flex items-start gap-2.5">
                <ClipboardListIcon className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{q.name}</p>
                  <p className="text-muted-foreground text-xs">{q.answered} of {q.total} answered · {q.approved} approved</p>
                </div>
              </div>
              <span className="bg-muted h-1.5 overflow-hidden rounded-full" aria-label={`${pct}% answered`}><span className="bg-foreground/70 block h-full origin-left rounded-full" style={{ transform: `scaleX(${pct / 100})` }} /></span>
              {data.can_submit ? (
                q.submitted_at ? (
                  <p className="inline-flex items-center gap-1.5 text-sm text-[oklch(0.45_0.14_150)] dark:text-success"><CheckCircle2Icon className="size-4" /> Submitted {relativeDay(q.submitted_at)}</p>
                ) : (
                  <Button className="h-8 w-fit text-sm" onClick={() => setConfirm(q)}><SendIcon data-icon="inline-start" /> Submit responses</Button>
                )
              ) : (
                <Popover>
                  <PopoverTrigger render={<button type="button" className="text-muted-foreground hover:text-foreground w-fit text-left text-xs underline-offset-4 hover:underline" />}>
                    {q.submissions?.length ? `Submitted by ${q.submissions.length}` : "Not submitted yet"}
                  </PopoverTrigger>
                  {!!q.submissions?.length && (
                    <PopoverContent align="start" className="w-72 p-2">
                      <ul className="flex flex-col">{q.submissions.map((s) => <li key={s.user.id} className="flex justify-between gap-3 px-2 py-1.5 text-sm"><span className="truncate">{s.user.name}</span><span className="text-muted-foreground shrink-0 text-xs">{relativeDay(s.submitted_at)}</span></li>)}</ul>
                    </PopoverContent>
                  )}
                </Popover>
              )}
            </li>
          );
        })}
      </ul>
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={`Submit ${confirm?.name ?? "this questionnaire"}?`}
        description={confirm && confirm.answered < confirm.total ? `${confirm.total - confirm.answered} of its ${confirm.total} requests have no answer yet. The team is told you've finished; you can still answer follow-up questions.` : "The team is told you've finished. You can still answer follow-up questions."}
        confirmLabel="Submit responses"
        destructive={false}
        pending={submit.isPending}
        onConfirm={() => confirm && submit.mutate(confirm)}
      />
    </section>
  );
}
