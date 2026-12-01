import type { ComponentProps } from "react";
import Link from "next/link";

const QUIET_LINK_CLASS =
  "text-muted-foreground hover:text-foreground text-sm underline-offset-4 hover:underline";

/** A muted text link that underlines on hover, for a way out beside a heading or under a form. */
export function QuietLink({
  className,
  ...props
}: ComponentProps<typeof Link>) {
  return (
    <Link
      {...props}
      className={
        className ? `${QUIET_LINK_CLASS} ${className}` : QUIET_LINK_CLASS
      }
    />
  );
}
