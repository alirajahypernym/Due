import { photoOf } from "@/lib/person-photo";
import { isOnline } from "@/lib/presence";

/** A person's name, or their email while they have none. */
export function personName(person: {
  name?: string | null;
  email: string;
}): string {
  return person.name || person.email;
}

/**
 * A person as a PersonStack shows them: their name (personName), and
 * whether the API says they are online.
 */
export function stackPerson(person: {
  userId?: unknown;
  name?: string | null;
  email: string;
  online?: unknown;
  photoUrl?: unknown;
}): {
  name: string;
  online: boolean;
  photoUrl: string | null;
  id: string | null;
} {
  return {
    name: personName(person),
    online: isOnline(person),
    photoUrl: photoOf(person),
    id: typeof person.userId === "string" ? person.userId : null,
  };
}

/** Whether someone's name or email contains what was typed, ignoring case. */
export function matchesNameOrEmail(
  person: { name: string; email: string },
  query: string,
) {
  return `${person.name} ${person.email}`
    .toLowerCase()
    .includes(query.trim().toLowerCase());
}

/** "1 person" or "12 people". */
export function peopleCount(count: number): string {
  return count === 1 ? "1 person" : `${count} people`;
}
