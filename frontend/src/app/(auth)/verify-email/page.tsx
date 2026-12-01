"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";

import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";
import type { Me } from "@/lib/types";

function Verify() {
  const token = useSearchParams().get("token") ?? "";
  const router = useRouter();
  const qc = useQueryClient();
  const started = useRef(false);
  const verify = useMutation({
    mutationFn: () => api.post<Me>("/auth/verify-email", { token }),
    meta: { silent: true },
    onSuccess: (me) => {
      if ((me as unknown as { mfa_required?: boolean }).mfa_required) return router.replace("/login?mfa=1");
      qc.setQueryData(keys.me, me);
      router.replace(me.organizations.length ? "/" : "/onboard");
    },
  });

  useEffect(() => {
    if (token && !started.current) {
      started.current = true;
      verify.mutate();
    }
  }, [token, verify]);

  if (!token || verify.isError) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="font-heading text-[2.3rem]/[1.02] tracking-[-0.015em]">This link didn&apos;t work</h1>
        <p className="text-muted-foreground text-sm/relaxed">
          {verify.error?.message ?? "The confirmation link is incomplete."} Sign in and we&apos;ll offer to send a new one.
        </p>
        <Link href="/login" className="text-primary-text text-sm font-medium underline-offset-4 hover:underline">
          Go to sign in
        </Link>
      </div>
    );
  }
  return (
    <div className="text-muted-foreground flex items-center gap-3 text-sm">
      <Spinner className="size-4" /> Confirming your email…
    </div>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Verify />
    </Suspense>
  );
}
