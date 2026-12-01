"use client";

import { Building2Icon, CreditCardIcon, TruckIcon, UsersIcon } from "lucide-react";
import type { ReactNode } from "react";

import { RouteTabs } from "@/components/nx/route-tabs";
import { useActiveOrg } from "@/lib/queries";

export default function SettingsLayout({ children }: { children: ReactNode }) {
  const { data: org } = useActiveOrg();
  return (
    <div className="flex max-w-6xl flex-col gap-8">
      <header className="nx-rise flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-heading text-[2.4rem]/[0.95] tracking-[-0.01em]">{org?.name ?? "Organization"}</h1>
          <p className="text-muted-foreground text-sm">People, vendors, plan and the organization&apos;s details.</p>
        </div>
        <RouteTabs
          label="Organization settings"
          tabs={[
            { label: "Members", href: "/settings/members", icon: <UsersIcon /> },
            { label: "Vendors", href: "/settings/vendors", icon: <TruckIcon /> },
            { label: "Billing", href: "/settings/billing", icon: <CreditCardIcon /> },
            { label: "Organization", href: "/settings/organization", icon: <Building2Icon /> },
          ]}
        />
      </header>
      {children}
    </div>
  );
}
