"use client";

import { createResource } from "../crud";

/** `/api/v1/admin/ceremonies/` — SUPER_ADMIN only, read-only monitoring (V4.1 Phase F). */
export type CeremonyStatus = "DRAFT" | "UPLOADING" | "PROCESSING" | "READY" | "ARCHIVED";

export interface AdminCeremony {
  id: string;
  title: string;
  event_type: string;
  event_date: string;
  status: CeremonyStatus;
  studio: { id: string; name: string };
  owners_count: number;
  pending_invitations: number;
  viewers_count: number;
  media_count: number;
  media_bytes: number;
  created_at: string;
  updated_at: string;
}

interface Person {
  id: string;
  full_name: string;
  phone_masked: string | null;
}

export interface AdminCeremonyDetail extends AdminCeremony {
  description: string;
  owners: { id: string; user: Person; owner_type: string; status: string; accepted_at: string | null; revoked_at: string | null }[];
  invitations: {
    id: string;
    identifier_type: "PHONE" | "PINFL";
    recipient_hint: string;
    requested_role: "OWNER" | "VIEWER";
    owner_type: string;
    inviter_kind: string;
    status: string;
    expires_at: string;
    send_count: number;
    created_at: string;
  }[];
  viewers: { id: string; user: Person; status: string; accepted_at: string; expires_at: string | null }[];
  media: { photos: number; videos: number; ready_bytes: number; uploading: number; failed: number; deleted: number };
  history: { id: string; action: string; actor_label: string; target_type: string; target_label: string; created_at: string }[];
}

export const ceremoniesResource = createResource<AdminCeremony>("admin/ceremonies");

export const CEREMONY_STATUS: Record<CeremonyStatus, string> = {
  DRAFT: "Qoralama",
  UPLOADING: "Yuklanmoqda",
  PROCESSING: "Ishlanmoqda",
  READY: "Tayyor",
  ARCHIVED: "Arxiv",
};

export const OWNER_TYPES: Record<string, string> = {
  BRIDE: "Kelin",
  GROOM: "Kuyov",
  FAMILY_OWNER: "Oila vakili",
  OTHER_OWNER: "Boshqa mas'ul shaxs",
};

export const STATUS_WORDS: Record<string, string> = {
  PENDING: "Kutilmoqda",
  ACCEPTED: "Qabul qilingan",
  DECLINED: "Rad etilgan",
  REJECTED: "Rad etilgan",
  REVOKED: "Bekor qilingan",
  EXPIRED: "Muddati o'tgan",
};

export function formatBytes(n: number) {
  if (!n) return "0 MB";
  const gb = n / 1024 ** 3;
  return gb >= 1 ? `${gb.toFixed(2)} GB` : `${(n / 1024 ** 2).toFixed(1)} MB`;
}
