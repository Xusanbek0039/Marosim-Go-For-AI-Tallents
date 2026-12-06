/**
 * Tanlangan to'yxona holati va umumiy yorliqlar.
 * Bir hisob bir nechta to'yxonaga a'zo bo'lishi mumkin: tanlov localStorage'da (mg_venue) saqlanadi.
 */
import { owner, selectedVenueId } from "./api.js";
import { addDaysIso, todayIso } from "./ui.js";

let cache = null; // { list, at }

export async function loadVenues(force = false) {
  if (!force && cache && Date.now() - cache.at < 60_000) return cache.list;
  const data = await owner.venues();
  cache = { list: data.results || data || [], at: Date.now() };
  return cache.list;
}
export const invalidateVenues = () => { cache = null; };

/** Tanlangan to'yxona (yoki birinchisi). To'yxona yo'q bo'lsa null. */
export async function currentVenue(force = false) {
  const list = await loadVenues(force);
  if (!list.length) return null;
  const id = selectedVenueId.get();
  const v = list.find((x) => x.id === id) || list[0];
  if (v.id !== id) selectedVenueId.set(v.id);
  return v;
}
export function selectVenue(id) { selectedVenueId.set(id); }

/** To'yxona ma'lumotini ro'yxatdagi nusxada ham yangilaydi. */
export function rememberVenue(venue) {
  if (!cache) return;
  cache.list = cache.list.map((v) => (v.id === venue.id ? venue : v));
}

export const can = (venue, cap) => Boolean(venue?.membership_capabilities?.includes(cap));

// ------------------------------------------------------------------ labels
export const EVENT_TYPES = {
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

export const STATUS = {
  REQUESTED: ["So'rov", "warning"],
  CONFIRMED: ["Band", "success"],
  BLOCKED: ["Yopiq", "neutral"],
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

export const VENUE_TYPES = {
  BANQUET_HALL: "To'yxona",
  RESTAURANT: "Restoran",
  CAFE: "Kafe",
  OUTDOOR: "Ochiq maydon",
  OTHER: "Boshqa",
};

export const PUBLICATION = {
  PRIVATE: ["Yopiq", "neutral", "Faqat jamoangizga ko'rinadi."],
  PENDING_APPROVAL: ["Tasdiq kutilmoqda", "warning", "Administrator ko'rib chiqmoqda."],
  APPROVED: ["Katalogda", "success", "Mijozlar qidiruvda ko'radi."],
  REJECTED: ["Rad etilgan", "danger", "Tuzatib, administratorga murojaat qiling."],
  SUSPENDED: ["To'xtatilgan", "danger", "Administrator vaqtincha yopgan."],
};

export const ROLES = {
  OWNER: ["Egasi", "Hamma narsa, jamoa va ommaga chiqarish"],
  MANAGER: ["Menejer", "Profil, zallar, jadval, narx va bronlar"],
  SCHEDULER: ["Jadval yurituvchi", "Faqat bandlik jadvali"],
  VIEWER: ["Kuzatuvchi", "Faqat ko'rish"],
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

/** Haftaning dushanbasi va yakshanbasi (bugungi hafta). */
export function weekRange() {
  const t = todayIso();
  const wd = (new Date(`${t}T00:00:00`).getDay() + 6) % 7;
  const from = addDaysIso(t, -wd);
  return [from, addDaysIso(from, 6)];
}

export const hhmm = (t) => (t ? String(t).slice(0, 5) : "");
export const hourRange = (s) => `${hhmm(s.starts_at).replace(/:00$/, "")}–${hhmm(s.ends_at).replace(/:00$/, "")}`;

export function bookingName(b) {
  if (b.status === "BLOCKED") return b.venue_note || "Smena yopiq";
  return b.contact_name || b.requester?.full_name || "Mijoz";
}
export const bookingPhone = (b) => b.contact_phone || b.requester?.phone_number || "";
