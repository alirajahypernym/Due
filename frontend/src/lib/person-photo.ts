/**
 * The photo URL the API sent for a person, or null: its `photoUrl`, a
 * presigned download link valid for 4 hours (Profile photos in
 * docs/api.yaml). Only an http(s) URL is taken, so anything else reads as no
 * photo and the initials show.
 */
export function photoOf(
  person: { photoUrl?: unknown } | null | undefined,
): string | null {
  const url = person?.photoUrl;
  return typeof url === "string" && /^https?:\/\//i.test(url) ? url : null;
}
