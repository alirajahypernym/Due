"use client";

import { useQuery } from "@tanstack/react-query";

import { api } from "./api";

export interface PlanOffer {
  id: "TEAMS" | "ENTERPRISE";
  name: string;
  self_serve: boolean;
  currency?: string;
  per?: string;
  prices?: Record<"month" | "year", { amount: number; available: boolean }>;
  contact?: string;
  features: string[];
}

export interface Billing {
  configured: boolean;
  plan: "TRIAL" | "TEAMS" | "ENTERPRISE";
  plan_label: string;
  trial_ends_at: string | null;
  trial_days_left: number | null;
  read_only: boolean;
  seats: { used: number; max: number };
  subscription: { plan: string; interval: "month" | "year"; status: string; seats: number; current_period_end: string | null; cancel_at_period_end: boolean } | null;
  has_customer: boolean;
  plans: PlanOffer[];
  invoices: { id: string; number: string | null; status: string; total: number; currency: string; created: number; url: string | null }[];
}

export const useBilling = () => useQuery({ queryKey: ["billing"], queryFn: () => api.get<Billing>("/billing?invoices=1"), retry: false });

export function money(cents: number, currency = "usd") {
  return new Intl.NumberFormat(undefined, { style: "currency", currency: currency.toUpperCase(), maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
}
