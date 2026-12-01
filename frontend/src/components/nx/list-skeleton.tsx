import { Skeleton } from "@/components/ui/skeleton";

/** Stands in for a list of rows while it loads. */
export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="grid grid-cols-1 gap-2">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-18 w-full" />
      ))}
    </div>
  );
}
