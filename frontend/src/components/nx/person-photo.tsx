"use client";

import type { ReactNode } from "react";
import { Avatar } from "@base-ui/react/avatar";
import { useSettledImage } from "@/lib/use-settled-image";

/**
 * A person's photo filling their avatar's circle, centre-cropped. Until it
 * has loaded, or when it fails (an expired link, a broken file), the
 * initials (`children`) show instead, as Base UI's Avatar does. A fresh link
 * for the same photo, as every answer of the API brings, is taken only when
 * the one in use is about to expire, and swapped in once it has loaded
 * (useSettledImage), so a refetch does not drop to the initials. `identity` keys it, a stable id of the person (their user id),
 * so another person's photo is never kept, even one of the same name.
 */
export function PersonPhoto({
  url,
  identity,
  children,
}: {
  url: string;
  identity: string;
  children: ReactNode;
}) {
  const src = useSettledImage(url, identity);
  return (
    <Avatar.Root className="absolute inset-0 flex items-center justify-center overflow-hidden rounded-full">
      {src && (
        <Avatar.Image
          src={src}
          alt=""
          className="size-full rounded-full object-cover"
        />
      )}
      <Avatar.Fallback>{children}</Avatar.Fallback>
    </Avatar.Root>
  );
}
