/** Sign-in pages, which are never somewhere to return to. */
const AUTH_PATHS = ["/login", "/signup", "/magic-link"];

/**
 * The in-app path a `returnUrl` query value points to, or `fallback` when it
 * points anywhere else. Only same-origin targets pass, so a crafted sign-in
 * link cannot send someone to another site after they sign in. Relative paths
 * and absolute URLs on this origin are both accepted; protocol-relative
 * (`//host`), backslash (`/\host`) and `javascript:` values resolve to another
 * or an opaque origin and are refused, as is a same-origin URL whose path
 * would itself read as protocol-relative. A sign-in page is refused too: landing
 * on one after signing in would lead straight back to sign-in, and a
 * /magic-link path holds a token.
 *
 * Browser only: it resolves against `window.location.origin`.
 */
export function safeReturnPath(
  value: string | null | undefined,
  fallback = "/",
): string {
  if (!value) return fallback;
  try {
    const url = new URL(value, window.location.origin);
    if (url.origin !== window.location.origin) return fallback;
    const path = url.pathname + url.search + url.hash;
    // A same-origin URL can still have a path that starts with "//", such as
    // https://app//evil.example or /.//evil.example, which a redirect would
    // read as protocol-relative. Resolve the path once more to rule it out.
    if (new URL(path, window.location.origin).origin !== window.location.origin)
      return fallback;
    if (
      AUTH_PATHS.some(
        (p) => url.pathname === p || url.pathname.startsWith(`${p}/`),
      )
    )
      return fallback;
    return path;
  } catch {
    return fallback;
  }
}

/**
 * Where the current page's `?returnUrl=` leads, by the rules of
 * `safeReturnPath`, or `fallback` without a safe one. Browser only.
 */
export function currentReturnPath(fallback = "/"): string {
  const returnUrl = new URLSearchParams(window.location.search).get(
    "returnUrl",
  );
  return safeReturnPath(returnUrl, fallback);
}
