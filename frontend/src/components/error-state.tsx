import * as React from "react";
import { TriangleAlertIcon } from "lucide-react";

function getApiErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

type ErrorStateVariant = "page" | "inline" | "card";

export interface ErrorStateProps {
  title?: string;
  description?: React.ReactNode;
  /**
   * Raw error object. When provided, a `<details>` block with the extracted
   * message (via `getApiErrorMessage`) is rendered for debugging.
   */
  error?: unknown;
  onRetry?: () => void;
  variant?: ErrorStateVariant;
  className?: string;
}

const DEFAULT_TITLE = "Something went wrong";
const DEFAULT_DESCRIPTION =
  "Try again in a moment. If this keeps happening, contact support.";

/**
 * Unified error surface for page-level failures. Use at the top of a route
 * (or any query-driven panel) when the fetch fails. For inline field errors
 * inside forms, keep using `getFieldErrors` and the `Field` component.
 */
export function ErrorState({
  title = DEFAULT_TITLE,
  description = DEFAULT_DESCRIPTION,
  error,
  onRetry,
  variant = "page",
  className,
}: ErrorStateProps) {
  const detailMessage =
    error !== undefined ? getApiErrorMessage(error, "") : "";

  const body = (
    <Alert variant="destructive" className={cn("max-w-xl", className)}>
      <TriangleAlertIcon />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        <div className="flex flex-col gap-2">
          <span>{description}</span>
          {detailMessage ? (
            <details className="text-muted-foreground text-xs">
              <summary className="cursor-pointer select-none">Details</summary>
              <p className="mt-1 font-mono wrap-break-word">{detailMessage}</p>
            </details>
          ) : null}
          {onRetry ? (
            <div className="mt-1">
              <Button size="sm" variant="outline" onClick={onRetry}>
                Try again
              </Button>
            </div>
          ) : null}
        </div>
      </AlertDescription>
    </Alert>
  );

  if (variant === "inline") {
    return body;
  }

  if (variant === "card") {
    return <div className={cn("p-4", className)}>{body}</div>;
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-6 py-6">
      {body}
    </div>
  );
}
