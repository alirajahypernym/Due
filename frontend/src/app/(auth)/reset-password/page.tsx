"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { FormAlert, PasswordField, SubmitButton } from "@/components/form";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";
import type { Me } from "@/lib/types";
import { formErrors } from "@/lib/use-form-error";

function Reset() {
  const token = useSearchParams().get("token") ?? "";
  const router = useRouter();
  const qc = useQueryClient();
  const [password, setPassword] = useState("");
  const reset = useMutation({
    mutationFn: () => api.post<Me>("/auth/password/reset", { token, password }),
    meta: { silent: true },
    onSuccess: (me) => {
      if ((me as unknown as { mfa_required?: boolean }).mfa_required) return router.replace("/login?mfa=1");
      qc.setQueryData(keys.me, me);
      router.replace(me.organizations.length ? "/" : "/onboard");
    },
  });
  const { fields, message, code } = formErrors(reset.error);

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        reset.mutate();
      }}
      className="flex flex-col gap-6"
    >
      <header className="flex flex-col gap-1.5">
        <h1 className="font-heading text-[2.3rem]/[1.02] tracking-[-0.015em]">Choose a new password</h1>
        <p className="text-muted-foreground text-sm">You&apos;ll be signed in once it&apos;s saved.</p>
      </header>
      <FormAlert
        message={message}
        action={
          code === "invalid_token" ? (
            <Link href="/forgot-password" className="self-start text-sm font-medium underline underline-offset-4">
              Request a new link
            </Link>
          ) : null
        }
      />
      <PasswordField
        label="New password"
        autoFocus
        autoComplete="new-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={fields.password}
        hint="At least 10 characters."
      />
      <SubmitButton pending={reset.isPending} disabled={!password || !token}>
        Save password
      </SubmitButton>
    </form>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Reset />
    </Suspense>
  );
}
