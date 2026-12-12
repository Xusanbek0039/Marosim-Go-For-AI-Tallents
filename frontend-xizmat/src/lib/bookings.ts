"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "./api";

export type BookingStatus = "REQUESTED" | "CONFIRMED" | "BLOCKED" | "REJECTED" | "CANCELLED";
export type ServiceEventType = "WEDDING" | "ENGAGEMENT" | "KELIN_SALOM" | "BIRTHDAY" | "ANNIVERSARY" | "OTHER";

export interface Booking {
  id: string;
  package: { id: string; name: string; price_unit: "FIXED" | "HOURLY" } | null;
  cars: { id: string; brand: string; model: string; color: string }[];
  date: string;
  start_time: string | null;
  hours: number | null;
  status: BookingStatus;
  source: "USER" | "PROVIDER";
  event_type: ServiceEventType;
  requester: { id: string; full_name: string; phone_number: string } | null;
  contact_name: string;
  contact_phone: string;
  address: string;
  note: string;
  provider_note: string;
  quoted_price: string | null;
  currency: "UZS";
  decided_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProviderCalendar {
  date_from: string;
  date_to: string;
  daily_capacity: number;
  bookings: Booking[];
}

export const EVENT_TYPE_LABELS: Record<ServiceEventType, string> = {
  WEDDING: "Nikoh to'yi",
  ENGAGEMENT: "Fotiha / unashtiruv",
  KELIN_SALOM: "Kelin salom",
  BIRTHDAY: "Tug'ilgan kun",
  ANNIVERSARY: "Yubiley",
  OTHER: "Boshqa",
};

/** One palette for day cells and the legend. */
export const DAY_TONE = {
  FREE: { label: "Bo'sh", className: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300", dot: "bg-emerald-500" },
  REQUESTED: { label: "So'rov bor", className: "bg-amber-500/18 text-amber-800 dark:text-amber-300", dot: "bg-amber-500" },
  PARTIAL: { label: "Qisman band", className: "bg-cyan-500/18 text-cyan-800 dark:text-cyan-300", dot: "bg-cyan-500" },
  FULL: { label: "To'lgan", className: "bg-blue-600/18 text-blue-800 dark:text-blue-300", dot: "bg-blue-600" },
  BLOCKED: { label: "Yopiq", className: "bg-slate-500/20 text-slate-700 dark:text-slate-300", dot: "bg-slate-500" },
} as const;

export const hhmm = (t: string | null) => (t ? t.slice(0, 5) : "");
const pad = (n: number) => String(n).padStart(2, "0");
export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** "Malibu (oq), S-Class" — the cars of an order in one line. */
export const carsLine = (cars: Booking["cars"]) =>
  cars.map((c) => `${c.brand} ${c.model}${c.color ? ` (${c.color.toLowerCase()})` : ""}`).join(", ");

// ------------------------------------------------------------------ queries
const keys = {
  calendar: (providerId: string) => ["providers", providerId, "calendar"] as const,
  pending: (providerId: string) => ["providers", providerId, "pending"] as const,
};
const base = (id: string) => `/service-provider/providers/${id}`;

export function useCalendar(providerId: string, from: string, to: string) {
  return useQuery({
    queryKey: [...keys.calendar(providerId), from, to],
    queryFn: ({ signal }) => api.get<ProviderCalendar>(`${base(providerId)}/calendar/`, { from, to }, signal),
    placeholderData: keepPreviousData,
  });
}

export function usePendingRequests(providerId: string) {
  return useQuery({
    queryKey: keys.pending(providerId),
    queryFn: () => api.get<Booking[]>(`${base(providerId)}/bookings/`, { status: "REQUESTED", from: isoDate(new Date()) }),
    refetchInterval: 60_000,
  });
}

function useInvalidate(providerId: string) {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: keys.calendar(providerId) });
    qc.invalidateQueries({ queryKey: keys.pending(providerId) });
  };
}

export interface EntryWrite {
  date: string;
  status: "CONFIRMED" | "BLOCKED";
  package?: string | null;
  cars?: string[];
  start_time?: string | null;
  hours?: number | null;
  event_type?: ServiceEventType;
  contact_name?: string;
  contact_phone?: string;
  address?: string;
  provider_note?: string;
}

export function useCreateEntry(providerId: string) {
  const invalidate = useInvalidate(providerId);
  return useMutation({
    mutationFn: (body: EntryWrite) => api.post<Booking>(`${base(providerId)}/bookings/`, body),
    onSuccess: invalidate,
  });
}

export type EntryUpdate = Partial<
  Pick<EntryWrite, "event_type" | "start_time" | "contact_name" | "contact_phone" | "address" | "provider_note">
> & { id: string };

export function useUpdateEntry(providerId: string) {
  const invalidate = useInvalidate(providerId);
  return useMutation({
    mutationFn: ({ id, ...body }: EntryUpdate) => api.patch<Booking>(`${base(providerId)}/bookings/${id}/`, body),
    onSuccess: invalidate,
  });
}

export function useDecide(providerId: string) {
  const invalidate = useInvalidate(providerId);
  return useMutation({
    mutationFn: ({ id, action, provider_note }: { id: string; action: "confirm" | "reject" | "cancel"; provider_note?: string }) =>
      api.post<Booking>(`${base(providerId)}/bookings/${id}/${action}/`, { provider_note }),
    onSuccess: invalidate,
  });
}
