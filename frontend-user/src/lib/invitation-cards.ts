"use client";

/** Digital invitation cards (backend apps.invitation_cards): /me/invitation-cards/ + the public page /t/<slug>/. */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "./api";

export type CardEventType = "WEDDING" | "ENGAGEMENT" | "SUNNAT" | "BESHIK" | "BIRTHDAY" | "ANNIVERSARY" | "OTHER";
export type Attendance = "YES" | "NO" | "MAYBE";

export const CARD_EVENT_TYPES: Record<CardEventType, string> = {
  WEDDING: "Nikoh to'yi",
  ENGAGEMENT: "Fotiha / unashtiruv",
  SUNNAT: "Sunnat to'yi",
  BESHIK: "Beshik to'yi",
  BIRTHDAY: "Tug'ilgan kun",
  ANNIVERSARY: "Yubiley",
  OTHER: "Boshqa marosim",
};
/** Events whose card names a couple (groom & bride); the rest name one celebrant. */
export const COUPLE_EVENTS = new Set<CardEventType>(["WEDDING", "ENGAGEMENT"]);

export const ATTENDANCE: Record<Attendance, { label: string; tone: "success" | "danger" | "warning" }> = {
  YES: { label: "Keladi", tone: "success" },
  NO: { label: "Kelmaydi", tone: "danger" },
  MAYBE: { label: "Aniq emas", tone: "warning" },
};

export interface CardDesign {
  code: string;
  name: string;
  description: string;
  colors: string[];
}

export interface RsvpSummary {
  yes: number;
  no: number;
  maybe: number;
  guests: number;
}

export interface InvitationCard {
  id: string;
  design: string;
  design_name: string;
  event_type: CardEventType;
  event_type_label: string;
  groom_name: string;
  bride_name: string;
  celebrant_name: string;
  display_names: string;
  event_date: string;
  event_time: string | null;
  venue_name: string;
  venue_address: string;
  map_url: string;
  message: string;
  hosts: string;
  cover_url: string | null;
  show_countdown: boolean;
  rsvp_enabled: boolean;
  status: "DRAFT" | "PUBLISHED";
  slug: string;
  public_url: string;
  preview_url: string;
  view_count: number;
  rsvp_summary: RsvpSummary;
  published_at: string | null;
  created_at: string;
}

export interface Rsvp {
  id: string;
  guest_name: string;
  phone_number: string;
  attendance: Attendance;
  attendance_label: string;
  guests_count: number;
  note: string;
  created_at: string;
}

/** Editable fields, as the form keeps them (strings; "" = empty). */
export interface CardForm {
  design: string;
  event_type: CardEventType;
  groom_name: string;
  bride_name: string;
  celebrant_name: string;
  event_date: string;
  event_time: string;
  venue_name: string;
  venue_address: string;
  map_url: string;
  message: string;
  hosts: string;
  show_countdown: boolean;
  rsvp_enabled: boolean;
}

export const EMPTY_FORM: CardForm = {
  design: "uzbek",
  event_type: "WEDDING",
  groom_name: "",
  bride_name: "",
  celebrant_name: "",
  event_date: "",
  event_time: "18:00",
  venue_name: "",
  venue_address: "",
  map_url: "",
  message: "",
  hosts: "",
  show_countdown: true,
  rsvp_enabled: true,
};

export function formFromCard(card: InvitationCard): CardForm {
  return {
    design: card.design,
    event_type: card.event_type,
    groom_name: card.groom_name,
    bride_name: card.bride_name,
    celebrant_name: card.celebrant_name,
    event_date: card.event_date,
    event_time: card.event_time ? card.event_time.slice(0, 5) : "",
    venue_name: card.venue_name,
    venue_address: card.venue_address,
    map_url: card.map_url,
    message: card.message,
    hosts: card.hosts,
    show_countdown: card.show_countdown,
    rsvp_enabled: card.rsvp_enabled,
  };
}

/**
 * Same-origin path of a URL the API built absolute (/t/..., /media/...): the panel and Django share
 * an origin in production, and the dev server proxies both, so the path is what the browser should load.
 */
export function sameOriginPath(url: string | null | undefined): string {
  if (!url) return "";
  try {
    const u = new URL(url);
    return u.pathname + u.search;
  } catch {
    return url;
  }
}

function toFormData(form: CardForm, cover: File | null, removeCover: boolean): FormData {
  const data = new FormData();
  // multipart: "" for a nullable field (event_time) is read as null by DRF, so it can be cleared too
  for (const [key, value] of Object.entries(form)) data.append(key, typeof value === "boolean" ? String(value) : value);
  if (cover) data.append("cover_image", cover, cover.name);
  if (removeCover) data.append("remove_cover", "true");
  return data;
}

const BASE = "/me/invitation-cards/";
const keys = {
  list: ["invitation-cards"] as const,
  designs: ["invitation-cards", "designs"] as const,
  rsvps: (id: string) => ["invitation-cards", id, "rsvps"] as const,
};

export function useCards() {
  return useQuery({ queryKey: keys.list, queryFn: () => api.get<InvitationCard[]>(BASE) });
}

export function useDesigns() {
  return useQuery({
    queryKey: keys.designs,
    queryFn: () => api.get<CardDesign[]>(`${BASE}designs/`),
    staleTime: Infinity,
  });
}

export function useRsvps(id: string | null) {
  return useQuery({
    queryKey: keys.rsvps(id ?? ""),
    queryFn: () => api.get<Rsvp[]>(`${BASE}${id}/rsvps/`),
    enabled: Boolean(id),
    refetchInterval: 30_000,
  });
}

function useStore() {
  const qc = useQueryClient();
  return (card: InvitationCard) => {
    qc.setQueryData<InvitationCard[]>(keys.list, (old) =>
      old ? (old.some((c) => c.id === card.id) ? old.map((c) => (c.id === card.id ? card : c)) : [card, ...old]) : [card],
    );
  };
}

export function useSaveCard() {
  const store = useStore();
  return useMutation({
    mutationFn: ({ id, form, cover, removeCover }: { id?: string; form: CardForm; cover: File | null; removeCover: boolean }) => {
      const body = toFormData(form, cover, removeCover);
      return id ? api.patch<InvitationCard>(`${BASE}${id}/`, body) : api.post<InvitationCard>(BASE, body);
    },
    onSuccess: store,
  });
}

export function usePublishCard() {
  const store = useStore();
  return useMutation({
    mutationFn: ({ id, publish }: { id: string; publish: boolean }) =>
      api.post<InvitationCard>(`${BASE}${id}/${publish ? "publish" : "unpublish"}/`),
    onSuccess: store,
  });
}

export function useDeleteCard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`${BASE}${id}/`),
    onSuccess: (_, id) => qc.setQueryData<InvitationCard[]>(keys.list, (old) => old?.filter((c) => c.id !== id)),
  });
}
