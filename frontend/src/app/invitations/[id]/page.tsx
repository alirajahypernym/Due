"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect } from "react";

import { DueLogo } from "@/components/nx/due-logo";
import { OrgMark } from "@/components/shell/org-switcher";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ApiError, api } from "@/lib/api";
import { useMe } from "@/lib/queries";
import { type Invitation, ROLE_LABEL } from "@/lib/types";

export default function InvitationPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const { data: me, error: meError } = useMe();
  const { data: inv, error, isLoading } = useQuery({
    queryKey: ["invitation", id],
    queryFn: () => api.get<Invitation>(`/orgs/invitations/received/${id}`),
    enabled: !!me,
    retry: false,
  });

  useEffect(() => {
    if (meError instanceof ApiError && meError.status === 401) router.replace(`/login?returnUrl=/invitations/${id}`);
  }, [meError, router, id]);

  const respond = useMutation({
    mutationFn: (action: "accept" | "decline") => api.post(`/orgs/invitations/received/${id}/${action}`),
    onSuccess: (_d, action) => {
      qc.clear();
      router.replace(action === "accept" ? "/" : me?.organizations.length ? "/" : "/onboard");
    },
  });

  return (
    <div className="bg-background flex min-h-svh flex-col items-center justify-center px-6">
      <div className="nx-rise flex w-full max-w-sm flex-col gap-6">
        <DueLogo className="size-7" />
        {!me || isLoading ? (
          <Spinner className="size-4" />
        ) : error || !inv ? (
          <>
            <h1 className="font-heading text-[2.3rem]/[1.02] tracking-[-0.015em]">This invitation isn&apos;t for you</h1>
            <p className="text-muted-foreground text-sm/relaxed">
              You&apos;re signed in as <span className="text-foreground font-medium">{me.email}</span>. Sign in with the
              address the invitation was sent to, or ask for a new one.
            </p>
            <Link href="/" className="text-primary-text text-sm font-medium underline-offset-4 hover:underline">
              Go to Due
            </Link>
          </>
        ) : !inv.is_open ? (
          <>
            <h1 className="font-heading text-[2.3rem]/[1.02] tracking-[-0.015em]">This invitation has closed</h1>
            <p className="text-muted-foreground text-sm">It was accepted, withdrawn or has expired. Ask {inv.invited_by.name} to send a new one.</p>
          </>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <OrgMark name={inv.organization_name} className="size-10 rounded-lg text-base" />
              <div>
                <p className="text-muted-foreground text-sm">{inv.invited_by.name} invited you to</p>
                <p className="font-heading text-xl">{inv.organization_name}</p>
              </div>
            </div>
            <p className="text-muted-foreground text-sm">
              You&apos;ll join as {ROLE_LABEL[inv.role].toLowerCase()}.
            </p>
            <div className="flex gap-2">
              <Button className="h-9 px-4 text-sm" disabled={respond.isPending} onClick={() => respond.mutate("accept")}>
                Accept and join
              </Button>
              <Button variant="ghost" className="h-9 px-3 text-sm" disabled={respond.isPending} onClick={() => respond.mutate("decline")}>
                Decline
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
