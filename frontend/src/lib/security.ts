"use client";

import { useQuery } from "@tanstack/react-query";

import { api } from "./api";

export interface Security {
  totp: { enabled: boolean; confirmed_at: string | null };
  recovery_codes_left: number;
  passkeys: { id: string; name: string; created_at: string; last_used_at: string | null; backed_up: boolean }[];
  sessions: { id: string; ip: string | null; user_agent: string; created_at: string; last_seen_at: string; current: boolean }[];
  has_password: boolean;
  reauthenticated: boolean;
}

export const useSecurity = () => useQuery({ queryKey: ["security"], queryFn: () => api.get<Security>("/auth/me/security") });

// -- WebAuthn: JSON options from the server ⇄ the browser's binary API ------

const b64u = {
  decode(s: string) {
    const pad = "=".repeat((4 - (s.length % 4)) % 4);
    const bin = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0)).buffer;
  },
  encode(buf: ArrayBuffer | null) {
    if (!buf) return null;
    let s = "";
    for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  },
};

type Json = Record<string, unknown>;

export const passkeysSupported = () => typeof window !== "undefined" && !!window.PublicKeyCredential;

export async function createPasskey(options: Json) {
  const o = options as { challenge: string; user: { id: string } & Json; excludeCredentials?: { id: string }[] } & Json;
  const cred = (await navigator.credentials.create({
    publicKey: {
      ...(o as unknown as PublicKeyCredentialCreationOptions),
      challenge: b64u.decode(o.challenge),
      user: { ...(o.user as unknown as PublicKeyCredentialUserEntity), id: b64u.decode(o.user.id) },
      excludeCredentials: (o.excludeCredentials ?? []).map((c) => ({ ...c, type: "public-key" as const, id: b64u.decode(c.id) })),
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error("No passkey was created.");
  const r = cred.response as AuthenticatorAttestationResponse;
  return {
    id: cred.id,
    rawId: b64u.encode(cred.rawId),
    type: cred.type,
    response: { clientDataJSON: b64u.encode(r.clientDataJSON), attestationObject: b64u.encode(r.attestationObject), transports: r.getTransports?.() ?? [] },
    clientExtensionResults: cred.getClientExtensionResults(),
  };
}

export async function getPasskey(options: Json) {
  const o = options as { challenge: string; allowCredentials?: { id: string }[] } & Json;
  const cred = (await navigator.credentials.get({
    publicKey: {
      ...(o as unknown as PublicKeyCredentialRequestOptions),
      challenge: b64u.decode(o.challenge),
      allowCredentials: (o.allowCredentials ?? []).map((c) => ({ ...c, type: "public-key" as const, id: b64u.decode(c.id) })),
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error("No passkey was chosen.");
  const r = cred.response as AuthenticatorAssertionResponse;
  return {
    id: cred.id,
    rawId: b64u.encode(cred.rawId),
    type: cred.type,
    response: {
      clientDataJSON: b64u.encode(r.clientDataJSON),
      authenticatorData: b64u.encode(r.authenticatorData),
      signature: b64u.encode(r.signature),
      userHandle: b64u.encode(r.userHandle),
    },
    clientExtensionResults: cred.getClientExtensionResults(),
  };
}

export async function signInWithPasskey() {
  const options = await api.post<Json>("/auth/sign-in/passkey/options");
  const credential = await getPasskey(options);
  return api.post("/auth/sign-in/passkey", { credential });
}

/** A readable name for a browser from its user agent. */
export function deviceName(ua: string) {
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "A browser";
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}
