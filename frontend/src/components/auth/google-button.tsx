"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { ApiError, api } from "@/lib/api";
import type { Me } from "@/lib/types";

type Result = Me | { mfa_required: true; methods: string[] };
type GoogleId = {
  accounts: { id: {
    initialize: (o: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: string }) => void;
    renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
  } };
};
declare global { interface Window { google?: GoogleId } }

let loading: Promise<void> | null = null;
function loadScript() {
  loading ??= new Promise((resolve, reject) => {
    const s = Object.assign(document.createElement("script"), { src: "https://accounts.google.com/gsi/client", async: true, defer: true });
    s.onload = () => resolve();
    s.onerror = () => { loading = null; reject(new Error("Google sign-in couldn't load.")); };
    document.head.append(s);
  });
  return loading;
}

/** "Sign in with Google" (or "Sign up with Google"). Hidden unless the server has a
 *  Google client id configured. */
export function GoogleButton({ mode, onResult, onError }: { mode: "signin" | "signup"; onResult: (r: Result) => void; onError: (message: string) => void }) {
  const { data } = useQuery({ queryKey: ["google-config"], queryFn: () => api.get<{ client_id: string | null }>("/auth/google/config"), staleTime: Infinity });
  const box = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const cb = useRef({ onResult, onError });
  cb.current = { onResult, onError };
  const clientId = data?.client_id;

  useEffect(() => {
    if (!clientId || !box.current) return;
    let live = true;
    loadScript().then(() => {
      if (!live || !window.google || !box.current) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: async ({ credential }) => {
          setBusy(true);
          try {
            cb.current.onResult(await api.post<Result>("/auth/google", { token: credential, create: mode === "signup" }));
          } catch (e) {
            cb.current.onError(e instanceof ApiError ? e.message : "Google sign-in didn't work. Try again.");
          } finally {
            setBusy(false);
          }
        },
      });
      window.google.accounts.id.renderButton(box.current, {
        type: "standard", theme: "outline", size: "large", shape: "rectangular", logo_alignment: "center",
        text: mode === "signup" ? "signup_with" : "signin_with", width: Math.min(400, box.current.offsetWidth || 320),
      });
    }).catch((e: Error) => cb.current.onError(e.message));
    return () => { live = false; };
  }, [clientId, mode]);

  if (!clientId) return null;
  return (
    <div className="flex flex-col gap-3" aria-busy={busy}>
      <div className="text-muted-foreground flex items-center gap-3 text-xs"><span className="bg-border h-px flex-1" />or<span className="bg-border h-px flex-1" /></div>
      <div ref={box} className="flex min-h-10 justify-center" />
    </div>
  );
}
