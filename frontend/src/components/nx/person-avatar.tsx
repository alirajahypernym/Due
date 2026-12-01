import { PersonPhoto } from "@/components/nx/person-photo";
import { initial } from "@/lib/initials";
import { cn } from "@/lib/utils";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const HUES = [212, 258, 300, 340, 22, 62, 150, 178];

function hue(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 997;
  return HUES[h % HUES.length];
}

/**
 * The tint an avatar's `nx-avatar` class reads, as its `--av-*` variables:
 * one hue picked from the name, so the same name is always the same colour.
 */
export function avatarTint(name: string): React.CSSProperties {
  const h = hue(name);
  return {
    "--av-bg": `oklch(0.9 0.05 ${h})`,
    "--av-fg": `oklch(0.38 0.11 ${h})`,
    "--av-bg-dark": `oklch(0.32 0.06 ${h})`,
    "--av-fg-dark": `oklch(0.85 0.08 ${h})`,
  } as React.CSSProperties;
}

function initials(name: string, count: number) {
  return name
    .split(" ")
    .map((part) => initial(part))
    .slice(0, count)
    .join("")
    .toUpperCase();
}

/** What a screen reader hears after the name of someone online. */
const ONLINE_WORDS = ", online";

/**
 * ", online" for a screen reader, after the name of someone online that is
 * shown beside their avatar; nothing for anyone else. The avatar's green
 * dot is hidden from screen readers, so this says it in words.
 */
export function OnlineNote({ online }: { online: boolean }) {
  return online ? <span className="sr-only">{ONLINE_WORDS}</span> : null;
}

/**
 * A person as a tinted circle of initials; the tint is stable per name.
 * `invited` draws someone who has not signed up yet as a dashed outline
 * without the tint, since dashed means "not yet real" (DESIGN.md). The name
 * shows on hover as the browser's title, unless `titled` is false because a
 * tooltip around the avatar shows it instead.
 *
 * `online` adds the green dot. Where the name is shown beside the avatar,
 * that name says "online" to a screen reader (`OnlineNote`). Where the
 * avatar stands alone, `announce` has it say the name itself, and ", online"
 * when it applies, in place of the initials.
 */
export function PersonAvatar({
  name,
  className,
  size = "md",
  online = false,
  invited = false,
  titled = true,
  announce = false,
  photoUrl = null,
  personId = null,
}: {
  name: string;
  className?: string;
  size?: "xs" | "sm" | "md";
  /**
   * Shows a green dot: the API's `online`, a signed-in request in the last
   * 10 minutes (Presence in docs/api.yaml).
   */
  online?: boolean;
  /** The person was invited and has not signed up yet. */
  invited?: boolean;
  titled?: boolean;
  /** Says the name, and whether they are online, to a screen reader. */
  announce?: boolean;
  /**
   * Their photo (photoOf), centre-cropped in the circle, with the initials
   * shown until it loads and when it fails; null for none.
   */
  photoUrl?: string | null;
  /**
   * A stable id of the person, their user id, that keeps a photo theirs
   * while a fresh link loads. Without one the name stands in, so two
   * people of the same name in one place could briefly share a photo.
   */
  personId?: string | null;
}) {
  const initialsText = initials(name, size === "xs" ? 1 : 2);
  // A photo covers the initials once it loads; an invited person has none.
  const letters =
    photoUrl && !invited ? (
      <PersonPhoto url={photoUrl} identity={personId ?? name}>
        {initialsText}
      </PersonPhoto>
    ) : (
      initialsText
    );
  return (
    <span
      title={titled ? (online ? `${name}, online` : name) : undefined}
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center rounded-full font-medium tracking-wide select-none",
        invited
          ? "border-foreground/30 text-muted-foreground border border-dashed"
          : "nx-avatar",
        size === "xs" && "size-5 text-[0.5625rem]",
        size === "sm" && "size-6 text-[0.625rem]",
        size === "md" && "size-8 text-xs",
        className,
      )}
      style={avatarTint(name)}
    >
      {announce ? (
        <>
          <span aria-hidden>{letters}</span>
          <span className="sr-only">
            {name}
            {online && ONLINE_WORDS}
          </span>
        </>
      ) : (
        letters
      )}
      {online && (
        <span
          aria-hidden
          className={cn(
            "ring-background absolute rounded-full bg-[oklch(0.7_0.17_150)] ring-2",
            size === "md"
              ? "-right-px -bottom-px size-2.5"
              : "-right-0.5 -bottom-0.5 size-2",
          )}
        />
      )}
    </span>
  );
}

/**
 * One person of a `PersonStack`: their name, whether they are online, and
 * their photo (photoOf) when they have one.
 */
export type StackPerson = {
  name: string;
  online?: boolean;
  photoUrl?: string | null;
  /** Their user id, which keeps their photo theirs; see PersonAvatar. */
  id?: string | null;
};

/**
 * The first few people as overlapping avatars, and how many more as a chip
 * that widens to fit the count. `total`, when the people are only a preview
 * of a longer list, is how many there are in all. Hovering an avatar shows
 * the name, and a screen reader reads it, with ", online" for someone
 * online; hovering the chip names the people it stands for that `people`
 * holds, and counts the rest.
 */
export function PersonStack({
  people,
  total,
  max = 4,
  className,
}: {
  people: StackPerson[];
  total?: number;
  max?: number;
  className?: string;
}) {
  const shown = people.slice(0, max);
  const rest = Math.max(total ?? people.length, people.length) - shown.length;
  const hidden = people.slice(max).map((person) => person.name);
  const unnamed = rest - hidden.length;

  return (
    // Each avatar sits over the next, so every online dot, bottom-right,
    // shows whole; the "+n" chip sits over the last avatar. `isolate` keeps
    // these layers inside the stack.
    <span className={cn("isolate inline-flex items-center", className)}>
      {shown.map(
        ({ name, online = false, photoUrl = null, id = null }, index) => (
          <Tooltip key={`${index}-${name}`}>
            <TooltipTrigger
              render={<span />}
              className="relative -ml-1.5 inline-flex rounded-full first:ml-0"
              style={{ zIndex: shown.length - index }}
            >
              <PersonAvatar
                name={name}
                size="xs"
                online={online}
                photoUrl={photoUrl}
                personId={id}
                titled={false}
                announce
                className="ring-background ring-2"
              />
            </TooltipTrigger>
            <TooltipContent>{online ? `${name}, online` : name}</TooltipContent>
          </Tooltip>
        ),
      )}
      {rest > 0 && (
        <Tooltip>
          <TooltipTrigger
            render={<span />}
            style={{ zIndex: shown.length + 1 }}
            className="bg-muted text-muted-foreground ring-background relative -ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[0.5625rem] font-medium whitespace-nowrap tabular-nums ring-2"
          >
            +{rest}
          </TooltipTrigger>
          <TooltipContent className="flex-col items-start gap-0.5">
            {hidden.map((name, index) => (
              <span key={`${index}-${name}`}>{name}</span>
            ))}
            {unnamed > 0 && (
              <span>
                {hidden.length > 0 ? `and ${unnamed} more` : `${unnamed} more`}
              </span>
            )}
          </TooltipContent>
        </Tooltip>
      )}
    </span>
  );
}
