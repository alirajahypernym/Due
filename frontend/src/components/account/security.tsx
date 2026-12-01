"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckIcon, CopyIcon, DownloadIcon, FingerprintIcon, KeyRoundIcon, LaptopIcon, LogOutIcon, PencilIcon, ShieldCheckIcon, SmartphoneIcon, Trash2Icon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { FormAlert, PasswordField, SubmitButton } from "@/components/form";
import { ConfirmDialog } from "@/components/nx/confirm-dialog";
import { DialogCancel } from "@/components/nx/dialog-cancel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, api } from "@/lib/api";
import { ago } from "@/lib/format";
import { createPasskey, deviceName, passkeysSupported, useSecurity } from "@/lib/security";
import { triggerDownload } from "@/lib/dataroom";
import { formErrors } from "@/lib/use-form-error";
import { cn } from "@/lib/utils";

const ease = [0.23, 1, 0.32, 1] as const;

// -- "confirm it's you" before sensitive changes ---------------------------------

function useReauth() {
  const [pending, setPending] = useState<(() => void) | null>(null);
  /** Runs `fn`; if the server wants a fresh confirmation, asks for it and runs `fn` again. */
  const guard = (fn: () => Promise<unknown>) => async () => {
    try {
      await fn();
    } catch (e) {
      if (e instanceof ApiError && e.code === "reauth_required") setPending(() => () => void fn().catch((err) => toast.error(err.message)));
      else toast.error(e instanceof Error ? e.message : "That didn't work.");
    }
  };
  return { guard, pending, clear: () => setPending(null) };
}

function ReauthDialog({ open, onDone, onCancel, hasPassword, hasTotp }: { open: boolean; onDone: () => void; onCancel: () => void; hasPassword: boolean; hasTotp: boolean }) {
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const confirm = useMutation({
    mutationFn: () => api.post("/auth/reauth", hasPassword ? { password } : { code }),
    meta: { silent: true },
    onSuccess: () => { setPassword(""); setCode(""); onDone(); },
  });
  const { message } = formErrors(confirm.error);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onCancel()}>
      <DialogContent className="gap-5 sm:max-w-sm">
        <DialogHeader className="gap-1">
          <DialogTitle className="text-lg">Confirm it&apos;s you</DialogTitle>
          <DialogDescription className="text-sm">{hasPassword ? "Enter your password" : "Enter a code from your authenticator app"} to change your sign-in security. You won&apos;t be asked again for ten minutes.</DialogDescription>
        </DialogHeader>
        <form noValidate className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); confirm.mutate(); }}>
          <FormAlert message={message} />
          {hasPassword ? (
            <PasswordField label="Password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
          ) : hasTotp ? (
            <CodeInput value={code} onChange={setCode} onComplete={() => confirm.mutate()} />
          ) : null}
          <DialogFooter className="items-center"><DialogCancel disabled={confirm.isPending} /><SubmitButton pending={confirm.isPending} disabled={hasPassword ? !password : code.length !== 6} className="h-8">Confirm</SubmitButton></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CodeInput({ value, onChange, onComplete, invalid }: { value: string; onChange: (v: string) => void; onComplete?: () => void; invalid?: boolean }) {
  return (
    <InputOTP maxLength={6} value={value} onChange={onChange} onComplete={onComplete} autoFocus inputMode="numeric" autoComplete="one-time-code" aria-label="6-digit code">
      <InputOTPGroup>
        {[0, 1, 2, 3, 4, 5].map((i) => <InputOTPSlot key={i} index={i} aria-invalid={invalid || undefined} className="size-10 text-base" />)}
      </InputOTPGroup>
    </InputOTP>
  );
}

function RecoveryCodes({ codes, onClose }: { codes: string[] | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const text = (codes ?? []).join("\n");
  return (
    <Dialog open={!!codes?.length} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="gap-5 sm:max-w-md" showCloseButton={false}>
        <DialogHeader className="gap-1">
          <DialogTitle className="text-lg">Save your recovery codes</DialogTitle>
          <DialogDescription className="text-sm">If you lose your phone or passkey, each code signs you in once. This is the only time we show them.</DialogDescription>
        </DialogHeader>
        <ol className="bg-muted/60 grid grid-cols-2 gap-x-6 gap-y-1.5 rounded-lg p-4">
          {codes?.map((c) => <li key={c} className="ref text-sm tracking-wide">{c}</li>)}
        </ol>
        <div className="flex gap-2">
          <Button variant="outline" className="h-8 flex-1 text-sm" onClick={() => { navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600); }); }}>
            {copied ? <CheckIcon data-icon="inline-start" /> : <CopyIcon data-icon="inline-start" />} {copied ? "Copied" : "Copy"}
          </Button>
          <Button variant="outline" className="h-8 flex-1 text-sm" onClick={() => triggerDownload(URL.createObjectURL(new Blob([`Due recovery codes\n\n${text}\n`], { type: "text/plain" })), "due-recovery-codes.txt")}>
            <DownloadIcon data-icon="inline-start" /> Download
          </Button>
        </div>
        <DialogFooter><Button className="h-8" onClick={onClose}>I&apos;ve saved them</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// -- two-step sign-in ---------------------------------------------------------------

export function TwoStep() {
  const qc = useQueryClient();
  const { data } = useSecurity();
  const [setup, setSetup] = useState<{ secret: string; uri: string; qr: string } | null>(null);
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [turningOff, setTurningOff] = useState(false);
  const { guard, pending, clear } = useReauth();
  const refresh = () => qc.invalidateQueries({ queryKey: ["security"] });
  const start = useMutation({ mutationFn: () => api.post<{ secret: string; uri: string; qr: string }>("/auth/me/totp"), onSuccess: (s) => { setSetup(s); setCode(""); } });
  const confirm = useMutation({
    mutationFn: () => api.post<{ recovery_codes: string[] }>("/auth/me/totp/confirm", { code }),
    meta: { silent: true },
    onSuccess: (r) => { setSetup(null); refresh(); toast.success("Two-step sign-in is on"); if (r.recovery_codes.length) setCodes(r.recovery_codes); },
    onError: () => setCode(""),
  });
  const { message } = formErrors(confirm.error);
  if (!data) return <Skeleton className="h-24 w-full" />;
  const on = data.totp.enabled;

  return (
    <div className="flex flex-col gap-4">
      <div className={cn("flex items-start gap-3 rounded-xl border p-4", on && "border-[oklch(0.627_0.194_149/0.35)] bg-[oklch(0.627_0.194_149/0.05)]")}>
        <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", on ? "bg-[oklch(0.627_0.194_149/0.12)] text-[oklch(0.45_0.14_150)]" : "bg-muted text-muted-foreground")}><SmartphoneIcon className="size-4" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Authenticator app {on ? <span className="text-[oklch(0.45_0.14_150)]">· On</span> : <span className="text-muted-foreground font-normal">· Off</span>}</p>
          <p className="text-muted-foreground text-sm">{on ? `Since ${new Date(data.totp.confirmed_at!).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}. ${data.recovery_codes_left} recovery code${data.recovery_codes_left === 1 ? "" : "s"} left.` : "Asks for a 6-digit code from an app such as 1Password, Google Authenticator or Authy after your password."}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {on ? (
              <>
                <Button variant="outline" className="h-8 text-sm" onClick={guard(async () => { const r = await api.post<{ recovery_codes: string[] }>("/auth/me/recovery-codes"); setCodes(r.recovery_codes); refresh(); })}><KeyRoundIcon data-icon="inline-start" /> New recovery codes</Button>
                <Button variant="ghost" className="text-muted-foreground hover:text-destructive h-8 text-sm" onClick={() => setTurningOff(true)}>Turn off</Button>
              </>
            ) : !setup ? (
              <Button className="h-8 text-sm" disabled={start.isPending} onClick={() => start.mutate()}><ShieldCheckIcon data-icon="inline-start" /> Set up</Button>
            ) : null}
          </div>
        </div>
      </div>
      <AnimatePresence initial={false}>
        {setup && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.25, ease }} className="overflow-hidden">
            <form noValidate className="grid gap-5 rounded-xl border p-4 xl:grid-cols-[10rem_minmax(0,1fr)]" onSubmit={(e) => { e.preventDefault(); confirm.mutate(); }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={setup.qr} alt="QR code to add Due to your authenticator app" className="size-40 rounded-lg bg-white p-1" />
              <div className="flex flex-col gap-3">
                <p className="text-sm"><span className="font-medium">1.</span> Scan the code with your authenticator app, or enter this key: <code className="ref bg-muted rounded px-1.5 py-0.5 text-xs break-all select-all">{setup.secret.match(/.{1,4}/g)?.join(" ")}</code></p>
                <p className="text-sm"><span className="font-medium">2.</span> Enter the 6-digit code it shows.</p>
                <FormAlert message={message} />
                <CodeInput value={code} onChange={setCode} onComplete={() => confirm.mutate()} invalid={!!message} />
                <div className="flex gap-2">
                  <SubmitButton pending={confirm.isPending} disabled={code.length !== 6} className="h-8">Turn on</SubmitButton>
                  <Button type="button" variant="ghost" className="h-8 text-sm" onClick={() => setSetup(null)}>Cancel</Button>
                </div>
              </div>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
      <RecoveryCodes codes={codes} onClose={() => setCodes(null)} />
      <ConfirmDialog open={turningOff} onOpenChange={setTurningOff} title="Turn off the authenticator app?" description={data.passkeys.length ? "Your passkeys still protect your account." : "Signing in will only need your password again."} confirmLabel="Turn off" onConfirm={() => { setTurningOff(false); void guard(async () => { await api.delete("/auth/me/totp"); refresh(); toast.success("Authenticator app removed"); })(); }} />
      <ReauthDialog open={!!pending} hasPassword={data.has_password} hasTotp={on} onCancel={clear} onDone={() => { const p = pending; clear(); p?.(); }} />
    </div>
  );
}

// -- passkeys -------------------------------------------------------------------------

export function Passkeys() {
  const qc = useQueryClient();
  const { data } = useSecurity();
  const [codes, setCodes] = useState<string[] | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [name, setName] = useState("");
  const { guard, pending, clear } = useReauth();
  const refresh = () => qc.invalidateQueries({ queryKey: ["security"] });
  const add = useMutation({
    mutationFn: async () => {
      const options = await api.post<Record<string, unknown>>("/auth/me/passkeys/options");
      const credential = await createPasskey(options);
      return api.post<{ recovery_codes: string[] }>("/auth/me/passkeys", { credential, name: deviceName(navigator.userAgent) });
    },
    meta: { silent: true },
    onSuccess: (r) => { refresh(); toast.success("Passkey added"); if (r.recovery_codes.length) setCodes(r.recovery_codes); },
    onError: (e) => toast.error(e instanceof DOMException ? "The passkey wasn't created." : e.message),
  });
  const rename = useMutation({ mutationFn: (id: string) => api.patch(`/auth/me/passkeys/${id}`, { name }), onSuccess: () => { setRenaming(null); refresh(); } });
  if (!data) return <Skeleton className="h-20 w-full" />;
  const supported = passkeysSupported();

  return (
    <div className="flex flex-col gap-3">
      {data.passkeys.length > 0 && (
        <ul className="divide-y rounded-xl border">
          {data.passkeys.map((p) => (
            <li key={p.id} className="group flex items-center gap-3 px-4 py-3">
              <FingerprintIcon className="text-muted-foreground size-4 shrink-0" />
              {renaming === p.id ? (
                <form className="flex flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); rename.mutate(p.id); }}>
                  <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus className="h-8 text-sm" aria-label="Passkey name" onKeyDown={(e) => e.key === "Escape" && setRenaming(null)} />
                  <Button type="submit" className="h-8 text-sm" disabled={!name.trim()}>Save</Button>
                </form>
              ) : (
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{p.name}</p>
                  <p className="text-muted-foreground text-xs">Added {ago(p.created_at)} · {p.last_used_at ? `last used ${ago(p.last_used_at)}` : "not used yet"}{p.backed_up ? " · synced" : ""}</p>
                </div>
              )}
              {renaming !== p.id && (
                <span className="flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                  <Button variant="ghost" size="icon-sm" aria-label={`Rename ${p.name}`} onClick={() => { setRenaming(p.id); setName(p.name); }}><PencilIcon /></Button>
                  <Button variant="ghost" size="icon-sm" aria-label={`Remove ${p.name}`} onClick={guard(async () => { await api.delete(`/auth/me/passkeys/${p.id}`); refresh(); toast.success("Passkey removed"); })}><Trash2Icon /></Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <div>
        <Button variant={data.passkeys.length ? "ghost" : "outline"} className="h-8 text-sm" disabled={!supported || add.isPending} onClick={() => add.mutate()}>
          <FingerprintIcon data-icon="inline-start" /> {data.passkeys.length ? "Add another passkey" : "Add a passkey"}
        </Button>
        {!supported && <p className="text-muted-foreground mt-1.5 text-xs">This browser can&apos;t create passkeys.</p>}
      </div>
      <RecoveryCodes codes={codes} onClose={() => setCodes(null)} />
      <ReauthDialog open={!!pending} hasPassword={data.has_password} hasTotp={data.totp.enabled} onCancel={clear} onDone={() => { const p = pending; clear(); p?.(); }} />
    </div>
  );
}

// -- sessions ----------------------------------------------------------------------------

export function Sessions() {
  const qc = useQueryClient();
  const { data } = useSecurity();
  const refresh = () => qc.invalidateQueries({ queryKey: ["security"] });
  const one = useMutation({ mutationFn: (id: string) => api.delete(`/auth/me/sessions/${id}`), onSuccess: () => { refresh(); toast.success("Signed out on that device"); } });
  const others = useMutation({ mutationFn: () => api.post<{ revoked: number }>("/auth/me/sessions/others"), onSuccess: (r) => { refresh(); toast.success(`Signed out ${r.revoked} other session${r.revoked === 1 ? "" : "s"}`); } });
  const list = useRef<HTMLUListElement>(null);
  if (!data) return <Skeleton className="h-28 w-full" />;
  const rest = data.sessions.filter((s) => !s.current).length;
  return (
    <div className="flex flex-col gap-3">
      <ul ref={list} className="divide-y rounded-xl border">
        <AnimatePresence initial={false}>
          {data.sessions.map((s) => (
            <motion.li key={s.id} layout exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2, ease }} className="flex items-center gap-3 overflow-hidden px-4 py-3">
              {/Mobile|iPhone|Android/.test(s.user_agent) ? <SmartphoneIcon className="text-muted-foreground size-4 shrink-0" /> : <LaptopIcon className="text-muted-foreground size-4 shrink-0" />}
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-sm font-medium">{deviceName(s.user_agent)}{s.current && <span className="bg-primary/10 text-primary-text rounded-full px-2 py-0.5 text-[0.7rem] font-medium">This device</span>}</p>
                <p className="text-muted-foreground text-xs">{s.ip ?? "Unknown address"} · {s.current ? "active now" : `last active ${ago(s.last_seen_at)}`} · signed in {ago(s.created_at)}</p>
              </div>
              {!s.current && <Button variant="ghost" className="text-muted-foreground hover:text-foreground h-7 px-2 text-xs" disabled={one.isPending} onClick={() => one.mutate(s.id)}><LogOutIcon data-icon="inline-start" /> Sign out</Button>}
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      {rest > 0 && <Button variant="outline" className="h-8 w-fit text-sm" disabled={others.isPending} onClick={() => others.mutate()}>Sign out of {rest} other session{rest === 1 ? "" : "s"}</Button>}
    </div>
  );
}
