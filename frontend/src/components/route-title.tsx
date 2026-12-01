"use client";

import { useRouteTitle } from "@/lib/use-title";

/** For layouts that render on the server: sets the tab title from the route. */
export function RouteTitle() {
  useRouteTitle();
  return null;
}
