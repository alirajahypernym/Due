"use client";

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { type ReactNode, useState } from "react";
import { Toaster, toast } from "sonner";

import { TooltipProvider } from "@/components/ui/tooltip";
import { ApiError } from "@/lib/api";

function makeClient() {
  return new QueryClient({
    queryCache: new QueryCache(),
    mutationCache: new MutationCache({
      onError: (error, _vars, _ctx, mutation) => {
        // Forms show field errors inline; anything else surfaces as a toast.
        if (mutation.options.meta?.silent) return;
        if (error instanceof ApiError && Object.keys(error.fields).length) return;
        if (error instanceof ApiError && error.code === "plan_required") return; // the plan prompt explains it
        toast.error(error instanceof Error ? error.message : "Something went wrong.");
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 20_000,
        refetchOnWindowFocus: false,
        retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
      },
    },
  });
}

declare module "@tanstack/react-query" {
  interface Register {
    mutationMeta: { silent?: boolean };
  }
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(makeClient);
  return (
    <QueryClientProvider client={client}>
      <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
        <TooltipProvider delay={400}>{children}</TooltipProvider>
        <Toaster
          position="bottom-center"
          toastOptions={{
            classNames: {
              toast:
                "!rounded-lg !border !border-border !bg-popover !text-popover-foreground !shadow-[0_8px_24px_-12px_oklch(0.2_0.02_265/0.25)] !text-sm !font-sans",
              description: "!text-muted-foreground",
            },
          }}
        />
      </ThemeProvider>
    </QueryClientProvider>
  );
}
