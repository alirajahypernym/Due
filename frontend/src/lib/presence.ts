/**
 * Whether the API says a person is online: its `online`, a signed-in
 * request in the last 10 minutes (Presence in docs/api.yaml). Anything but
 * true reads as offline, as from an API that does not send it yet.
 */
export function isOnline(
  person: { online?: unknown } | null | undefined,
): boolean {
  return person?.online === true;
}
