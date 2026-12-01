import { differenceInCalendarDays, format, formatDistanceToNowStrict, isToday, isYesterday, parseISO } from "date-fns";

export function daysUntil(date: string | null | undefined): number | null {
  if (!date) return null;
  return differenceInCalendarDays(parseISO(date), new Date());
}

export function relativeDay(iso: string) {
  const d = parseISO(iso);
  if (isToday(d)) return `today at ${format(d, "h:mm a")}`;
  if (isYesterday(d)) return `yesterday at ${format(d, "h:mm a")}`;
  return format(d, "d MMM yyyy");
}

export function ago(iso: string) {
  return `${formatDistanceToNowStrict(parseISO(iso))} ago`;
}

export function longDate(iso: string) {
  return format(parseISO(iso), "d MMMM yyyy");
}

export function dueLabel(date: string | null) {
  const days = daysUntil(date);
  if (days === null) return "No target date";
  if (days < 0) return `${Math.abs(days)} day${days === -1 ? "" : "s"} overdue`;
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  return `Due in ${days} days`;
}
