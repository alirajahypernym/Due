import { DueRing } from "@/components/nx/due-ring";
import { cn } from "@/lib/utils";

/** The day the mock data is written for. */
const MOCK_TODAY = new Date(2026, 8, 13);

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function shortDate(date: Date) {
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

function pct(days: number, horizon: number) {
  return `${Math.min(100, (days / horizon) * 100)}%`;
}

/** Date ticks along the top of a runway, with the pulsing "now" at the start. */
export function RunwayRuler({
  from = MOCK_TODAY,
  horizon,
  tickDays,
  className,
}: {
  from?: Date;
  horizon: number;
  tickDays: number;
  className?: string;
}) {
  const ticks = [];
  for (let day = 0; day < horizon; day += tickDays) {
    const date = new Date(from);
    date.setDate(from.getDate() + day);
    ticks.push({ day, label: day === 0 ? "Today" : shortDate(date) });
  }

  return (
    <div
      className={cn("text-muted-foreground relative h-6 text-xs", className)}
    >
      {ticks.map((tick) => (
        <span
          key={tick.day}
          className="absolute top-0 flex -translate-x-1/2 items-center gap-1.5 first:translate-x-0"
          style={{ left: pct(tick.day, horizon) }}
        >
          {tick.day === 0 && (
            <span
              aria-hidden
              className="nx-now bg-primary relative size-1.5 rounded-full"
            />
          )}
          {tick.label}
        </span>
      ))}
    </div>
  );
}

/**
 * A bar from today to a target date; the filled part is how much of the work
 * is done. A short bar that is mostly empty is the one to worry about.
 */
export function RunwayBar({
  days,
  done,
  dateLabel,
  horizon,
  delay = 0,
}: {
  /** Days to the target date; null when there is none. */
  days: number | null;
  /** Share of the work done, 0 to 1. */
  done: number;
  dateLabel: string | null;
  horizon: number;
  delay?: number;
}) {
  const past = days !== null && days < 0;

  return (
    <span className="relative flex h-10 items-center">
      <span
        aria-hidden
        className="bg-foreground/20 absolute inset-y-0 left-0 w-px"
      />
      {days === null ? (
        <span className="flex w-full items-center gap-3">
          <span
            aria-hidden
            className="border-foreground/25 h-px flex-1 border-t border-dashed"
          />
          <span className="text-muted-foreground text-sm whitespace-nowrap">
            No target date
          </span>
        </span>
      ) : (
        <span
          className="relative flex h-full items-center"
          // Past the horizon the bar fills the track but leaves room for
          // its label, so the label never runs into whatever sits beside.
          style={{
            width:
              days > horizon
                ? "calc(100% - 9rem)"
                : pct(Math.max(days, 0), horizon),
          }}
        >
          <span
            className={cn(
              "nx-grow bg-foreground/8 h-2 w-full rounded-r-sm",
              past && "bg-destructive/15",
            )}
            style={{ "--nx-delay": `${delay}ms` } as React.CSSProperties}
          >
            <span
              className={cn(
                "block h-full rounded-r-sm",
                past ? "bg-destructive" : "bg-primary",
              )}
              style={{ width: `${done * 100}%` }}
            />
          </span>
          <span className="absolute top-1/2 left-full flex -translate-y-1/2 items-center gap-1.5 pl-3 text-sm whitespace-nowrap">
            <DueRing daysLeft={days} size={14} />
            <span className={cn("font-medium", past && "text-destructive")}>
              {days === 0
                ? "Today"
                : past
                  ? `${-days} days ago`
                  : `${days} days`}
            </span>
            <span className="text-muted-foreground hidden sm:inline">
              {dateLabel}
            </span>
          </span>
        </span>
      )}
    </span>
  );
}
