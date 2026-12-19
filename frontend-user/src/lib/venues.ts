"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "./api";
import { formatMoney } from "./format";
import type { Stats } from "./reviews";

// -------------------------------------------------------------------- types
export type Region =
  | "TASHKENT_CITY"
  | "TASHKENT"
  | "ANDIJAN"
  | "BUKHARA"
  | "FERGANA"
  | "JIZZAKH"
  | "KHOREZM"
  | "NAMANGAN"
  | "NAVOI"
  | "KASHKADARYA"
  | "KARAKALPAKSTAN"
  | "SAMARKAND"
  | "SIRDARYO"
  | "SURKHANDARYA";

export type BookingEventType =
  | "WEDDING"
  | "NAHOR"
  | "ENGAGEMENT"
  | "SUNNAT"
  | "BESHIK"
  | "BIRTHDAY"
  | "ANNIVERSARY"
  | "CORPORATE"
  | "OTHER";

export type BookingStatus = "REQUESTED" | "CONFIRMED" | "BLOCKED" | "REJECTED" | "CANCELLED";

export interface PublicVenue {
  is_verified: boolean;
  id: string;
  name: string;
  description: string;
  venue_type: string;
  address: string;
  region: Region;
  district: string;
  latitude: string | null;
  longitude: string | null;
  phone_number: string;
  cover_image: string | null;
  capacity_min: number;
  capacity_max: number;
  base_price: string;
  /** Cheapest per-guest price among the venue's per-guest halls; null = all halls have one fixed price. */
  price_per_guest_from: string | null;
  currency: "UZS";
  images: { id: string; image: string; position: number }[];
  stats: Stats;
}

export interface SessionBrief {
  id: string;
  name: string;
  starts_at: string; // "18:00:00"
  ends_at: string;
}

export interface SearchSlot extends SessionBrief {
  is_free: boolean;
  /** Price of this session on the searched date (the venue's price rules applied). */
  price: string;
}

/** FIXED = a package price for price_guests people, pro rata to the guest count; PER_GUEST = rental_fee + price_per_guest × max(guests, min_guests). */
export type HallPricingMode = "FIXED" | "PER_GUEST";

export interface HallPricing {
  id: string;
  name: string;
  capacity: number;
  /** Smallest party the hall can be booked for; 0 = no minimum. */
  min_guests: number;
  pricing_mode: HallPricingMode;
  /** Per-guest price; FIXED: package price ÷ price_guests. */
  price_per_guest: string | null;
  /** FIXED: how many guests the package price is for (the hall's capacity if the venue gave none). */
  price_guests: number;
  rental_fee: string;
  /** FIXED: the hall's price; PER_GUEST: the total for the searched (or minimum) guest count. */
  price: string;
}

export interface SearchHall extends HallPricing {
  slots: SearchSlot[];
}

export interface SearchResult {
  venue: PublicVenue;
  halls: SearchHall[];
  free_slots: number;
}

export interface PublicVenueDetail {
  venue: PublicVenue;
  halls: (HallPricing & { sessions: SessionBrief[] })[];
}

export interface Availability {
  date_from: string;
  date_to: string;
  /** hall_id -> date -> free session ids */
  free: Record<string, Record<string, string[]>>;
}

export interface MyBooking {
  id: string;
  venue: { id: string; name: string; address: string; phone_number: string };
  hall: { id: string; name: string };
  session: SessionBrief;
  date: string;
  status: BookingStatus;
  event_type: BookingEventType;
  guest_count: number | null;
  contact_phone: string;
  note: string;
  quoted_price: string | null;
  currency: "UZS";
  decided_at: string | null;
  created_at: string;
}

// ------------------------------------------------------------------- labels
export const REGION_LABELS: Record<Region, string> = {
  TASHKENT_CITY: "Toshkent shahri",
  TASHKENT: "Toshkent viloyati",
  ANDIJAN: "Andijon viloyati",
  BUKHARA: "Buxoro viloyati",
  FERGANA: "Farg'ona viloyati",
  JIZZAKH: "Jizzax viloyati",
  KHOREZM: "Xorazm viloyati",
  NAMANGAN: "Namangan viloyati",
  NAVOI: "Navoiy viloyati",
  KASHKADARYA: "Qashqadaryo viloyati",
  KARAKALPAKSTAN: "Qoraqalpog'iston Respublikasi",
  SAMARKAND: "Samarqand viloyati",
  SIRDARYO: "Sirdaryo viloyati",
  SURKHANDARYA: "Surxondaryo viloyati",
};

export const EVENT_TYPE_LABELS: Record<BookingEventType, string> = {
  WEDDING: "Nikoh to'yi",
  NAHOR: "Nahorgi osh",
  ENGAGEMENT: "Fotiha / unashtiruv",
  SUNNAT: "Sunnat to'yi",
  BESHIK: "Beshik to'yi",
  BIRTHDAY: "Tug'ilgan kun",
  ANNIVERSARY: "Yubiley",
  CORPORATE: "Korporativ",
  OTHER: "Boshqa",
};

type Tone = "neutral" | "brand" | "success" | "warning" | "danger";
export const BOOKING_STATUS: Record<BookingStatus, { label: string; tone: Tone; hint: string }> = {
  REQUESTED: { label: "Kutilmoqda", tone: "warning", hint: "To'yxona so'rovingizni ko'rib chiqmoqda." },
  CONFIRMED: { label: "Tasdiqlandi", tone: "success", hint: "Smena siz uchun band qilindi." },
  BLOCKED: { label: "Yopiq", tone: "neutral", hint: "" },
  REJECTED: { label: "Rad etildi", tone: "danger", hint: "Boshqa smena yoki to'yxona tanlang." },
  CANCELLED: { label: "Bekor qilindi", tone: "neutral", hint: "" },
};

/** "18:00:00" -> "18:00". */
export const hhmm = (t: string) => t.slice(0, 5);

const pad = (n: number) => String(n).padStart(2, "0");
/** Local calendar date as YYYY-MM-DD (the venue's calendar is Asia/Tashkent; so is the audience). */
export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayIso = () => isoDate(new Date());

// ------------------------------------------------------------------ queries
const keys = {
  search: (p: object) => ["venues", "search", p] as const,
  venue: (id: string) => ["venues", id] as const,
  availability: (id: string, from: string, to: string) => ["venues", id, "availability", from, to] as const,
  mine: ["me", "venue-bookings"] as const,
};

export interface SearchParams {
  date: string;
  region?: Region | "";
  guests?: number | "";
  q?: string;
}

export function useVenueSearch(params: SearchParams) {
  return useQuery({
    queryKey: keys.search(params),
    queryFn: ({ signal }) =>
      api.get<SearchResult[]>(
        "/venues/search/",
        { date: params.date, region: params.region, guests: params.guests, q: params.q },
        signal,
      ),
    enabled: Boolean(params.date),
    placeholderData: keepPreviousData,
  });
}

/** Public catalog of approved venues, best rated first (the "ad" strip). */
export function useVenueCatalog(params: { region?: Region | ""; q?: string } = {}) {
  return useQuery({
    queryKey: ["venues", "catalog", params] as const,
    queryFn: ({ signal }) => api.get<PublicVenue[]>("/venues/", { region: params.region, q: params.q }, signal),
    placeholderData: keepPreviousData,
  });
}

export function usePublicVenue(id: string) {
  return useQuery({ queryKey: keys.venue(id), queryFn: () => api.get<PublicVenueDetail>(`/venues/${id}/`), enabled: Boolean(id) });
}

export function useAvailability(id: string, from: string, to: string) {
  return useQuery({
    queryKey: keys.availability(id, from, to),
    queryFn: ({ signal }) => api.get<Availability>(`/venues/${id}/availability/`, { from, to }, signal),
    enabled: Boolean(id),
    placeholderData: keepPreviousData,
  });
}

export interface VenueQuote {
  date: string;
  hall: string;
  session: string | null;
  pricing_mode: HallPricingMode;
  base_price: string;
  price: string;
  /** Per-guest price on that date; FIXED: package price ÷ price_guests. */
  price_per_guest: string | null;
  /** Guests charged for = max(guests, min_guests); FIXED without guests: price_guests. */
  billable_guests: number | null;
  currency: "UZS";
  rules: { id: string; name: string; type: string; amount: string; discount_kind?: "PERCENT" | "AMOUNT" }[];
}

/** Server-computed price of one session on one date (`/venues/{id}/quote/`), for `guests` in a per-guest hall. */
export function useVenueQuote(params: { venueId?: string; hallId?: string; sessionId: string; date: string; guests?: number | null }) {
  const { venueId, hallId, sessionId, date, guests } = params;
  return useQuery({
    queryKey: ["venues", venueId, "quote", hallId, sessionId, date, guests ?? null] as const,
    queryFn: ({ signal }) =>
      api.get<VenueQuote>(`/venues/${venueId}/quote/`, { hall: hallId, session: sessionId, date, guests: guests || undefined }, signal),
    placeholderData: keepPreviousData,
    enabled: Boolean(venueId && hallId && sessionId && date),
    staleTime: 60_000,
  });
}

export function useMyBookings() {
  return useQuery({ queryKey: keys.mine, queryFn: () => api.get<MyBooking[]>("/me/venue-bookings/") });
}

export interface BookingRequest {
  session: string;
  date: string;
  event_type: BookingEventType;
  guest_count?: number | null;
  contact_phone?: string;
  note?: string;
}

export function useRequestBooking() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: BookingRequest) => api.post<MyBooking>("/me/venue-bookings/", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.mine }),
  });
}

export function useCancelBooking() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<MyBooking>(`/me/venue-bookings/${id}/cancel/`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.mine });
      qc.invalidateQueries({ queryKey: ["venues"] });
    },
  });
}

/** "200 000 so'm / kishi dan" for venues with per-guest halls, else "45 000 000 so'm dan". */
export function venueFromPrice(venue: Pick<PublicVenue, "base_price" | "price_per_guest_from">): string {
  return venue.price_per_guest_from ? `${formatMoney(venue.price_per_guest_from)} / kishi dan` : `${formatMoney(venue.base_price)} dan`;
}

/** One-line price of a hall: "32 500 so'm / kishi" (+ rental for PER_GUEST); every hall is priced per guest. */
export function hallPriceLabel(
  hall: Pick<HallPricing, "pricing_mode" | "price_per_guest" | "price_guests" | "rental_fee" | "price">,
): string {
  if (!hall.price_per_guest) return formatMoney(hall.price);
  const rental = hall.pricing_mode === "PER_GUEST" && Number(hall.rental_fee) > 0 ? ` + ${formatMoney(hall.rental_fee)} ijara` : "";
  return `${formatMoney(hall.price_per_guest)} / kishi${rental}`;
}

/** "150–600 kishi" or "600 kishi". */
export function hallGuestsLabel(hall: Pick<HallPricing, "min_guests" | "capacity">): string {
  return hall.min_guests > 0 ? `${hall.min_guests}–${hall.capacity} kishi` : `${hall.capacity} kishi`;
}
