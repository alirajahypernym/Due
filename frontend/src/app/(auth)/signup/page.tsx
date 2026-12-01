"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { GoogleButton } from "@/components/auth/google-button";
import { FormAlert, PasswordField, SubmitButton, TextField } from "@/components/form";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";
import { formErrors } from "@/lib/use-form-error";

export default function SignUpPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const signUp = useMutation({
    mutationFn: () => api.post("/auth/sign-up", form),
    meta: { silent: true },
    onSuccess: () => router.push(`/check-email?email=${encodeURIComponent(form.email)}`),
  });
  const { fields, message } = formErrors(signUp.error);

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        signUp.mutate();
      }}
      className="flex flex-col gap-6"
    >
      <header className="flex flex-col gap-1.5">
        <h1 className="font-heading text-[2.3rem]/[1.02] tracking-[-0.015em]">Create your Due account</h1>
        <p className="text-muted-foreground text-sm">
          Already have one?{" "}
          <Link href="/login" className="text-primary-text font-medium underline-offset-4 hover:underline">
            Sign in
          </Link>
        </p>
      </header>

      <FormAlert message={message} />

      <div className="flex flex-col gap-4">
        <TextField label="Full name" autoComplete="name" autoFocus value={form.name} onChange={set("name")} error={fields.name} />
        <TextField label="Work email" type="email" autoComplete="email" value={form.email} onChange={set("email")} error={fields.email} />
        <PasswordField
          label="Password"
          autoComplete="new-password"
          value={form.password}
          onChange={set("password")}
          error={fields.password}
          hint="At least 10 characters. A short phrase is easier to remember."
        />
      </div>

      <div className="flex flex-col gap-3">
        <SubmitButton pending={signUp.isPending} disabled={!form.name || !form.email || !form.password}>
          Create account
        </SubmitButton>
        <GoogleButton
          mode="signup"
          onResult={(r) => { if ("mfa_required" in r) { router.push("/login?mfa=1"); return; } qc.setQueryData(keys.me, r); router.replace(r.organizations.length ? "/" : "/onboard"); }}
          onError={(m) => toast.error(m)}
        />
        <p className="text-muted-foreground text-xs text-pretty">
          We&apos;ll send a link to confirm your email. Your 30-day trial starts when you set up your organization.
        </p>
      </div>
    </form>
  );
}
