"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/** Sets the browser tab's title as "<parts> · Due" while the page is shown. */
export function useTitle(...parts: (string | null | undefined | false)[]) {
  const title = parts.filter(Boolean).join(" · ");
  useEffect(() => {
    if (!title) return;
    const want = `${title} · Due`;
    document.title = want;
    // Next writes the route's default title after hydration; put ours back.
    const observer = new MutationObserver(() => {
      if (document.title !== want && !document.title.startsWith(`${title} · `)) document.title = want;
    });
    observer.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => observer.disconnect();
  }, [title]);
}

const SECTIONS: [RegExp, string][] = [
  [/^\/$/, "Home"],
  [/^\/projects\/?$/, "Projects"],
  [/^\/tasks/, "Tasks"],
  [/^\/knowledge\/?$/, "Knowledge"],
  [/^\/library\/templates\/?$/, "Templates"],
  [/^\/library\/key-issues/, "Key issues"],
  [/^\/library\/?$/, "Question bank"],
  [/^\/settings\/members/, "Members"],
  [/^\/settings\/vendors\/?$/, "Vendors"],
  [/^\/settings\/billing/, "Billing"],
  [/^\/settings\/organization/, "Organization"],
  [/^\/account/, "Account"],
  [/^\/login/, "Sign in"],
  [/^\/signup/, "Create an account"],
  [/^\/forgot-password/, "Reset your password"],
  [/^\/reset-password/, "Choose a new password"],
  [/^\/check-email/, "Check your email"],
  [/^\/verify-email/, "Confirm your email"],
  [/^\/onboard/, "Set up your organization"],
];

/** Titles for pages that have no name of their own (lists, settings, sign-in). */
export function useRouteTitle() {
  const path = usePathname() ?? "/";
  const hit = SECTIONS.find(([re]) => re.test(path));
  useTitle(hit?.[1]);
}

export const PROJECT_SECTIONS: Record<string, string> = {
  "": "Overview",
  "data-room": "Data room",
  "data-room/activity": "Data room activity",
  requests: "Requests",
  "requests/dashboard": "Requests dashboard",
  "requests/analysis": "Requests analysis",
  tasks: "Tasks",
  review: "Review",
  risks: "Risk register",
  reports: "Report",
  "reports/details": "Project details",
  teams: "Teams",
  settings: "Settings",
};
