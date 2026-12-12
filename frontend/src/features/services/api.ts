"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api/client";
import type {
  AdminServiceProvider,
  KortejCar,
  ServiceBooking,
  ServiceCalendar,
  ServiceCategory,
  ServiceMemberRole,
  ServicePackage,
  VenueImage,
} from "@/lib/api/types";

import { createResource } from "../crud";

/** Panel API: `/api/v1/admin/services/` (rights: `services.*`, granted by the Super Admin). */
export const servicesResource = createResource<AdminServiceProvider>("admin/services");

export const CATEGORY_LABELS: Record<ServiceCategory, string> = {
  KORTEJ: "Kortej",
  HOME_DECOR: "Kelin-kuyov uyi dekoratsiyasi",
  BIRTHDAY_DECOR: "Tug'ilgan kun dekoratsiyasi",
};

export const MEMBER_ROLE_LABELS: Record<ServiceMemberRole, string> = {
  OWNER: "Egasi",
  MANAGER: "Menejer",
  VIEWER: "Kuzatuvchi",
};

export const EVENT_TYPE_LABELS: Record<string, string> = {
  WEDDING: "Nikoh to'yi",
  ENGAGEMENT: "Fotiha / unashtiruv",
  KELIN_SALOM: "Kelin salom",
  BIRTHDAY: "Tug'ilgan kun",
  ANNIVERSARY: "Yubiley",
  OTHER: "Boshqa",
};

const base = (id: string) => `/admin/services/${id}`;

function useRefresh(providerId: string) {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: servicesResource.keys.all });
    qc.invalidateQueries({ queryKey: ["admin/services", "items", providerId] });
  };
}

// ------------------------------------------------------- packages and cars
export function usePackages(providerId: string) {
  return useQuery({
    queryKey: ["admin/services", "items", providerId, "packages"],
    queryFn: () => api.get<ServicePackage[]>(`${base(providerId)}/packages/`),
  });
}

export function useCars(providerId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["admin/services", "items", providerId, "cars"],
    queryFn: () => api.get<KortejCar[]>(`${base(providerId)}/cars/`),
    enabled,
  });
}

/** Add (no id), change (id + body) or soft-delete (id + remove) a package / car. */
export function useItemWrite(providerId: string, kind: "packages" | "cars") {
  const refresh = useRefresh(providerId);
  return useMutation({
    mutationFn: ({ id, body, remove }: { id?: string; body?: Record<string, unknown>; remove?: boolean }) =>
      remove ? api.delete(`${base(providerId)}/${kind}/${id}/`) : id ? api.patch(`${base(providerId)}/${kind}/${id}/`, body) : api.post(`${base(providerId)}/${kind}/`, body),
    onSuccess: refresh,
  });
}

// ------------------------------------------------------------------ gallery
export function useUploadImage(providerId: string) {
  const refresh = useRefresh(providerId);
  return useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("image", file);
      return api.post<VenueImage>(`${base(providerId)}/images/`, form);
    },
    onSuccess: refresh,
  });
}

export function useDeleteImage(providerId: string) {
  const refresh = useRefresh(providerId);
  return useMutation({
    mutationFn: (imageId: string) => api.delete(`${base(providerId)}/images/${imageId}/`),
    onSuccess: refresh,
  });
}

// ----------------------------------------------------------------- schedule
const scheduleKey = (id: string) => ["admin/services", "schedule", id] as const;

export function useServiceCalendar(id: string, from: string, to: string) {
  return useQuery({
    queryKey: [...scheduleKey(id), "calendar", from, to],
    queryFn: ({ signal }) => api.get<ServiceCalendar>(`${base(id)}/calendar/`, { from, to }, signal),
    placeholderData: keepPreviousData,
  });
}

export function useServiceRequests(id: string) {
  return useQuery({
    queryKey: [...scheduleKey(id), "requests"],
    queryFn: () => api.get<ServiceBooking[]>(`${base(id)}/bookings/`, { status: "REQUESTED" }),
  });
}

export function useServiceBookingAction(providerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: "confirm" | "reject" | "cancel" }) =>
      api.post<ServiceBooking>(`${base(providerId)}/bookings/${id}/${action}/`, {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: scheduleKey(providerId) }),
  });
}

export function useServiceBlockDay(providerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (date: string) =>
      api.post<ServiceBooking>(`${base(providerId)}/bookings/`, { date, status: "BLOCKED", provider_note: "Admin panel orqali yopildi" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: scheduleKey(providerId) }),
  });
}
