/**
 * MarosimGo backend API klienti — xizmat ko'rsatuvchilar ilovasi (kortej, dekoratsiya; mobil rejim).
 *
 * - `X-Client: mobile` — login/register/refresh tokenlarni javob tanasida qaytaradi.
 * - Har so'rov `Authorization: Bearer <access>` bilan ketadi (cookie va CSRF kerak emas).
 * - 401 bo'lsa bitta refresh (parallel so'rovlar uchun umumiy), keyin bitta qayta urinish.
 * - Refresh token bir martalik: har refreshda yangi juftlik saqlanadi.
 * - Tarmoq so'rovlari Capacitor native HTTP orqali ketadi, shuning uchun CORS muammo emas.
 */

import { BUILD_SERVER } from "./config.js";

// Standart: production server (ITC-HOST). Sinov yig'ishida MG_SERVER=... bilan boshqa manzil beriladi
// (masalan USB orqali kompyuterdagi server: http://127.0.0.1:3004 + `adb reverse tcp:3004 tcp:3004`).
export const PROD_SERVER = "https://marosim-go-for-ai-tallents.itc-host.uz";
export const DEFAULT_SERVER = BUILD_SERVER || PROD_SERVER;

const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { value == null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch { /* */ } },
};
export { store };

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

export async function request(path, { method = "GET", body, params, auth = true, noRefresh = false, timeout = 20000 } = {}) {
  method = method.toUpperCase();
  const send = async () => {
    const headers = { Accept: "application/json", "X-Client": "mobile" };
    if (auth && tokens.access) headers.Authorization = `Bearer ${tokens.access}`;
    let payload;
    if (body instanceof FormData) {
      payload = body; // multipart: Content-Type'ni (boundary bilan) fetch o'zi qo'yadi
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
const WRONG_APP = "Bu ilova kortej va dekoratsiya xizmatlari uchun. Mijozlar MarosimGo ilovasidan, to'yxonalar MarosimGo To'yxona ilovasidan kiradi.";

export const auth = {
  async login(phone_number, password) {
    const data = await request("/auth/login/", { method: "POST", body: { phone_number, password }, auth: false });
    if (data.user && data.user.role !== "SERVICE_PROVIDER") {
      await request("/auth/logout/", { method: "POST", body: { refresh: data.refresh }, auth: false }).catch(() => {});
      throw new ApiError(403, "wrong_app", WRONG_APP);
    }
    tokens.save(data);
    cacheMe(data.user);
    return data.user;
  },
  /** Ro'yxatdan o'tish: hisob (+ ixtiyoriy biznes). Javobda tokenlar keladi — darhol kirilgan bo'ladi. */
  async register(body) {
    const data = await request("/auth/service-provider/register/", { method: "POST", body, auth: false });
    tokens.save(data);
    cacheMe(data.user);
    return data;
  },
  async logout() {
    const refresh = tokens.refresh;
    tokens.clear();
    store.set("mg_provider", null);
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
export const selectedProviderId = {
  get: () => store.get("mg_provider"),
  set: (id) => store.set("mg_provider", id),
};

const P = (id) => `/service-provider/providers/${id}`;
const form = (key, file) => { const f = new FormData(); f.append(key, file); return f; };
const list = (data) => (Array.isArray(data) ? data : data?.results || []);

export const provider = {
  mine: async () => list(await api.get("/service-provider/providers/", { page_size: 50 })),
  get: (id) => api.get(`${P(id)}/`),
  create: (body) => api.post("/service-provider/providers/", body),
  update: (id, body) => api.patch(`${P(id)}/`, body),
  uploadCover: (id, file) => api.patch(`${P(id)}/`, form("cover_image", file)),

  /** Oraliqdagi ochiq buyurtmalar (REQUESTED/CONFIRMED/BLOCKED) + kunlik sig'im. */
  calendar: (id, from, to) => api.get(`${P(id)}/calendar/`, { from, to }),
  bookings: async (id, params) => list(await api.get(`${P(id)}/bookings/`, params)),
  createEntry: (id, body) => api.post(`${P(id)}/bookings/`, body),
  updateEntry: (id, bid, body) => api.patch(`${P(id)}/bookings/${bid}/`, body),
  confirm: (id, bid, provider_note) => api.post(`${P(id)}/bookings/${bid}/confirm/`, provider_note ? { provider_note } : {}),
  reject: (id, bid, provider_note) => api.post(`${P(id)}/bookings/${bid}/reject/`, provider_note ? { provider_note } : {}),
  cancel: (id, bid) => api.post(`${P(id)}/bookings/${bid}/cancel/`, {}),

  packages: (id) => api.get(`${P(id)}/packages/`),
  addPackage: (id, body) => api.post(`${P(id)}/packages/`, body),
  updatePackage: (id, pid, body) => api.patch(`${P(id)}/packages/${pid}/`, body),
  deletePackage: (id, pid) => api.del(`${P(id)}/packages/${pid}/`),

  cars: (id) => api.get(`${P(id)}/cars/`),
  addCar: (id, body) => api.post(`${P(id)}/cars/`, body),
  updateCar: (id, cid, body) => api.patch(`${P(id)}/cars/${cid}/`, body),
  deleteCar: (id, cid) => api.del(`${P(id)}/cars/${cid}/`),

  uploadImage: (id, file) => api.post(`${P(id)}/images/`, form("image", file)),
  deleteImage: (id, imageId) => api.del(`${P(id)}/images/${imageId}/`),

  members: (id) => api.get(`${P(id)}/members/`),
  addMember: (id, phone_number, role) => api.post(`${P(id)}/members/`, { phone_number, role }),
  updateMember: (id, mid, body) => api.patch(`${P(id)}/members/${mid}/`, body),
  joinRequests: (id, status = "PENDING") => api.get(`${P(id)}/join-requests/`, { status }),
  approveJoin: (id, rid, role) => api.post(`${P(id)}/join-requests/${rid}/approve/`, { role }),
  rejectJoin: (id, rid) => api.post(`${P(id)}/join-requests/${rid}/reject/`, {}),
  regenerateCode: (id) => api.post(`${P(id)}/join-code/`, {}),
  transfer: (id, membership_id, my_new_role) => api.post(`${P(id)}/transfer-ownership/`, { membership_id, my_new_role }),
  leave: (id) => api.post(`${P(id)}/leave/`, {}),
};

/** Fayl (rasm) yuklash: package/car rasmi multipart PATCH bilan. */
export const uploadTo = (path, key, file) => api.patch(path, form(key, file));
export const packagePath = (id, pid) => `${P(id)}/packages/${pid}/`;
export const carPath = (id, cid) => `${P(id)}/cars/${cid}/`;

/** Guruhga qo'shilish so'rovlari (o'zimniki). */
export const joins = {
  mine: async () => list(await api.get("/service-provider/join-requests/")),
  send: (code) => api.post("/service-provider/join-requests/", { code }),
  cancel: (id) => api.post(`/service-provider/join-requests/${id}/cancel/`, {}),
};

export const notifications = {
  list: async () => list(await api.get("/service-provider/notifications/", { page_size: 50 })),
  read: (id) => api.post(`/service-provider/notifications/${id}/read/`, {}),
  readAll: () => api.post("/service-provider/notifications/read-all/", {}),
};

