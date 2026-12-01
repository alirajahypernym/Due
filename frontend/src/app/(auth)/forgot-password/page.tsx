"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { FormAlert, SubmitButton, TextField } from "@/components/form";
import { api } from "@/lib/api";
import { formErrors } from "@/lib/use-form-error";

function Forgot() {
  const [email, setEmail] = useState(useSearchParams().get("email") ?? "");
  const send = useMutation({ mutationFn: () => api.post("/auth/password/forgot", { email }), meta: { silent: true } });
  const { fields, message } = formErrors(send.error);

  if (send.isSuccess) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="font-heading text-[2.3rem]/[1.02] tracking-[-0.015em]">Check your inbox</h1>
        <p className="text-muted-foreground text-sm/relaxed text-pretty">
          If <span className="text-foreground font-medium break-all">{email}</span> has a Due account, a link to
          choose a new password is on its way. It works once and expires in 3 days.
        </p>
        <Link href="/login" className="text-primary-text text-sm font-medium underline-offset-4 hover:underline">
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        send.mutate();
      }}
      className="flex flex-col gap-6"
    >
      <header className="flex flex-col gap-1.5">
        <h1 className="font-heading text-[2.3rem]/[1.02] tracking-[-0.015em]">Reset your password</h1>
        <p className="text-muted-foreground text-sm">We&apos;ll email you a link to choose a new one.</p>
      </header>
      <FormAlert message={message} />
      <TextField label="Work email" type="email" autoFocus autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={fields.email} />
      <div className="flex items-center gap-4">
        <SubmitButton pending={send.isPending} disabled={!email}>
          Send reset link
        </SubmitButton>
        <Link href="/login" className="text-muted-foreground hover:text-foreground text-sm underline-offset-4 hover:underline">
          Back to sign in
        </Link>
      </div>
    </form>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Forgot />
    </Suspense>
  );
}
