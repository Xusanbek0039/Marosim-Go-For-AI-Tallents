/**
 * MarosimGo backend user API klienti (mobil rejim).
 *
 * - `X-Client: mobile` — login/register/refresh tokenlarni javob tanasida qaytaradi.
 * - Har so'rov `Authorization: Bearer <access>` bilan ketadi (cookie va CSRF kerak emas).
 * - 401 bo'lsa bitta refresh (parallel so'rovlar uchun umumiy), keyin bitta qayta urinish.
 * - Refresh token bir martalik: har refreshda yangi juftlik saqlanadi.
 * - Tarmoq so'rovlari Capacitor native HTTP orqali ketadi, shuning uchun CORS muammo emas.
 */

// Production server (ITC-HOST). Kompyuterdagi serverga USB orqali ulanish uchun kirish ekranidagi
// "Server" tugmasidan http://127.0.0.1:3002 (mijoz) / :3003 (to'yxona) kiriting va `adb reverse` qiling.
import { BUILD_SERVER } from "./config.js";

// Sinov yig'ishida MG_SERVER=... bilan boshqa manzil beriladi (scripts/copy-assets.mjs), aks holda production.
export const PROD_SERVER = "https://marosim-go-for-ai-tallents.itc-host.uz";
export const DEFAULT_SERVER = BUILD_SERVER || PROD_SERVER;

const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { value == null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch { /* */ } },
};

// Eski versiyalarning standart serveri kompyuter edi (127.0.0.1:3002/3003): server tanlanmagan yoki o'sha
// bo'lsa, bir marta tozalaymiz — yangilangan ilova production serverga ulanadi, eski tokenlar u yerda yaroqsiz.
if (!store.get("mg_server_v2")) {
  if (/^(http:\/\/127\.0\.0\.1:300[23])?$/.test(store.get("mg_server") || "")) {
    ["mg_server", "mg_access", "mg_refresh", "mg_me"].forEach((k) => store.set(k, null));
  }
  store.set("mg_server_v2", "1");
}

export function getServer() {
  return (store.get("mg_server") || DEFAULT_SERVER).replace(/\/+$/, "");
}
export function setServer(url) {
  store.set("mg_server", url ? url.trim().replace(/\/+$/, "") : null);
}

/** Backend qaytargan media yo'lini to'liq URLga aylantiradi ("/media/x.jpg" -> server + yo'l). */
export function mediaUrl(path) {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return getServer() + (path.startsWith("/") ? path : `/${path}`);
}

const tokens = {
  get access() { return store.get("mg_access"); },
  get refresh() { return store.get("mg_refresh"); },
  save({ access, refresh }) {
    if (access) store.set("mg_access", access);
    if (refresh) store.set("mg_refresh", refresh);
  },
  clear() { store.set("mg_access", null); store.set("mg_refresh", null); store.set("mg_me", null); },
};

export const isLoggedIn = () => Boolean(tokens.refresh || tokens.access);

export class ApiError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
  get fieldErrors() {
    if (this.code !== "validation_error" || !this.details) return {};
    const out = {};
    for (const [k, v] of Object.entries(this.details)) out[k] = Array.isArray(v) ? String(v[0]) : String(v);
    return out;
  }
}

let onExpired = null;
export function setSessionExpiredHandler(fn) { onExpired = fn; }

function buildUrl(path, params) {
  const url = new URL(`${getServer()}/api/v1${path.startsWith("/") ? path : `/${path}`}`);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
    }
  }
  return url.toString();
}

async function parseError(res) {
  try {
    const data = await res.json();
    const err = data && data.error;
    if (err) return new ApiError(res.status, err.code, err.message, err.details);
  } catch { /* JSON emas */ }
  return new ApiError(res.status, "server_error", "Server bilan bog'lanishda xatolik yuz berdi.");
}

let refreshing = null;
function refreshSession() {
  refreshing ??= (async () => {
    const refresh = tokens.refresh;
    if (!refresh) return false;
    try {
      const res = await fetch(buildUrl("/auth/refresh/"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", "X-Client": "mobile" },
        body: JSON.stringify({ refresh }),
      });
      if (!res.ok) return false;
      const data = await res.json();
      tokens.save(data);
      return Boolean(data.access);
    } catch {
      return false;
    } finally {
      setTimeout(() => (refreshing = null), 0);
    }
  })();
  return refreshing;
}

export async function request(path, { method = "GET", body, form, params, auth = true, noRefresh = false, timeout = 20000 } = {}) {
  method = method.toUpperCase();
  const send = async () => {
    const headers = { Accept: "application/json", "X-Client": "mobile" };
    if (auth && tokens.access) headers.Authorization = `Bearer ${tokens.access}`;
    let payload;
    if (form) {
      // multipart: Content-Type (boundary bilan) ni fetch / Capacitor native HTTP o'zi qo'yadi.
      payload = form;
    } else if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      payload = JSON.stringify(body);
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeout);
    try {
      return await fetch(buildUrl(path, params), { method, headers, body: payload, signal: ctrl.signal, cache: "no-store" });
    } finally {
      clearTimeout(timer);
    }
  };

  let res;
  try {
    res = await send();
  } catch {
    throw new ApiError(0, "network_error", "Serverga ulanib bo'lmadi. Internet va server manzilini tekshiring.");
  }

  if (res.status === 401 && auth && !noRefresh) {
    if (await refreshSession()) {
      try { res = await send(); } catch { throw new ApiError(0, "network_error", "Tarmoq xatosi."); }
    } else {
      tokens.clear();
      onExpired?.();
    }
  }

  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined;
  const text = await res.text();
  return text ? JSON.parse(text) : undefined;
}

export const api = {
  get: (path, params) => request(path, { params }),
  post: (path, body, opts = {}) => request(path, { ...opts, method: "POST", body }),
  patch: (path, body) => request(path, { method: "PATCH", body }),
  put: (path, body) => request(path, { method: "PUT", body }),
  del: (path) => request(path, { method: "DELETE" }),
};

// ------------------------------------------------------------------- auth
export const auth = {
  async login(phone_number, password) {
    const data = await request("/auth/login/", { method: "POST", body: { phone_number, password }, auth: false });
    if (data.user && data.user.role !== "USER") {
      await request("/auth/logout/", { method: "POST", body: { refresh: data.refresh }, auth: false }).catch(() => {});
      throw new ApiError(403, "wrong_app", "Bu hisob mijoz ilovasi uchun emas. O'z kabinetingizdan kiring.");
    }
    tokens.save(data);
    cacheMe(data.user);
    return data.user;
  },
  async register(phone_number, password, password_confirm) {
    const data = await request("/auth/register/", { method: "POST", body: { phone_number, password, password_confirm }, auth: false });
    if (data.access) {
      tokens.save(data);
      cacheMe(data.user);
      return data.user;
    }
    return auth.login(phone_number, password);
  },
  async logout() {
    const refresh = tokens.refresh;
    tokens.clear();
    await request("/auth/logout/", { method: "POST", body: { refresh }, auth: false }).catch(() => {});
  },
  async me() {
    const me = await api.get("/auth/me/");
    cacheMe(me);
    return me;
  },
  updateMe: async (body) => { const me = await api.patch("/auth/me/", body); cacheMe(me); return me; },
  cachedMe() { try { return JSON.parse(store.get("mg_me") || "null"); } catch { return null; } },
};
function cacheMe(me) { if (me) store.set("mg_me", JSON.stringify(me)); }

// --------------------------------------------------------------- resources
export const venues = {
  catalog: (params) => api.get("/venues/", params),
  search: (params) => api.get("/venues/search/", params),
  detail: (id) => api.get(`/venues/${id}/`),
  availability: (id, from, to) => api.get(`/venues/${id}/availability/`, { from, to }),
  /** Server narxi: zal + smena + sana (+ kishi boshiga narxli zalda mehmonlar soni). */
  quote: (id, { hall, session, date, guests }) => api.get(`/venues/${id}/quote/`, { hall, session, date, guests: guests || undefined }),
  myBookings: () => api.get("/me/venue-bookings/"),
  book: (body) => api.post("/me/venue-bookings/", body),
  cancel: (id) => api.post(`/me/venue-bookings/${id}/cancel/`),
};

export const studios = {
  catalog: (q) => api.get("/public/studios/", { q }),
  detail: (id) => api.get(`/public/studios/${id}/`),
  react: (studioId, itemId, value) =>
    value
      ? api.put(`/public/studios/${studioId}/portfolio/${itemId}/reaction/`, { value })
      : request(`/public/studios/${studioId}/portfolio/${itemId}/reaction/`, { method: "DELETE" }),
  chats: () => api.get("/me/studio-chats/"),
  thread: (studioId) => api.get(`/me/studio-chats/${studioId}/`),
  send: (studioId, body) => api.post(`/me/studio-chats/${studioId}/`, { body }),
};

/** Auth talab qiladigan rasmni (masalan marosim thumbnaili) Bearer bilan yuklab, blob URL qaytaradi. */
export async function authImage(path, params) {
  return URL.createObjectURL(await authBlob(path, params));
}

/** Auth talab qiladigan faylni (rasm, yuklab olish) Bearer bilan Blob sifatida oladi. */
export async function authBlob(path, params) {
  const send = () => fetch(buildUrl(path, params), { headers: { Authorization: `Bearer ${tokens.access}`, "X-Client": "mobile" } });
  let res;
  try {
    res = await send();
    if (res.status === 401 && (await refreshSession())) res = await send();
  } catch {
    throw new ApiError(0, "network_error", "Serverga ulanib bo'lmadi. Internetni tekshiring.");
  }
  if (!res.ok) throw new ApiError(res.status, "image_error", "Rasm yuklanmadi");
  return res.blob();
}

export const ceremonies = {
  mine: () => api.get("/me/ceremonies/", { page_size: 50 }),
  detail: (id) => api.get(`/me/ceremonies/${id}/`),
  media: (id) => api.get(`/me/ceremonies/${id}/media/`),
  thumb: (id, mediaId) => authImage(`/me/ceremonies/${id}/media/${mediaId}/thumbnail/`, { size: 480 }),
  invitations: () => api.get("/me/invitations/"),
  respond: (id, answer) => api.post(`/me/invitations/${id}/${answer}/`),
};

export const planner = {
  status: () => api.get("/ai-planner/status/"),
  plans: () => api.get("/ai-planner/plans/", { page_size: 50 }),
  plan: (id) => api.get(`/ai-planner/plans/${id}/`),
  summary: (id) => api.get(`/ai-planner/plans/${id}/summary/`),
  items: (id) => api.get(`/ai-planner/plans/${id}/items/`),
  create: (body) => api.post("/ai-planner/plans/", body),
};

// AI kiyib ko'rish: foydalanuvchi surati + kiyim -> AI natija (backend apps/virtual_tryon).
export const tryon = {
  status: () => api.get("/virtual-tryon/ai/status/"),
  categories: () => api.get("/virtual-tryon/categories/"),
  /** AI tayyor liboslarning hammasi (sahifalab): bo'limlar va qidiruv telefonning o'zida, kutmasdan ishlaydi. */
  async garments() {
    const out = [];
    for (let page = 1; page <= 5; page++) {
      const d = await api.get("/virtual-tryon/garments/", { ai: 1, page_size: 100, page });
      if (Array.isArray(d)) return d;
      out.push(...(d?.results || []));
      if (!d?.next) break;
    }
    return out;
  },
  /** photo — File (JPEG). AI 20–90 soniya ishlashi mumkin, shuning uchun uzun timeout. */
  render(garmentId, photo) {
    const form = new FormData();
    form.append("garment", garmentId);
    form.append("photo", photo, photo.name || "photo.jpg");
    return request("/virtual-tryon/ai/render/", { method: "POST", form, timeout: 180000 });
  },
  looks: () => api.get("/virtual-tryon/looks/", { page_size: 50 }),
  lookImage: (id) => authImage(`/virtual-tryon/looks/${id}/image/`),
  /** Yuklab olish nusxasi: oddiy foydalanuvchida MarosimGo logosi bilan, Premium'da logosiz (backend hal qiladi). */
  lookDownload: (id) => authBlob(`/virtual-tryon/looks/${id}/download/`),
  deleteLook: (id) => api.del(`/virtual-tryon/looks/${id}/`),
};

// Raqamli taklifnomalar (backend apps.invitation_cards). Yozish multipart (muqova surati bilan).
export const invitationCards = {
  list: () => api.get("/me/invitation-cards/"),
  designs: () => api.get("/me/invitation-cards/designs/"),
  detail: (id) => api.get(`/me/invitation-cards/${id}/`),
  create: (form) => request("/me/invitation-cards/", { method: "POST", form, timeout: 60000 }),
  update: (id, form) => request(`/me/invitation-cards/${id}/`, { method: "PATCH", form, timeout: 60000 }),
  publish: (id, on) => api.post(`/me/invitation-cards/${id}/${on ? "publish" : "unpublish"}/`),
  remove: (id) => api.del(`/me/invitation-cards/${id}/`),
  rsvps: (id) => api.get(`/me/invitation-cards/${id}/rsvps/`),
};

export const subscriptions = {
  status: () => api.get("/me/subscriptions/status/"),
  request: (plan, user_note) => api.post("/me/subscriptions/", { plan, user_note }),
};

export const support = {
  tickets: () => api.get("/support/tickets/", { page_size: 50 }),
  ticket: (id) => api.get(`/support/tickets/${id}/`),
  create: (subject, body) => api.post("/support/tickets/", { subject, body }),
  reply: (id, body) => api.post(`/support/tickets/${id}/messages/`, { body }),
};

// ------------------------------------------------------- xizmatlar (kortej, dekoratsiya)
export const services = {
  /** category: KORTEJ | HOME_DECOR | BIRTHDAY_DECOR */
  catalog: async (params) => { const d = await api.get("/services/", params); return Array.isArray(d) ? d : d?.results || []; },
  detail: (id, category) => api.get(`/services/${id}/`, { category }),
  availability: (id, from, to) => api.get(`/services/${id}/availability/`, { from, to }),
  quote: (id, body) => api.post(`/services/${id}/quote/`, body),
  myBookings: async () => { const d = await api.get("/me/service-bookings/"); return Array.isArray(d) ? d : d?.results || []; },
  book: (body) => api.post("/me/service-bookings/", body),
  cancel: (id) => api.post(`/me/service-bookings/${id}/cancel/`, {}),
};
