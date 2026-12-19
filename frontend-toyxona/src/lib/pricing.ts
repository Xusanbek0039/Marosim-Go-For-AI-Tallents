"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "./api";
import type { HallSession } from "./schedule";
import type { HallPricingMode } from "./types";

export type PricingRuleType = "SPECIAL_DATE" | "HOLIDAY" | "SEASONAL" | "WEEKEND" | "WEEKDAY" | "DISCOUNT";
export type DiscountKind = "PERCENT" | "AMOUNT";

export interface PricingRule {
  id: string;
  name: string;
  rule_type: PricingRuleType;
  hall: string | null;
  session: string | null;
  start_date: string | null;
  end_date: string | null;
  weekdays: number[];
  amount: string;
  discount_kind: DiscountKind | "";
  priority: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type PricingRuleWrite = Partial<Omit<PricingRule, "id" | "created_at" | "updated_at">>;

export interface Quote {
  date: string;
  hall: string;
  session: string | null;
  pricing_mode: HallPricingMode;
  base_price: string;
  price: string;
  /** Per-guest price after the rules; FIXED: package price ÷ price_guests. */
  price_per_guest: string | null;
  /** Guests charged for = max(guests, min_guests); FIXED without guests: price_guests. */
  billable_guests: number | null;
  currency: "UZS";
  rules: { id: string; name: string; type: PricingRuleType; amount: string; discount_kind?: DiscountKind }[];
}

/** Ordered by precedence: the first matching type sets the price (docs/VENUE_AVAILABILITY.md). */
export const RULE_TYPES: Record<PricingRuleType, { label: string; hint: string }> = {
  SPECIAL_DATE: { label: "Maxsus sana", hint: "Bitta kun yoki qisqa oraliq — eng ustun qoida" },
  HOLIDAY: { label: "Bayram kunlari", hint: "Masalan, Navro'z yoki Yangi yil oralig'i" },
  SEASONAL: { label: "Mavsum", hint: "Masalan, kuzgi to'y mavsumi: sentabr–noyabr" },
  WEEKEND: { label: "Dam olish kunlari", hint: "Tanlangan hafta kunlari" },
  WEEKDAY: { label: "Ish kunlari", hint: "Tanlangan hafta kunlari" },
  DISCOUNT: { label: "Chegirma", hint: "Narx aniqlangandan keyin ayiriladi (foiz yoki summa)" },
};

export const WEEKDAYS = ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"];

const keys = {
  rules: (venueId: string) => ["venues", venueId, "pricing-rules"] as const,
  sessions: (venueId: string, hallId: string) => ["venues", venueId, "halls", hallId, "sessions"] as const,
};

export function usePricingRules(venueId: string) {
  return useQuery({
    queryKey: keys.rules(venueId),
    queryFn: () => api.get<PricingRule[]>(`/venue-owner/venues/${venueId}/pricing-rules/`),
  });
}

export function useHallSessions(venueId: string, hallId: string | null) {
  return useQuery({
    queryKey: keys.sessions(venueId, hallId ?? ""),
    queryFn: () => api.get<HallSession[]>(`/venue-owner/venues/${venueId}/halls/${hallId}/sessions/`),
    enabled: Boolean(hallId),
  });
}

export function useSaveRule(venueId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: PricingRuleWrite & { id?: string }) =>
      id
        ? api.patch<PricingRule>(`/venue-owner/venues/${venueId}/pricing-rules/${id}/`, body)
        : api.post<PricingRule>(`/venue-owner/venues/${venueId}/pricing-rules/`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.rules(venueId) }),
  });
}

export function useDeleteRule(venueId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/venue-owner/venues/${venueId}/pricing-rules/${id}/`),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.rules(venueId) }),
  });
}

export function useQuote(venueId: string, params: { hall: string; session?: string; date: string; guests?: number } | null) {
  return useQuery({
    queryKey: ["venues", venueId, "quote", params],
    queryFn: () => api.get<Quote>(`/venue-owner/venues/${venueId}/quote/`, params ?? undefined),
    enabled: Boolean(params?.hall && params.date),
  });
}
