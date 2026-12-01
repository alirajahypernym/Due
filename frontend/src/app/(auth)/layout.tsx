import type { ReactNode } from "react";

import { AuthPanel } from "@/components/auth/auth-panel";
import { DueLogo } from "@/components/nx/due-logo";

import { RouteTitle } from "@/components/route-title";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="bg-background grid min-h-svh lg:grid-cols-[minmax(0,1fr)_32rem] xl:grid-cols-[minmax(0,1fr)_36rem]">
      <RouteTitle />
      <main className="flex min-h-svh flex-col px-6 py-8 sm:px-10">
        <div className="flex items-center gap-2">
          <DueLogo className="size-6" />
          <span className="font-sans text-lg font-semibold tracking-[-0.02em]">Due</span>
        </div>
        <div className="flex flex-1 items-center justify-center py-12">
          <div className="nx-rise w-full max-w-sm">{children}</div>
        </div>
        <p className="text-muted-foreground text-xs">
          © {new Date().getFullYear()} Due Diligence Software ·{" "}
          <a className="hover:text-foreground underline-offset-4 hover:underline" href="https://www.doitwithdue.com/privacy-policy">
            Privacy
          </a>{" "}
          ·{" "}
          <a className="hover:text-foreground underline-offset-4 hover:underline" href="https://www.doitwithdue.com/terms-of-service">
            Terms
          </a>
        </p>
      </main>
      <AuthPanel />
    </div>
  );
}
