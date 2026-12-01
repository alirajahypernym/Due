"use client";

import { useEffect, useReducer, useState } from "react";

/**
 * How long before a presigned link expires the next fresh link for the same
 * picture is taken instead. It leaves room for the fresh link to load and
 * for a clock that runs a little apart from the store's.
 */
const SWITCH_BEFORE_EXPIRY_MS = 5 * 60 * 1000;

/**
 * The longest wait setTimeout keeps (about 24.8 days); a longer one would
 * fire at once. Signature version 4 links last at most 7 days.
 */
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

/**
 * When a presigned link stops working, in milliseconds since the epoch,
 * from its query string: X-Amz-Date (when it was signed, as
 * 20261122T101500Z) plus X-Amz-Expires (seconds), as S3's signature
 * version 4 writes them. Null when either is missing or malformed.
 */
export function linkExpiry(url: string): number | null {
  let params: URLSearchParams;
  try {
    params = new URL(url).searchParams;
  } catch {
    return null;
  }
  const signed = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(
    params.get("X-Amz-Date") ?? "",
  );
  const lasts = params.get("X-Amz-Expires") ?? "";
  if (!signed || !/^\d+$/.test(lasts)) return null;
  const [, year, month, day, hour, minute, second] = signed.map(Number);
  return (
    Date.UTC(year, month - 1, day, hour, minute, second) + Number(lasts) * 1000
  );
}

/**
 * The stored object a link points at: its origin and path, without the
 * signature. The API signs a fresh link on every answer, so the same
 * picture comes back under a new link each time; a replaced picture is a
 * new object, under a new path.
 */
function objectOf(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.origin + parsed.pathname;
  } catch {
    return null;
  }
}

/** A link in use, when to take a fresh one, and whether that time has come. */
type InUse = { url: string; switchAt: number; due: boolean };

/**
 * The link in use for each stored object. Module-wide, so a picture keeps
 * its link when the component showing it unmounts and mounts again, and
 * every place showing it uses the same one. `due` is set by the effects
 * below, never while rendering, which reads it as it stands.
 */
const inUse = new Map<string, InUse>();

/**
 * The link to show for `url`: the one already in use for the same object
 * until it is due to switch, so a refetch that brings a freshly signed link
 * changes nothing on screen and the browser downloads nothing; otherwise
 * `url` itself. A link whose expiry cannot be read is always taken as it
 * comes, as nothing says when the one in use stops working.
 */
function stableLink(url: string): string {
  const object = objectOf(url);
  if (object === null || linkExpiry(url) === null) return url;
  const kept = inUse.get(object);
  return kept && !kept.due ? kept.url : url;
}

/**
 * Records `url` as the link in use for its object, and returns its entry;
 * null when it has no expiry to go by, as then the next link is taken as it
 * comes and nothing is kept for its object.
 */
function recordLink(url: string): InUse | null {
  const object = objectOf(url);
  if (object === null) return null;
  const expiry = linkExpiry(url);
  if (expiry === null) {
    inUse.delete(object);
    return null;
  }
  const kept = inUse.get(object);
  if (kept?.url === url) return kept;
  const entry = { url, switchAt: expiry - SWITCH_BEFORE_EXPIRY_MS, due: false };
  inUse.set(object, entry);
  return entry;
}

/**
 * The image URL to render for `src`, which the API presigns afresh on every
 * answer.
 *
 * A fresh link for the picture already shown (the same stored object) is
 * not taken until the one in use is five minutes from expiry (its
 * X-Amz-Date plus X-Amz-Expires); a timer wakes the component then, so the
 * latest `src` is taken even when nothing else renders it. Until then the
 * URL stays the same and the browser serves the picture from its cache. A
 * link without that expiry is taken every time, as it comes.
 *
 * When a new link is taken, the last one that loaded stays on screen until
 * the new one has loaded, so the picture never drops to the fallback while
 * it downloads. The first URL is rendered at once (the fallback shows while
 * it loads), a new one that fails is rendered too so its fallback shows,
 * and null (no picture) clears at once. `identity` names whose picture it
 * is: when it changes, as when a list row shows someone else, nothing of
 * the previous picture is kept.
 */
export function useSettledImage(
  src: string | null | undefined,
  identity: string,
): string | null {
  // Bumped by the timer below, to look again once the link in use is due.
  const [, wake] = useReducer((n: number) => n + 1, 0);
  const wanted = src == null ? null : stableLink(src);

  // The last URL known to have loaded (or failed), and for whom.
  const [settled, setSettled] = useState<{
    url: string;
    identity: string;
  } | null>(null);

  // Nothing is kept across a removal or across another person: adjusting
  // state while rendering, as React allows for a component's own state.
  if (settled && (wanted === null || settled.identity !== identity)) {
    setSettled(null);
  }

  // The link shown is the one in use from now on. When it is due to switch,
  // it is marked so and the component looks again, taking the latest `src`:
  // at once when that time has passed (as for a link kept while nothing
  // showed it), or by a timer. A timer that fires before that time (as one
  // longer than setTimeout's limit of about 24 days does) waits again for
  // what is left.
  useEffect(() => {
    if (wanted === null) return;
    const entry = recordLink(wanted);
    if (entry === null || entry.due) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      const wait = entry.switchAt - Date.now();
      if (wait > 0) {
        timer = setTimeout(check, Math.min(wait, MAX_TIMEOUT_MS));
        return;
      }
      entry.due = true;
      wake();
    };
    check();
    return () => clearTimeout(timer);
  }, [wanted]);

  useEffect(() => {
    if (wanted === null) return;
    let current = true;
    const next = new window.Image();
    const settle = () => {
      if (current) setSettled({ url: wanted, identity });
    };
    next.onload = settle;
    next.onerror = () => {
      // A link in use that fails (a dropped connection, a link the store no
      // longer honours) is not kept: the next fresh link is taken at once.
      const kept = inUse.get(objectOf(wanted) ?? "");
      if (kept?.url === wanted) kept.due = true;
      settle();
      if (current) wake();
    };
    next.src = wanted;
    return () => {
      current = false;
      next.onload = null;
      next.onerror = null;
    };
  }, [wanted, identity]);

  if (wanted === null) return null;
  return settled && settled.identity === identity ? settled.url : wanted;
}
