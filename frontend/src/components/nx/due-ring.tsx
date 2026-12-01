import { cn } from "@/lib/utils";

/** Days ahead at which the ring starts to fill. */
const WINDOW = 14;

/**
 * Due's mark: a ring that fills as a deadline approaches. Empty two weeks out,
 * full on the day, red once it has passed. Null means there is no date.
 */
export function DueRing({
  daysLeft,
  className,
  style,
  size = 16,
  window = WINDOW,
}: {
  daysLeft: number | null;
  className?: string;
  style?: React.CSSProperties;
  size?: number;
  /** Days ahead at which the ring starts to fill; 14 for work, longer for a trial. */
  window?: number;
}) {
  const stroke = Math.max(2, Math.round(size / 12));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const overdue = daysLeft !== null && daysLeft < 0;
  const today = daysLeft === 0;
  const fill =
    daysLeft === null ? 0 : Math.min(1, Math.max(0, 1 - daysLeft / window));

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden
      style={style}
      className={cn(
        "shrink-0 -rotate-90",
        overdue ? "text-destructive" : today ? "text-warning" : "text-primary",
        className,
      )}
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="currentColor"
        strokeWidth={stroke}
        strokeDasharray={daysLeft === null ? "2 3" : undefined}
        className={daysLeft === null ? "opacity-40" : "opacity-15"}
      />
      {fill > 0 && (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - fill)}
          className="nx-draw"
          style={{ ["--nx-c" as string]: c }}
        />
      )}
      {overdue && (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r - stroke * 1.5}
          fill="currentColor"
        />
      )}
    </svg>
  );
}
