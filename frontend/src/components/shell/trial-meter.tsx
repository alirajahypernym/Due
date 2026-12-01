"use client";

import Link from "next/link";

import { DueRing } from "@/components/nx/due-ring";
import { useActiveOrg } from "@/lib/queries";

/** The trial's runway, drawn with the Due ring: it fills as the trial ends. */
export function TrialMeter() {
  const { data: org } = useActiveOrg();
  if (!org || org.plan !== "TRIAL" || org.trial_days_left === null) return null;
  const days = org.trial_days_left;
  return (
    <Link
      href="/settings/billing"
      className="group-data-[collapsible=icon]:hidden hover:bg-sidebar-accent mx-2 flex items-center gap-2.5 rounded-md px-2 py-2 transition-colors"
    >
      <DueRing daysLeft={org.is_read_only ? -1 : days} window={30} size={18} />
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="text-[0.8125rem] font-medium">
          {org.is_read_only ? "Trial ended" : `${days} day${days === 1 ? "" : "s"} left in trial`}
        </span>
        <span className="text-sidebar-foreground/55 text-[0.7rem]">Plan and seats</span>
      </span>
    </Link>
  );
}
