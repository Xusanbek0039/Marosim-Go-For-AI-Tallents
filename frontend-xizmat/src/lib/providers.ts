"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "./api";
import type {
  Capability,
  KortejCar,
  MembershipRole,
  Paginated,
  Provider,
  ProviderImage,
  ProviderMember,
  PublicationStatus,
  Region,
  ServiceCategory,
  ServicePackage,
} from "./types";

// ------------------------------------------------------------------ labels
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

export const CATEGORY: Record<ServiceCategory, { label: string; short: string; hint: string; gradient: string }> = {
  KORTEJ: {
    label: "Kortej",
    short: "Kortej",
    hint: "To'y korteji: mashinalar soatbay, haydovchi va bezak bilan",
    gradient: "from-slate-800 to-blue-600",
  },
  HOME_DECOR: {
    label: "Kelin-kuyov uyi dekoratsiyasi",
    short: "Uy dekoratsiyasi",
    hint: "Kelin-kuyov xonasi va uyini bezash paketlari",
    gradient: "from-rose-500 to-amber-400",
  },
  BIRTHDAY_DECOR: {
    label: "Tug'ilgan kun dekoratsiyasi",
    short: "Tug'ilgan kun",
    hint: "Sharlar, fotozona, stol bezagi va tabrik dekoratsiyalari",
    gradient: "from-fuchsia-500 to-cyan-400",
  },
};

type Tone = "neutral" | "brand" | "success" | "warning" | "danger";
export const PUBLICATION: Record<PublicationStatus, { label: string; tone: Tone; hint: string }> = {
  PRIVATE: { label: "Yopiq", tone: "neutral", hint: "Faqat jamoangizga ko'rinadi. Administrator tasdiqlagach mijozlar katalogda ko'radi." },
  PENDING_APPROVAL: { label: "Tasdiq kutilmoqda", tone: "warning", hint: "Administrator ko'rib chiqmoqda." },
  APPROVED: { label: "Ommaga ochiq", tone: "success", hint: "Mijozlar katalogda ko'radi va buyurtma beradi." },
  REJECTED: { label: "Rad etilgan", tone: "danger", hint: "Ma'lumotlarni tuzatib, administratorga murojaat qiling." },
  SUSPENDED: { label: "To'xtatilgan", tone: "danger", hint: "Administrator vaqtincha yopgan." },
};

export const MEMBER_ROLES: Record<MembershipRole, { label: string; hint: string }> = {
  OWNER: { label: "Egasi", hint: "Hamma narsa, jamoa va to'lovlar" },
  MANAGER: { label: "Menejer", hint: "Profil, paketlar, mashinalar, buyurtmalar va kalendar" },
  VIEWER: { label: "Kuzatuvchi", hint: "Faqat ko'rish" },
};

export const can = (provider: Pick<Provider, "membership_capabilities"> | undefined, cap: Capability) =>
  Boolean(provider?.membership_capabilities.includes(cap));

// ------------------------------------------------------------------ queries
export const keys = {
  providers: ["providers"] as const,
  provider: (id: string) => ["providers", id] as const,
  members: (id: string) => ["providers", id, "members"] as const,
  packages: (id: string) => ["providers", id, "packages"] as const,
  cars: (id: string) => ["providers", id, "cars"] as const,
};

const base = (id: string) => `/service-provider/providers/${id}`;

export type ProviderWrite = Partial<
  Pick<
    Provider,
    "name" | "category" | "description" | "address" | "region" | "district" | "phone_number" | "base_price" | "daily_capacity"
  >
>;

export function useMyProviders(search?: string) {
  return useQuery({
    queryKey: [...keys.providers, { search }],
    queryFn: ({ signal }) => api.get<Paginated<Provider>>("/service-provider/providers/", { search, page_size: 50 }, signal),
    placeholderData: keepPreviousData,
  });
}

export function useProvider(id: string) {
  return useQuery({ queryKey: keys.provider(id), queryFn: () => api.get<Provider>(`${base(id)}/`), enabled: Boolean(id) });
}

export function useCreateProvider() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ProviderWrite) => api.post<Provider>("/service-provider/providers/", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.providers }),
  });
}

export function useUpdateProvider(id: string) {
  const qc = useQueryClient();
  return useMutation({
    /** JSON for fields; FormData when a cover image is uploaded. */
    mutationFn: (body: ProviderWrite | FormData) => api.patch<Provider>(`${base(id)}/`, body),
    onSuccess: (provider) => {
      qc.setQueryData(keys.provider(id), provider);
      qc.invalidateQueries({ queryKey: keys.providers, exact: false });
    },
  });
}

// ------------------------------------------------------------------ members
export function useMembers(providerId: string, enabled: boolean) {
  return useQuery({
    queryKey: keys.members(providerId),
    queryFn: () => api.get<ProviderMember[]>(`${base(providerId)}/members/`),
    enabled: Boolean(providerId) && enabled,
  });
}

export function useAddMember(providerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { phone_number: string; role: MembershipRole }) =>
      api.post<ProviderMember>(`${base(providerId)}/members/`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.members(providerId) }),
  });
}

export function useUpdateMember(providerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; role?: MembershipRole; is_active?: boolean }) =>
      api.patch<ProviderMember>(`${base(providerId)}/members/${id}/`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.members(providerId) }),
  });
}

// ------------------------------------------------------- packages and cars
/** A package / car write: JSON, or FormData when an image is attached. */
type Write<T> = Partial<T> | FormData;

function useRows<T>(key: readonly unknown[], path: string, enabled = true) {
  return useQuery({ queryKey: key, queryFn: () => api.get<T[]>(path), enabled });
}

function useSave<T>(key: readonly unknown[], providerId: string, path: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: Write<T> }) =>
      id ? api.patch<T>(`${base(providerId)}/${path}/${id}/`, body) : api.post<T>(`${base(providerId)}/${path}/`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: keys.provider(providerId) });
    },
  });
}

function useRemove(key: readonly unknown[], providerId: string, path: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`${base(providerId)}/${path}/${id}/`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: keys.provider(providerId) });
    },
  });
}

export const usePackages = (providerId: string) => useRows<ServicePackage>(keys.packages(providerId), `${base(providerId)}/packages/`);
export const useSavePackage = (providerId: string) => useSave<ServicePackage>(keys.packages(providerId), providerId, "packages");
export const useDeletePackage = (providerId: string) => useRemove(keys.packages(providerId), providerId, "packages");

export const useCars = (providerId: string, enabled = true) => useRows<KortejCar>(keys.cars(providerId), `${base(providerId)}/cars/`, enabled);
export const useSaveCar = (providerId: string) => useSave<KortejCar>(keys.cars(providerId), providerId, "cars");
export const useDeleteCar = (providerId: string) => useRemove(keys.cars(providerId), providerId, "cars");

// ------------------------------------------------------------------ gallery
export const MAX_GALLERY_IMAGES = 20;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export function useUploadImage(providerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("image", file);
      return api.post<ProviderImage>(`${base(providerId)}/images/`, form);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.provider(providerId) }),
  });
}

export function useDeleteImage(providerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (imageId: string) => api.delete(`${base(providerId)}/images/${imageId}/`),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.provider(providerId) }),
  });
}
