"use client";

import { useMutation } from "@tanstack/react-query";
import { MailCheckIcon } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

function CheckEmail() {
  const email = useSearchParams().get("email") ?? "";
  const [sent, setSent] = useState(false);
  const resend = useMutation({
    mutationFn: () => api.post("/auth/verify-email/resend", { email }),
    onSuccess: () => setSent(true),
  });

  return (
    <div className="flex flex-col gap-6">
      <span className="bg-primary/10 text-primary-text grid size-11 place-items-center rounded-full">
        <MailCheckIcon className="size-5" />
      </span>
      <header className="flex flex-col gap-2">
        <h1 className="font-heading text-[2.3rem]/[1.02] tracking-[-0.015em]">Check your inbox</h1>
        <p className="text-muted-foreground text-sm/relaxed text-pretty">
          We sent a confirmation link to{" "}
          <span className="text-foreground font-medium break-all">{email || "your email"}</span>. Open it on this
          device to finish signing up.
        </p>
      </header>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Button
          variant="outline"
          className="h-8 px-3 text-sm"
          disabled={!email || resend.isPending || sent}
          onClick={() => resend.mutate()}
        >
          {sent ? "Sent again" : "Send it again"}
        </Button>
        <Link href="/login" className="text-muted-foreground hover:text-foreground underline-offset-4 hover:underline">
          Back to sign in
        </Link>
      </div>
      <p className="text-muted-foreground text-xs">Nothing after a few minutes? Check your spam folder.</p>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense>
      <CheckEmail />
    </Suspense>
  );
}
