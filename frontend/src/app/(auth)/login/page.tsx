"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";

import { CodeInput } from "@/components/account/security";
import { GoogleButton } from "@/components/auth/google-button";
import { FormAlert, PasswordField, SubmitButton, TextField } from "@/components/form";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";
import { safeReturnPath } from "@/lib/safe-return-path";
import { signInWithPasskey } from "@/lib/security";
import type { Me } from "@/lib/types";
import { formErrors } from "@/lib/use-form-error";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [password, setPassword] = useState("");
  const [mfa, setMfa] = useState<string[] | null>(params.get("mfa") ? ["totp", "recovery"] : null);
  const [code, setCode] = useState("");
  const [recovery, setRecovery] = useState(false);

  const done = (me: Me) => {
    qc.setQueryData(keys.me, me);
    router.replace(me.organizations.length ? safeReturnPath(params.get("returnUrl")) : "/onboard");
  };
  const signIn = useMutation({
    mutationFn: () => api.post<Me | { mfa_required: true; methods: string[] }>("/auth/sign-in", { email, password }),
    meta: { silent: true },
    onSuccess: (r) => ("mfa_required" in r ? (setMfa(r.methods), setCode("")) : done(r)),
  });
  const second = useMutation({
    mutationFn: () => api.post<Me>("/auth/sign-in/mfa", recovery ? { recovery_code: code } : { code }),
    meta: { silent: true },
    onSuccess: done,
    onError: (e) => { setCode(""); if ((e as { code?: string }).code === "mfa_expired") { setMfa(null); setPassword(""); } },
  });
  const passkey = useMutation({ mutationFn: () => signInWithPasskey() as Promise<Me>, meta: { silent: true }, onSuccess: done });
  const second_ = formErrors(second.error ?? passkey.error);

  const resend = useMutation({
    mutationFn: () => api.post("/auth/verify-email/resend", { email }),
    onSuccess: () => router.push(`/check-email?email=${encodeURIComponent(email)}`),
  });

  const { fields, message, code: errorCode } = formErrors(signIn.error);

  if (mfa) {
    return (
      <form noValidate onSubmit={(e) => { e.preventDefault(); second.mutate(); }} className="flex flex-col gap-6">
        <header className="flex flex-col gap-1.5">
          <h1 className="font-heading text-[2.3rem]/[1.02] tracking-[-0.015em]">One more step</h1>
          <p className="text-muted-foreground text-sm">{recovery ? "Enter one of your recovery codes. Each works once." : "Enter the 6-digit code from your authenticator app."}</p>
        </header>
        <FormAlert message={second_.message} />
        {recovery ? (
          <TextField label="Recovery code" autoFocus autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} placeholder="abcde-fghjk" />
        ) : mfa.includes("totp") ? (
          <CodeInput value={code} onChange={setCode} onComplete={() => second.mutate()} invalid={!!second_.message} />
        ) : null}
        {(recovery || mfa.includes("totp")) && <SubmitButton pending={second.isPending} disabled={recovery ? !code.trim() : code.length !== 6}>Continue</SubmitButton>}
        <div className="flex flex-col items-start gap-2 text-sm">
          {mfa.includes("passkey") && <button type="button" className="text-primary-text font-medium underline-offset-4 hover:underline" onClick={() => passkey.mutate()}>Use a passkey instead</button>}
          {mfa.includes("recovery") && <button type="button" className="text-muted-foreground hover:text-foreground underline-offset-4 hover:underline" onClick={() => { setRecovery((r) => !r); setCode(""); }}>{recovery ? "Use your authenticator app" : "Lost your device? Use a recovery code"}</button>}
          <button type="button" className="text-muted-foreground hover:text-foreground underline-offset-4 hover:underline" onClick={() => { setMfa(null); setPassword(""); }}>Start again</button>
        </div>
      </form>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        signIn.mutate();
      }}
      className="flex flex-col gap-6"
    >
      <header className="flex flex-col gap-1.5">
        <h1 className="font-heading text-[2.3rem]/[1.02] tracking-[-0.015em]">Sign in to Due</h1>
        <p className="text-muted-foreground text-sm">
          New here?{" "}
          <Link href="/signup" className="text-primary-text font-medium underline-offset-4 hover:underline">
            Create an account
          </Link>
        </p>
      </header>

      <FormAlert
        message={message}
        action={
          errorCode === "email_unverified" ? (
            <button
              type="button"
              onClick={() => resend.mutate()}
              disabled={resend.isPending}
              className="self-start text-sm font-medium underline underline-offset-4"
            >
              Send the confirmation link again
            </button>
          ) : null
        }
      />

      <div className="flex flex-col gap-4">
        <TextField
          label="Work email"
          type="email"
          autoComplete="email"
          autoFocus
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={fields.email}
        />
        <PasswordField
          label="Password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={fields.password}
          trailing={
            <Link
              href={`/forgot-password${email ? `?email=${encodeURIComponent(email)}` : ""}`}
              className="text-muted-foreground hover:text-foreground text-xs underline-offset-4 hover:underline"
            >
              Forgot password?
            </Link>
          }
        />
      </div>

      <SubmitButton pending={signIn.isPending} disabled={!email || !password}>
        Sign in
      </SubmitButton>
      <GoogleButton mode="signin" onResult={(r) => ("mfa_required" in r ? (setMfa(r.methods), setCode("")) : done(r))} onError={(m) => toast.error(m)} />
      <button type="button" onClick={() => passkey.mutate()} disabled={passkey.isPending} className="text-muted-foreground hover:text-foreground -mt-2 text-sm underline-offset-4 hover:underline">
        Sign in with a passkey
      </button>
      {passkey.error && <p className="text-destructive -mt-3 text-center text-xs">{second_.message}</p>}
    </form>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
