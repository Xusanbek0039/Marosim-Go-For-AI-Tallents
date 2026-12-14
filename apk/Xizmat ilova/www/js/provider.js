/**
 * Tanlangan xizmat (biznes / kortej guruhi) holati va umumiy yorliqlar.
 * Bir hisob bir nechta xizmatga a'zo bo'lishi mumkin: tanlov localStorage'da (mg_provider) saqlanadi.
 */
import { provider as api, selectedProviderId, store } from "./api.js";
import { addDaysIso, todayIso } from "./ui.js";

let cache = null; // { list, at }

export async function loadProviders(force = false) {
  if (!force && cache && Date.now() - cache.at < 60_000) return cache.list;
  cache = { list: await api.mine(), at: Date.now() };
  return cache.list;
}
export const invalidateProviders = () => { cache = null; };

/** Tanlangan xizmat (yoki birinchisi). A'zolik yo'q bo'lsa null. */
export async function currentProvider(force = false) {
  const list = await loadProviders(force);
  if (!list.length) return null;
  const id = selectedProviderId.get();
  const p = list.find((x) => x.id === id) || list[0];
  if (p.id !== id) selectedProviderId.set(p.id);
  return p;
}
export function selectProvider(id) { selectedProviderId.set(id); }

/** Xizmat ma'lumotini ro'yxatdagi nusxada ham yangilaydi. */
export function rememberProvider(p) {
  if (!cache) return;
  cache.list = cache.list.map((x) => (x.id === p.id ? { ...x, ...p } : x));
}

export const can = (p, cap) => Boolean(p?.membership_capabilities?.includes(cap));
export const isOwner = (p) => p?.membership_role === "OWNER";
export const isKortej = (p) => (p?.categories || [p?.category]).includes("KORTEJ");

/** Ro'yxatdan o'tishda tanlangan yo'nalish (biznes ochilmagan bo'lsa ham eslab qolinadi). */
export const direction = {
  get: () => store.get("mg_direction") || "",
  set: (v) => store.set("mg_direction", v || null),
};

// ------------------------------------------------------------------ labels
export const CATEGORIES = {
  KORTEJ: { label: "Kortej", long: "To'y korteji", icon: "directions_car", hint: "Mashinalar guruhi: boshliq buyurtmalarni boshqaradi, a'zolar xabar oladi" },
  HOME_DECOR: { label: "Uy dekoratsiyasi", long: "Kelin-kuyov uyi dekoratsiyasi", icon: "home", hint: "Kelin salom, nikoh to'yi uchun uy bezagi" },
  BIRTHDAY_DECOR: { label: "Tug'ilgan kun", long: "Tug'ilgan kun dekoratsiyasi", icon: "celebration", hint: "Sharlar, ism yozuvlari («Jannatim onam»), stol bezagi" },
};
export const DECOR = ["HOME_DECOR", "BIRTHDAY_DECOR"];
export const categoryLabel = (p) => (p?.categories || [p?.category]).filter(Boolean).map((c) => CATEGORIES[c]?.label || c).join(" + ");

export const FEATURES = {
  SIREN: ["Sirena", "campaign"],
  BEACON: ["Migalka", "emergency"],
  LOUDSPEAKER: ["Karnay", "volume_up"],
  SUNROOF: ["Lyuk", "wb_sunny"],
  CONVERTIBLE: ["Ochiq tom", "directions_car"],
  LED_LIGHTS: ["LED chiroqlar", "lightbulb"],
  FLAGS: ["Bayroqchalar", "flag"],
  CAMERA: ["Videoga olish", "videocam"],
};

export const EVENT_TYPES = {
  WEDDING: "Nikoh to'yi",
  ENGAGEMENT: "Fotiha / unashtiruv",
  KELIN_SALOM: "Kelin salom",
  BIRTHDAY: "Tug'ilgan kun",
  ANNIVERSARY: "Yubiley",
  OTHER: "Boshqa",
};

export const STATUS = {
  REQUESTED: ["Yangi so'rov", "warning"],
  CONFIRMED: ["Tasdiqlangan", "success"],
  BLOCKED: ["Yopiq kun", "neutral"],
  REJECTED: ["Rad etilgan", "danger"],
  CANCELLED: ["Bekor qilingan", "neutral"],
};

export const REGIONS = {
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

export const PUBLICATION = {
  PRIVATE: ["Yopiq", "neutral", "Hozircha faqat jamoangizga ko'rinadi. Administrator tasdiqlagach katalogga chiqadi."],
  PENDING_APPROVAL: ["Tasdiq kutilmoqda", "warning", "Administrator ko'rib chiqmoqda."],
  APPROVED: ["Katalogda", "success", "Mijozlar MarosimGo ilovasida ko'radi va buyurtma beradi."],
  REJECTED: ["Rad etilgan", "danger", "Ma'lumotlarni tuzatib, administratorga murojaat qiling."],
  SUSPENDED: ["To'xtatilgan", "danger", "Administrator vaqtincha yopgan."],
};

export const ROLES = {
  OWNER: ["Boshliq", "Hamma narsa: buyurtmalar, jamoa, boshqaruvni o'tkazish"],
  MANAGER: ["Menejer", "Buyurtmalar, kalendar, mashina/paketlar"],
  VIEWER: ["A'zo", "Buyurtmalarni ko'radi va xabar oladi"],
};

export const WEEKDAYS = ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"];
export const WEEKDAYS_LONG = ["Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba", "Yakshanba"];
export const MONTHS = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];

/** "2026-12-05" -> "Shanba, 5-dekabr" */
export function dayLabel(iso) {
  const d = new Date(`${iso}T00:00:00`);
  return `${WEEKDAYS_LONG[(d.getDay() + 6) % 7]}, ${d.getDate()}-${MONTHS[d.getMonth()].toLowerCase()}`;
}
/** "2026-12-05" -> "Sh, 5-dek" */
export function shortDay(iso) {
  const d = new Date(`${iso}T00:00:00`);
  return `${WEEKDAYS[(d.getDay() + 6) % 7]}, ${d.getDate()}-${MONTHS[d.getMonth()].slice(0, 3).toLowerCase()}`;
}
/** Oyning birinchi va oxirgi kuni (ISO). month: 0-11. */
export function monthRange(year, month) {
  const pad = (n) => String(n).padStart(2, "0");
  const last = new Date(year, month + 1, 0).getDate();
  return [`${year}-${pad(month + 1)}-01`, `${year}-${pad(month + 1)}-${pad(last)}`];
}
export const upcoming = (days = 60) => [todayIso(), addDaysIso(todayIso(), days)];

export const hhmm = (t) => (t ? String(t).slice(0, 5) : "");

export function bookingName(b) {
  if (b.status === "BLOCKED") return b.provider_note || "Kun yopiq";
  return b.contact_name || b.requester?.full_name || "Mijoz";
}
export const bookingPhone = (b) => b.contact_phone || b.requester?.phone_number || "";

/** Buyurtmada nima so'ralgan: paket yoki mashinalar. */
export function bookingWhat(b) {
  const parts = [];
  if (b.package) parts.push(b.package.name);
  if (b.cars_needed) parts.push(`${b.cars_needed} ta mashina`);
  if (b.required_features?.length) parts.push(b.required_features.map((f) => FEATURES[f]?.[0] || f).join(", "));
  if (b.cars?.length) parts.push(b.cars.map((c) => `${c.brand} ${c.model}`).join(", "));
  return parts.join(" · ") || "Xizmat";
}
export const bookingWhen = (b) => [b.start_time ? hhmm(b.start_time) : "", b.hours ? `${b.hours} soat` : ""].filter(Boolean).join(" · ");
