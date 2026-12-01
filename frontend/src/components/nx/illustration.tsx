import { cn } from "@/lib/utils";

export type Scene =
  | "clear"
  | "inbox"
  | "documents"
  | "search"
  | "conversation"
  | "list"
  | "broken"
  | "lost"
  | "missing"
  | "subscribed";

/**
 * Small drawings in the app's own vocabulary: the ring, hairlines, the
 * runway bar, the brand blue. Nothing figurative, so they sit with the data
 * instead of decorating it. 96 by 72 viewbox; scale with `className`.
 */
export function Illustration({
  scene,
  className,
}: {
  scene: Scene;
  className?: string;
}) {
  const ink = "var(--foreground)";
  const line = "var(--border)";
  const blue = "var(--primary)";
  const muted = "var(--muted)";

  return (
    <svg
      viewBox="0 0 96 72"
      aria-hidden
      className={cn("h-18 w-24 shrink-0", className)}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {scene === "clear" && (
        <>
          <line x1="8" y1="58" x2="88" y2="58" stroke={line} />
          <circle
            cx="48"
            cy="32"
            r="16"
            stroke={blue}
            strokeWidth="2.5"
            opacity="0.2"
          />
          <path
            d="M32 32 a16 16 0 1 1 32 0"
            stroke={blue}
            strokeWidth="2.5"
            className="nx-draw"
            strokeDasharray="50.3"
            style={{ ["--nx-c" as string]: 50.3 }}
          />
          <path d="M40 33 l6 6 l11 -12" stroke={blue} strokeWidth="2.5" />
        </>
      )}
      {scene === "inbox" && (
        <>
          <rect x="14" y="16" width="68" height="10" rx="3" fill={muted} />
          <rect
            x="14"
            y="31"
            width="68"
            height="10"
            rx="3"
            fill={muted}
            opacity="0.6"
          />
          <rect
            x="14"
            y="46"
            width="68"
            height="10"
            rx="3"
            fill={muted}
            opacity="0.3"
          />
          <circle cx="22" cy="21" r="2.5" fill={blue} />
          <line
            x1="30"
            y1="21"
            x2="58"
            y2="21"
            stroke={ink}
            strokeOpacity="0.25"
            strokeWidth="2"
          />
          <line
            x1="30"
            y1="36"
            x2="50"
            y2="36"
            stroke={ink}
            strokeOpacity="0.15"
            strokeWidth="2"
          />
        </>
      )}
      {scene === "documents" && (
        <>
          <path
            d="M14 22 h22 l6 6 h40 v30 a3 3 0 0 1 -3 3 h-62 a3 3 0 0 1 -3 -3 z"
            stroke={ink}
            strokeOpacity="0.3"
            strokeWidth="1.5"
          />
          <path d="M14 30 h68" stroke={line} />
          <circle
            cx="48"
            cy="45"
            r="7"
            stroke={blue}
            strokeWidth="2"
            strokeDasharray="2.5 3"
            opacity="0.7"
          />
        </>
      )}
      {scene === "search" && (
        <>
          <circle
            cx="42"
            cy="32"
            r="16"
            stroke={ink}
            strokeOpacity="0.3"
            strokeWidth="2"
          />
          <line
            x1="54"
            y1="44"
            x2="68"
            y2="58"
            stroke={ink}
            strokeOpacity="0.3"
            strokeWidth="2.5"
          />
          <line x1="34" y1="32" x2="50" y2="32" stroke={line} strokeWidth="2" />
          <line x1="38" y1="27" x2="46" y2="27" stroke={line} strokeWidth="2" />
          <line x1="38" y1="37" x2="46" y2="37" stroke={line} strokeWidth="2" />
        </>
      )}
      {scene === "conversation" && (
        <>
          <path
            d="M14 18 h44 a4 4 0 0 1 4 4 v14 a4 4 0 0 1 -4 4 h-30 l-8 7 v-7 h-6 a4 4 0 0 1 -4 -4 v-14 a4 4 0 0 1 4 -4 z"
            stroke={ink}
            strokeOpacity="0.3"
            strokeWidth="1.5"
          />
          <path
            d="M38 40 h44 a4 4 0 0 1 4 4 v10 a4 4 0 0 1 -4 4 h-6 v7 l-8 -7 h-30 a4 4 0 0 1 -4 -4 v-10 a4 4 0 0 1 4 -4 z"
            stroke={blue}
            strokeWidth="1.5"
            opacity="0.8"
          />
          <line x1="22" y1="26" x2="50" y2="26" stroke={line} strokeWidth="2" />
          <line x1="22" y1="32" x2="40" y2="32" stroke={line} strokeWidth="2" />
        </>
      )}
      {scene === "list" && (
        <>
          <line x1="14" y1="20" x2="82" y2="20" stroke={line} />
          <line x1="14" y1="36" x2="82" y2="36" stroke={line} />
          <line x1="14" y1="52" x2="82" y2="52" stroke={line} />
          <circle cx="22" cy="28" r="3" stroke={blue} strokeWidth="1.5" />
          <circle
            cx="22"
            cy="44"
            r="3"
            stroke={ink}
            strokeOpacity="0.25"
            strokeWidth="1.5"
          />
          <line
            x1="30"
            y1="28"
            x2="60"
            y2="28"
            stroke={muted}
            strokeWidth="3"
          />
          <line
            x1="30"
            y1="44"
            x2="52"
            y2="44"
            stroke={muted}
            strokeWidth="3"
          />
        </>
      )}
      {scene === "broken" && (
        <>
          <line x1="8" y1="58" x2="88" y2="58" stroke={line} />
          <path
            d="M34 42 a16 16 0 1 1 28 0"
            stroke={ink}
            strokeOpacity="0.3"
            strokeWidth="2.5"
          />
          <path
            d="M40 46 l-4 8"
            stroke="var(--destructive)"
            strokeWidth="2.5"
          />
          <path d="M56 46 l4 8" stroke="var(--destructive)" strokeWidth="2.5" />
          <circle cx="48" cy="30" r="2" fill="var(--destructive)" />
        </>
      )}
      {scene === "lost" && (
        <>
          <line x1="8" y1="50" x2="60" y2="50" stroke={line} strokeWidth="2" />
          <line
            x1="66"
            y1="50"
            x2="88"
            y2="50"
            stroke={line}
            strokeWidth="2"
            strokeDasharray="2 4"
          />
          <circle cx="8" cy="50" r="2" fill={blue} />
          <circle
            cx="76"
            cy="26"
            r="9"
            stroke={blue}
            strokeWidth="2"
            strokeDasharray="3 3"
            opacity="0.7"
          />
          <path
            d="M76 22 v5 l3 2"
            stroke={blue}
            strokeWidth="1.5"
            opacity="0.7"
          />
        </>
      )}
      {scene === "missing" && (
        <>
          {/* A project card that is not there: dashed, its cover faded, with
              a lens over it asking where it went. */}
          <line x1="8" y1="62" x2="88" y2="62" stroke={line} />
          <rect
            x="20"
            y="8"
            width="40"
            height="48"
            rx="4"
            stroke={ink}
            strokeOpacity="0.3"
            strokeWidth="1.5"
            strokeDasharray="3 3"
          />
          <path
            d="M24 9 h32 a3 3 0 0 1 3 3 v10 h-38 v-10 a3 3 0 0 1 3 -3 z"
            fill={muted}
          />
          <line x1="26" y1="32" x2="48" y2="32" stroke={line} strokeWidth="2" />
          <line x1="26" y1="38" x2="40" y2="38" stroke={line} strokeWidth="2" />
          <circle
            cx="64"
            cy="42"
            r="11"
            fill="var(--background)"
            stroke={blue}
            strokeWidth="2.5"
          />
          <line x1="72" y1="50" x2="80" y2="58" stroke={blue} strokeWidth="3" />
          <path
            d="M60.5 39 a3.5 3.5 0 1 1 5 3.2 c-1 .5 -1.5 1.2 -1.5 2.3"
            stroke={blue}
            strokeWidth="2"
          />
          <circle cx="64" cy="48.5" r="1.2" fill={blue} />
        </>
      )}
      {scene === "subscribed" && (
        <>
          {/* The plan as a card, its runway bar full, and the ring closing
              around a tick beside it, with a few short rays. */}
          <line x1="8" y1="62" x2="88" y2="62" stroke={line} />
          <rect
            x="14"
            y="12"
            width="44"
            height="44"
            rx="4"
            fill="var(--background)"
            stroke={ink}
            strokeOpacity="0.3"
            strokeWidth="1.5"
          />
          <line
            x1="22"
            y1="22"
            x2="44"
            y2="22"
            stroke={ink}
            strokeOpacity="0.5"
            strokeWidth="2"
          />
          <line x1="22" y1="29" x2="36" y2="29" stroke={line} strokeWidth="2" />
          <rect x="22" y="42" width="28" height="4" rx="2" fill={muted} />
          <rect
            x="22"
            y="42"
            width="28"
            height="4"
            rx="2"
            fill={blue}
            className="nx-grow"
          />
          <circle cx="66" cy="38" r="13" fill="var(--background)" />
          <circle
            cx="66"
            cy="38"
            r="13"
            stroke={blue}
            strokeWidth="2.5"
            opacity="0.2"
          />
          <circle
            cx="66"
            cy="38"
            r="13"
            stroke={blue}
            strokeWidth="2.5"
            className="nx-draw"
            strokeDasharray="81.7"
            transform="rotate(-90 66 38)"
            style={{ ["--nx-c" as string]: 81.7 }}
          />
          <path d="M60 38.5 l4.5 4.5 l8 -9" stroke={blue} strokeWidth="2.5" />
          <line
            x1="82"
            y1="22"
            x2="86"
            y2="18"
            stroke={blue}
            strokeWidth="1.5"
            opacity="0.7"
          />
          <line
            x1="84"
            y1="30"
            x2="89"
            y2="29"
            stroke={blue}
            strokeWidth="1.5"
            opacity="0.7"
          />
          <line
            x1="76"
            y1="17"
            x2="77"
            y2="12"
            stroke={blue}
            strokeWidth="1.5"
            opacity="0.7"
          />
        </>
      )}
    </svg>
  );
}
