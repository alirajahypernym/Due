"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Illustration, type Scene } from "@/components/nx/illustration";

/**
 * Something broke or is not there. Say which, say what to do, and in
 * development show the message so it can be fixed.
 */
export function ErrorScreen({
  scene,
  title,
  description,
  error,
  onRetry,
  homeHref = "/nx",
  homeLabel = "Go to home",
}: {
  scene: Scene;
  title: string;
  description: string;
  error?: Error & { digest?: string };
  onRetry?: () => void;
  /** Where "Go to home" leads; null leaves the button out. */
  homeHref?: string | null;
  /** The words on that button, when it leads somewhere other than home. */
  homeLabel?: string;
}) {
  const development = process.env.NODE_ENV === "development";

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-16">
      <div className="nx-rise flex w-full max-w-md flex-col items-center gap-5 text-center">
        <Illustration scene={scene} className="h-24 w-32" />
        <div className="flex flex-col gap-2">
          <h1 className="font-heading text-[2rem]/[1.05] tracking-[-0.01em] text-balance">
            {title}
          </h1>
          <p className="text-muted-foreground text-sm/relaxed text-pretty">
            {description}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {onRetry && (
            <Button className="h-7 px-2.5 text-sm" onClick={onRetry}>
              Try again
            </Button>
          )}
          {homeHref !== null && (
            <Button
              variant={onRetry ? "outline" : "default"}
              className="h-7 px-2.5 text-sm"
              nativeButton={false}
              render={<Link href={homeHref} />}
            >
              {homeLabel}
            </Button>
          )}
        </div>
        {error?.digest && (
          <p className="text-muted-foreground text-xs">
            Reference {error.digest}, if you need to tell us about it.
          </p>
        )}
        {development && error && (
          <pre className="border-destructive/30 bg-destructive/5 text-destructive mt-2 w-full overflow-x-auto rounded-md border p-3 text-left text-xs whitespace-pre-wrap">
            {error.message}
          </pre>
        )}
      </div>
    </div>
  );
}
