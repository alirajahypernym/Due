import type { ReactNode } from "react";
import { Illustration, type Scene } from "@/components/nx/illustration";
import { cn } from "@/lib/utils";

/**
 * An empty screen is an invitation to act: a drawing, a sentence on what
 * this place is for, and the one thing to do next.
 */
export function EmptyState({
  scene,
  title,
  description,
  action,
  compact = false,
  className,
}: {
  scene: Scene;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  /** Inline in a list rather than filling a pane: less padding, smaller text. */
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "nx-rise flex flex-col items-center text-center",
        compact ? "gap-2 px-4 py-8" : "gap-3 px-6 py-14",
        className,
      )}
    >
      {/* One size everywhere, compact or not (the size of the Requests
          tab's empty view). */}
      <Illustration scene={scene} className="h-24 w-32" />
      <p className={cn("font-medium", compact ? "text-sm" : "text-base")}>
        {title}
      </p>
      {description && (
        <p className="text-muted-foreground max-w-xs text-sm text-pretty">
          {description}
        </p>
      )}
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}
