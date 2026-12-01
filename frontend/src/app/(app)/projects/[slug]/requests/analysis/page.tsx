"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { ChoiceSelect } from "@/components/nx/choice-select";
import { EmptyState } from "@/components/nx/empty-state";
import { ListSkeleton } from "@/components/nx/list-skeleton";
import { StatusBadge } from "@/components/requests/parts";
import { api } from "@/lib/api";
import { type Rfi, plainMentions, rfiBase } from "@/lib/rfi";

function Cell({ value, onSave, placeholder }: { value: string; onSave: (v: string) => void; placeholder: string }) {
  const [v, setV] = useState(value);
  return (
    <textarea value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && onSave(v)} rows={2} className="hover:bg-muted/60 focus:bg-background focus:ring-ring/30 w-full resize-none rounded-md bg-transparent px-2 py-1 text-sm outline-none focus:ring-2" />
  );
}

function Analysis() {
  const { slug } = useParams<{ slug: string }>();
  const vendor = useSearchParams().get("vendor");
  const qc = useQueryClient();
  const { data, error, isLoading } = useQuery({ queryKey: ["rfi-analysis", slug, vendor], queryFn: () => api.get<Rfi[]>(`${rfiBase(slug)}/analysis${vendor ? `?vendor=${vendor}` : ""}`) });
  const save = useMutation({
    mutationFn: ({ n, body }: { n: number; body: Record<string, unknown> }) => api.patch<Rfi>(`${rfiBase(slug)}/${n}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["rfi-dashboard", slug] }),
  });
  if (error) return <EmptyState scene="lost" title="For your own team" description={error.message} />;
  if (isLoading) return <ListSkeleton rows={6} />;
  if (!data?.length) return <EmptyState scene="list" title="Nothing to assess yet" description="Assess requests here once they have answers: whether they meet the criteria, the risk and its weight." />;
  return (
    <div className="overflow-x-auto">
      <p className="text-muted-foreground mb-3 text-sm">Assess each answer against its criteria. Weights decide how much each request counts in a supplier&apos;s score.</p>
      <table className="w-full min-w-[78rem] text-sm">
        <thead>
          <tr className="text-muted-foreground border-b text-left text-xs">
            <th className="w-12 py-2 font-normal">#</th><th className="w-72 py-2 font-normal">Request</th><th className="w-72 py-2 font-normal">Approved answer</th><th className="w-56 py-2 font-normal">Assessment criteria</th>
            <th className="w-32 py-2 font-normal">Meets criteria</th><th className="w-28 py-2 font-normal">Risk rating</th><th className="w-20 py-2 font-normal">Weight</th><th className="w-56 py-2 font-normal">Notes</th><th className="w-56 py-2 font-normal">Recommendation</th>
          </tr>
        </thead>
        <tbody>
          {data.map((r) => (
            <tr key={r.id} className="border-b align-top last:border-0">
              <td className="ref text-muted-foreground py-3">#{r.number}</td>
              <td className="py-3 pr-4"><p className="font-medium">{r.question}</p><StatusBadge status={r.status} className="mt-1" /></td>
              <td className="text-muted-foreground py-3 pr-4">{r.accepted_answer ? plainMentions(r.accepted_answer.body) : "Not approved yet"}</td>
              <td className="py-2 pr-2"><Cell value={r.assessment_criteria} placeholder="Criteria" onSave={(v) => save.mutate({ n: r.number, body: { assessment_criteria: v } })} /></td>
              <td className="py-2 pr-2"><ChoiceSelect size="compact" value={r.meets_criteria ?? ""} onValueChange={(v) => save.mutate({ n: r.number, body: { meets_criteria: v } })} options={[{ value: "", label: "Not assessed" }, { value: "YES", label: "Yes" }, { value: "PARTIALLY", label: "Partially" }, { value: "NO", label: "No" }]} label="Meets criteria" className="w-full" /></td>
              <td className="py-2 pr-2"><ChoiceSelect size="compact" value={r.risk_rating ?? ""} onValueChange={(v) => save.mutate({ n: r.number, body: { risk_rating: v } })} options={[{ value: "", label: "None" }, { value: "LOW", label: "Low" }, { value: "MEDIUM", label: "Medium" }, { value: "HIGH", label: "High" }]} label="Risk rating" className="w-full" /></td>
              <td className="py-2 pr-2"><input inputMode="decimal" defaultValue={r.weight ?? ""} onBlur={(e) => e.target.value !== String(r.weight ?? "") && save.mutate({ n: r.number, body: { weight: e.target.value || null } })} className="ref hover:bg-muted/60 focus:ring-ring/30 w-full rounded-md bg-transparent px-2 py-1 outline-none focus:ring-2" placeholder="1" /></td>
              <td className="py-2 pr-2"><Cell value={r.notes ?? ""} placeholder="Notes" onSave={(v) => save.mutate({ n: r.number, body: { notes: v } })} /></td>
              <td className="py-2"><Cell value={r.recommendation ?? ""} placeholder="Recommendation" onSave={(v) => save.mutate({ n: r.number, body: { recommendation: v } })} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function AnalysisPage() {
  return <Suspense><Analysis /></Suspense>;
}
