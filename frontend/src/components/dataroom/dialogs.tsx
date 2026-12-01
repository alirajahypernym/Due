"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckIcon, ChevronRightIcon, FolderIcon, HomeIcon, LockIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormAlert, SubmitButton, TextField } from "@/components/form";
import { ChoiceSelect } from "@/components/nx/choice-select";
import { DialogCancel } from "@/components/nx/dialog-cancel";
import { PersonAvatar } from "@/components/nx/person-avatar";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { type Listing, type RoomItem, roomBase, roomKeys, useDocumentTypes, useRoomPeople } from "@/lib/dataroom";
import { useTeams } from "@/lib/queries";
import { formErrors } from "@/lib/use-form-error";
import { cn } from "@/lib/utils";

type Base = { project: string; open: boolean; onOpenChange: (o: boolean) => void };

function useInvalidate(project: string) {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: roomKeys.all(project) });
}

/** New folder, new placeholder or rename: one name field. */
export function NameDialog({
  project,
  open,
  onOpenChange,
  mode,
  parentId,
  item,
}: Base & { mode: "folder" | "placeholder" | "rename"; parentId: string | null; item?: RoomItem }) {
  const invalidate = useInvalidate(project);
  const [name, setName] = useState(item?.name ?? "");
  const [typeId, setTypeId] = useState("");
  const { data: types } = useDocumentTypes(project);
  const save = useMutation({
    mutationFn: () =>
      mode === "rename"
        ? api.put<RoomItem>(`${roomBase(project)}/items/${item!.id}/name`, { name })
        : mode === "folder"
          ? api.post<RoomItem>(`${roomBase(project)}/folders`, { name, parent_id: parentId })
          : api.post<RoomItem>(`${roomBase(project)}/placeholders`, { name, parent_id: parentId, document_type_id: typeId || null }),
    meta: { silent: true },
    onSuccess: (it) => {
      invalidate();
      onOpenChange(false);
      setName("");
      toast.success(mode === "rename" ? `Renamed to ${it.name}` : `${it.name} created`);
    },
  });
  const { fields, message } = formErrors(save.error);
  const title = { folder: "New folder", placeholder: "New placeholder", rename: `Rename ${item?.kind ?? ""}` }[mode];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-5 sm:max-w-md">
        <DialogHeader className="gap-1">
          <DialogTitle className="text-lg">{title}</DialogTitle>
          {mode === "placeholder" && (
            <DialogDescription className="text-sm">
              A placeholder names a document you expect. Whoever can upload here fills it.
            </DialogDescription>
          )}
        </DialogHeader>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <FormAlert message={message} />
          <TextField
            label="Name"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onFocus={(e) => {
              if (mode === "rename" && item?.kind === "file") {
                const dot = e.target.value.lastIndexOf(".");
                if (dot > 0) e.target.setSelectionRange(0, dot);
              } else e.target.select();
            }}
            error={fields.name}
          />
          {mode === "placeholder" && (
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Document type</span>
              <ChoiceSelect
                value={typeId}
                onValueChange={setTypeId}
                options={[{ value: "", label: "None" }, ...(types ?? []).map((t) => ({ value: t.id, label: t.name }))]}
                label="Document type"
                className="h-9 w-full"
              />
            </div>
          )}
          <DialogFooter className="items-center">
            <DialogCancel disabled={save.isPending} />
            <SubmitButton pending={save.isPending} disabled={!name.trim() || (mode === "rename" && name === item?.name)} className="h-8">
              {mode === "rename" ? "Rename" : "Create"}
            </SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Move: browse folders and pick a destination. */
export function MoveDialog({ project, open, onOpenChange, item }: Base & { item: RoomItem }) {
  const invalidate = useInvalidate(project);
  const [at, setAt] = useState<string | null>(null);
  const { data } = useQuery({
    queryKey: [...roomKeys.items(project, at), "move"],
    queryFn: () => api.get<Listing>(`${roomBase(project)}/items${at ? `?parent=${at}` : ""}`),
    enabled: open,
  });
  const move = useMutation({
    mutationFn: () => api.put(`${roomBase(project)}/items/${item.id}/parent`, { parent_id: at }),
    onSuccess: () => {
      invalidate();
      onOpenChange(false);
      toast.success(`Moved ${item.name}`);
    },
  });
  const folders = (data?.items ?? []).filter((i) => i.kind === "folder" && i.id !== item.id);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-4 sm:max-w-md">
        <DialogHeader className="gap-1">
          <DialogTitle className="text-lg">Move “{item.name}”</DialogTitle>
          <DialogDescription className="text-sm">Open a folder, then move the item into it.</DialogDescription>
        </DialogHeader>
        <nav className="text-muted-foreground flex flex-wrap items-center gap-1 text-sm">
          <button className="hover:text-foreground inline-flex items-center gap-1" onClick={() => setAt(null)}>
            <HomeIcon className="size-3.5" /> Data room
          </button>
          {data?.breadcrumbs.map((b) => (
            <span key={b.id} className="inline-flex items-center gap-1">
              <ChevronRightIcon className="size-3 opacity-60" />
              <button className="hover:text-foreground max-w-40 truncate" onClick={() => setAt(b.id)}>
                {b.name}
              </button>
            </span>
          ))}
        </nav>
        <ul className="-mx-1 flex h-64 flex-col overflow-y-auto rounded-md border p-1">
          {folders.length === 0 && <li className="text-muted-foreground p-3 text-sm">No folders here.</li>}
          {folders.map((f) => (
            <li key={f.id}>
              <button
                onClick={() => setAt(f.id)}
                className="hover:bg-muted flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm transition-colors"
              >
                <FolderIcon className="text-muted-foreground size-4" />
                <span className="min-w-0 flex-1 truncate">{f.name}</span>
                <ChevronRightIcon className="text-muted-foreground size-3.5" />
              </button>
            </li>
          ))}
        </ul>
        <DialogFooter className="items-center">
          <DialogCancel disabled={move.isPending} />
          <SubmitButton
            type="button"
            pending={move.isPending}
            disabled={!data?.can_manage || at === item.parent_id}
            className="h-8"
            onClick={() => move.mutate()}
          >
            Move here
          </SubmitButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function DocumentTypeDialog({ project, open, onOpenChange, item }: Base & { item: RoomItem }) {
  const invalidate = useInvalidate(project);
  const { data: types } = useDocumentTypes(project);
  const [q, setQ] = useState("");
  const set = useMutation({
    mutationFn: (id: string | null) => api.put(`${roomBase(project)}/items/${item.id}/document-type`, { document_type_id: id }),
    onSuccess: () => {
      invalidate();
      onOpenChange(false);
      toast.success("Document type saved");
    },
  });
  const shown = (types ?? []).filter((t) => t.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-4 sm:max-w-md">
        <DialogHeader className="gap-1">
          <DialogTitle className="text-lg">Document type</DialogTitle>
          <DialogDescription className="text-sm">The type decides which review checklist applies to “{item.name}”.</DialogDescription>
        </DialogHeader>
        <input
          autoFocus
          placeholder="Search types"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="border-input focus-visible:border-ring focus-visible:ring-ring/30 h-9 rounded-md border bg-transparent px-3 text-sm outline-none focus-visible:ring-2"
        />
        <ul className="-mx-1 flex h-72 flex-col overflow-y-auto">
          <li>
            <button
              onClick={() => set.mutate(null)}
              className="hover:bg-muted text-muted-foreground flex w-full items-center rounded-md px-2.5 py-2 text-left text-sm"
            >
              No type
            </button>
          </li>
          {shown.map((t) => {
            const on = item.document_type?.id === t.id;
            return (
              <li key={t.id}>
                <button
                  onClick={() => set.mutate(t.id)}
                  className={cn("hover:bg-muted flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm", on && "font-medium")}
                >
                  <span className="min-w-0 flex-1">{t.name}</span>
                  {on && <CheckIcon className="text-primary-text size-4" />}
                </button>
              </li>
            );
          })}
          {shown.length === 0 && <li className="text-muted-foreground p-3 text-sm">Nothing matches.</li>}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

export function AssigneesDialog({ project, open, onOpenChange, item }: Base & { item: RoomItem }) {
  const invalidate = useInvalidate(project);
  const { data: people } = useRoomPeople(project, open);
  const [picked, setPicked] = useState<string[]>((item.assignees ?? []).map((p) => p.id));
  const save = useMutation({
    mutationFn: () => api.put(`${roomBase(project)}/items/${item.id}/assignees`, { user_ids: picked }),
    onSuccess: () => {
      invalidate();
      onOpenChange(false);
      toast.success("Reviewers saved");
    },
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-4 sm:max-w-md">
        <DialogHeader className="gap-1">
          <DialogTitle className="text-lg">Assign for review</DialogTitle>
          <DialogDescription className="text-sm">{item.kind === "folder" ? `Every file in “${item.name}” and its subfolders goes to the people you choose.` : <>Reviewers can open “{item.name}” even if their team can&apos;t see its folder.</>}</DialogDescription>
        </DialogHeader>
        <ul className="-mx-1 flex max-h-72 flex-col overflow-y-auto">
          {(people ?? []).map((p) => {
            const on = picked.includes(p.id);
            return (
              <li key={p.id}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => setPicked((cur) => (on ? cur.filter((x) => x !== p.id) : [...cur, p.id]))}
                  className="hover:bg-muted flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left"
                >
                  <Checkbox checked={on} tabIndex={-1} aria-hidden className="pointer-events-none" />
                  <PersonAvatar name={p.name} size="sm" personId={p.id} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm">{p.name}</span>
                    <span className="text-muted-foreground block truncate text-xs">{p.email}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <DialogFooter className="items-center">
          <DialogCancel disabled={save.isPending} />
          <SubmitButton type="button" pending={save.isPending} className="h-8" onClick={() => save.mutate()}>
            Save reviewers
          </SubmitButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type Entry = { team_id: string; actions: string[] };
const ACTIONS = [
  { id: "view", label: "View" },
  { id: "download", label: "Download" },
  { id: "upload", label: "Upload", folderOnly: true },
  { id: "manage", label: "Manage" },
];

export function AccessDialog({ project, open, onOpenChange, item }: Base & { item: RoomItem }) {
  const invalidate = useInvalidate(project);
  const qc = useQueryClient();
  const { data: teams } = useTeams(project);
  const { data: access } = useQuery({
    queryKey: roomKeys.access(project, item.id),
    queryFn: () => api.get<{ own: Entry[]; inherited: (Entry & { from_name: string })[] }>(`${roomBase(project)}/items/${item.id}/access`),
    enabled: open,
  });
  const [draft, setDraft] = useState<Record<string, string[]> | null>(null);
  const own: Record<string, string[]> = draft ?? Object.fromEntries((access?.own ?? []).map((e) => [e.team_id, e.actions]));
  const save = useMutation({
    mutationFn: () =>
      api.put(`${roomBase(project)}/items/${item.id}/access`, {
        entries: Object.entries(own)
          .filter(([, a]) => a.length)
          .map(([team_id, actions]) => ({ team_id, actions })),
      }),
    meta: { silent: true },
    onSuccess: () => {
      invalidate();
      qc.invalidateQueries({ queryKey: roomKeys.access(project, item.id) });
      onOpenChange(false);
      toast.success("Access saved");
    },
  });
  const toggle = (team: string, action: string, on: boolean) => {
    const cur = new Set(own[team] ?? []);
    if (on) {
      cur.add(action);
      if (action === "download") cur.add("view");
      if (action === "manage") ["view", "download", ...(item.kind === "folder" ? ["upload"] : [])].forEach((a) => cur.add(a));
    } else {
      cur.delete(action);
      if (action === "view") cur.delete("download");
      if (action !== "manage") cur.delete("manage");
    }
    setDraft({ ...own, [team]: [...cur] });
  };
  const { message } = formErrors(save.error);
  const others = (teams ?? []).filter((t) => !t.is_managers);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-4 sm:max-w-xl">
        <DialogHeader className="gap-1">
          <DialogTitle className="text-lg">Access to “{item.name}”</DialogTitle>
          <DialogDescription className="text-sm">
            What each team can do here{item.kind === "folder" ? " and in everything inside" : ""}. Managers always have full access.
          </DialogDescription>
        </DialogHeader>
        <FormAlert message={message} />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-muted-foreground border-b text-xs">
                <th className="py-2 text-left font-normal">Team</th>
                {ACTIONS.filter((a) => item.kind === "folder" || !a.folderOnly).map((a) => (
                  <th key={a.id} className="w-20 py-2 text-center font-normal">
                    {a.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="border-b">
                <td className="py-2.5">
                  <span className="inline-flex items-center gap-1.5">
                    <LockIcon className="text-muted-foreground size-3.5" /> Managers
                  </span>
                </td>
                {ACTIONS.filter((a) => item.kind === "folder" || !a.folderOnly).map((a) => (
                  <td key={a.id} className="text-center">
                    <Checkbox checked disabled />
                  </td>
                ))}
              </tr>
              {others.map((t) => {
                const inherited = access?.inherited.filter((e) => e.team_id === t.id) ?? [];
                const flagged = t.flags.includes("viewAllItems");
                return (
                  <tr key={t.id} className="border-b last:border-0">
                    <td className="py-2.5">
                      <span className="block">{t.name}</span>
                      {(inherited.length > 0 || flagged) && (
                        <span className="text-muted-foreground block text-xs">
                          {flagged ? "Sees every item (team setting)" : `Also from ${inherited.map((e) => e.from_name).join(", ")}`}
                        </span>
                      )}
                    </td>
                    {ACTIONS.filter((a) => item.kind === "folder" || !a.folderOnly).map((a) => (
                      <td key={a.id} className="text-center">
                        <Checkbox
                          checked={(own[t.id] ?? []).includes(a.id)}
                          onCheckedChange={(v) => toggle(t.id, a.id, !!v)}
                          aria-label={`${a.label} for ${t.name}`}
                        />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <DialogFooter className="items-center">
          <DialogCancel disabled={save.isPending} />
          <SubmitButton type="button" pending={save.isPending} className="h-8" disabled={!draft} onClick={() => save.mutate()}>
            Save access
          </SubmitButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
