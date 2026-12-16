"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "./api";
import type { Stats } from "./reviews";
import type { Region } from "./venues";

// -------------------------------------------------------------------- types
export type ServiceCategory = "KORTEJ" | "HOME_DECOR" | "BIRTHDAY_DECOR";
export type ServiceEventType = "WEDDING" | "ENGAGEMENT" | "KELIN_SALOM" | "BIRTHDAY" | "ANNIVERSARY" | "OTHER";
export type ServiceBookingStatus = "REQUESTED" | "CONFIRMED" | "BLOCKED" | "REJECTED" | "CANCELLED";

export interface ServiceProvider {
  stats: Stats;
  is_verified: boolean;
  id: string;
  name: string;
  category: ServiceCategory;
  description: string;
  address: string;
  region: Region;
  district: string;
  phone_number: string;
  cover_image: string | null;
  base_price: string;
  currency: "UZS";
  images: { id: string; image: string; position: number }[];
}

export interface ServicePackage {
  id: string;
  name: string;
  description: string;
  price: string;
  price_unit: "FIXED" | "HOURLY";
  min_hours: number;
  includes: string[];
  image: string | null;
}

export interface KortejCar {
  id: string;
  brand: string;
  model: string;
  color: string;
  year: number | null;
  seats: number;
  hourly_price: string;
  min_hours: number;
  with_driver: boolean;
  decoration_included: boolean;
  image: string | null;
}

export interface ProviderDetail {
  provider: ServiceProvider;
  packages: ServicePackage[];
  cars: KortejCar[];
}

/** Free days only: closed, full and past days are missing. */
export interface ProviderAvailability {
  date_from: string;
  date_to: string;
  days: Record<string, { remaining: number; busy_cars: string[] }>;
}

export interface Quote {
  hours: number | null;
  price: string;
  currency: string;
}

export interface MyServiceBooking {
  id: string;
  provider: { id: string; name: string; category: ServiceCategory; address: string; phone_number: string };
  package: { id: string; name: string; price_unit: "FIXED" | "HOURLY" } | null;
  cars: { id: string; brand: string; model: string; color: string }[];
  date: string;
  start_time: string | null;
  hours: number | null;
  status: ServiceBookingStatus;
  event_type: ServiceEventType;
  contact_phone: string;
  address: string;
  note: string;
  quoted_price: string | null;
  currency: "UZS";
  decided_at: string | null;
  created_at: string;
}

// ------------------------------------------------------------------- labels
export const CATEGORY: Record<ServiceCategory, { label: string; short: string; hint: string; gradient: string }> = {
  KORTEJ: { label: "Kortej", short: "Kortej", hint: "To'y korteji: mashinalar soatbay, haydovchi va bezak bilan", gradient: "from-slate-800 to-blue-600" },
  HOME_DECOR: {
    label: "Kelin-kuyov uyi dekoratsiyasi",
    short: "Uy dekoratsiyasi",
    hint: "Kelin-kuyov xonasi va uyini bezash",
    gradient: "from-rose-500 to-amber-400",
  },
  BIRTHDAY_DECOR: {
    label: "Tug'ilgan kun dekoratsiyasi",
    short: "Tug'ilgan kun",
    hint: "Sharlar, fotozona va tabrik bezaklari",
    gradient: "from-fuchsia-500 to-cyan-400",
  },
};

export const SERVICE_EVENT_LABELS: Record<ServiceEventType, string> = {
  WEDDING: "Nikoh to'yi",
  ENGAGEMENT: "Fotiha / unashtiruv",
  KELIN_SALOM: "Kelin salom",
  BIRTHDAY: "Tug'ilgan kun",
  ANNIVERSARY: "Yubiley",
  OTHER: "Boshqa",
};

export const SERVICE_STATUS: Record<ServiceBookingStatus, { label: string; tone: "neutral" | "brand" | "success" | "warning" | "danger"; hint: string }> = {
  REQUESTED: { label: "Kutilmoqda", tone: "warning", hint: "Xizmat ko'rsatuvchi so'rovingizni ko'rib chiqmoqda." },
  CONFIRMED: { label: "Tasdiqlandi", tone: "success", hint: "Sana siz uchun band qilindi." },
  BLOCKED: { label: "Yopiq", tone: "neutral", hint: "" },
  REJECTED: { label: "Rad etildi", tone: "danger", hint: "Boshqa sana yoki xizmat tanlang." },
  CANCELLED: { label: "Bekor qilindi", tone: "neutral", hint: "" },
};

export const carsLine = (cars: { brand: string; model: string; color: string }[]) =>
  cars.map((c) => `${c.brand} ${c.model}${c.color ? ` (${c.color.toLowerCase()})` : ""}`).join(", ");

// ------------------------------------------------------------------ queries
const keys = {
  catalog: (params: object) => ["services", "catalog", params] as const,
  detail: (id: string) => ["services", "detail", id] as const,
  availability: (id: string, from: string, to: string) => ["services", "availability", id, from, to] as const,
  mine: ["services", "mine"] as const,
};

export function useServiceCatalog(params: { category?: ServiceCategory | ""; region?: Region | ""; q?: string; date?: string }) {
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v));
  return useQuery({
    queryKey: keys.catalog(clean),
    queryFn: ({ signal }) => api.get<ServiceProvider[]>("/services/", clean, signal),
    placeholderData: keepPreviousData,
  });
}

export function useServiceDetail(id: string) {
  return useQuery({ queryKey: keys.detail(id), queryFn: () => api.get<ProviderDetail>(`/services/${id}/`), enabled: Boolean(id) });
}

export function useServiceAvailability(id: string, from: string, to: string) {
  return useQuery({
    queryKey: keys.availability(id, from, to),
    queryFn: ({ signal }) => api.get<ProviderAvailability>(`/services/${id}/availability/`, { from, to }, signal),
    enabled: Boolean(id),
    placeholderData: keepPreviousData,
  });
}

export function useServiceQuote(id: string, body: { package: string | null; cars: string[]; hours: number | null }) {
  const ready = Boolean(body.package) || body.cars.length > 0;
  return useQuery({
    queryKey: ["services", "quote", id, body],
    queryFn: () => api.post<Quote>(`/services/${id}/quote/`, body),
    enabled: Boolean(id) && ready,
    placeholderData: keepPreviousData,
  });
}

export function useMyServiceBookings() {
  return useQuery({ queryKey: keys.mine, queryFn: () => api.get<MyServiceBooking[]>("/me/service-bookings/") });
}

export interface ServiceBookingRequest {
  provider: string;
  date: string;
  package?: string | null;
  cars?: string[];
  start_time?: string | null;
  hours?: number | null;
  event_type: ServiceEventType;
  contact_phone?: string;
  address?: string;
  note?: string;
}

export function useRequestService() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ServiceBookingRequest) => api.post<MyServiceBooking>("/me/service-bookings/", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["services"] }),
  });
}

export function useCancelServiceBooking() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<MyServiceBooking>(`/me/service-bookings/${id}/cancel/`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["services"] }),
  });
}
