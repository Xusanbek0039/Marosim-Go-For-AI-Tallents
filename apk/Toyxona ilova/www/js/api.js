/**
 * MarosimGo backend API klienti — to'yxona egalari ilovasi (mobil rejim).
 *
 * - `X-Client: mobile` — login/register/refresh tokenlarni javob tanasida qaytaradi.
 * - Har so'rov `Authorization: Bearer <access>` bilan ketadi (cookie va CSRF kerak emas).
 * - 401 bo'lsa bitta refresh (parallel so'rovlar uchun umumiy), keyin bitta qayta urinish.
 * - Refresh token bir martalik: har refreshda yangi juftlik saqlanadi.
 * - Tarmoq so'rovlari Capacitor native HTTP orqali ketadi, shuning uchun CORS muammo emas.
 */

// Production server (ITC-HOST). Kompyuterdagi serverga USB orqali ulanish uchun kirish ekranidagi
// "Server" tugmasidan http://127.0.0.1:3002 (mijoz) / :3003 (to'yxona) kiriting va `adb reverse` qiling.
export const DEFAULT_SERVER = "https://marosim-go-for-ai-tallents.itc-host.uz";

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
export const auth = {
  async login(phone_number, password) {
    const data = await request("/auth/login/", { method: "POST", body: { phone_number, password }, auth: false });
    if (data.user && data.user.role !== "VENUE_OWNER") {
      await request("/auth/logout/", { method: "POST", body: { refresh: data.refresh }, auth: false }).catch(() => {});
      throw new ApiError(403, "wrong_app", "Bu ilova faqat to'yxona hisoblari uchun. Mijozlar MarosimGo ilovasidan kiradi.");
    }
    tokens.save(data);
    cacheMe(data.user);
    return data.user;
  },
  async logout() {
    const refresh = tokens.refresh;
    tokens.clear();
    store.set("mg_venue", null);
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
export const selectedVenueId = {
  get: () => store.get("mg_venue"),
  set: (id) => store.set("mg_venue", id),
};

const V = (id) => `/venue-owner/venues/${id}`;
const form = (key, file) => { const f = new FormData(); f.append(key, file); return f; };

export const owner = {
  venues: () => api.get("/venue-owner/venues/", { page_size: 50 }),
  venue: (id) => api.get(`${V(id)}/`),
  create: (body) => api.post("/venue-owner/venues/", body),
  update: (id, body) => api.patch(`${V(id)}/`, body),
  uploadCover: (id, file) => api.patch(`${V(id)}/`, form("cover_image", file)),

  addHall: (id, body) => api.post(`${V(id)}/halls/`, body),
  updateHall: (id, hallId, body) => api.patch(`${V(id)}/halls/${hallId}/`, body),
  addSession: (id, hallId, body) => api.post(`${V(id)}/halls/${hallId}/sessions/`, body),
  updateSession: (id, hallId, sid, body) => api.patch(`${V(id)}/halls/${hallId}/sessions/${sid}/`, body),

  /** Zallar + smenalar + oraliqdagi ochiq yozuvlar (REQUESTED/CONFIRMED/BLOCKED). Ko'pi bilan 62 kun. */
  calendar: (id, from, to) => api.get(`${V(id)}/calendar/`, { from, to }),
  bookings: (id, params) => api.get(`${V(id)}/bookings/`, params),
  createEntry: (id, body) => api.post(`${V(id)}/bookings/`, body),
  updateEntry: (id, bid, body) => api.patch(`${V(id)}/bookings/${bid}/`, body),
  confirm: (id, bid) => api.post(`${V(id)}/bookings/${bid}/confirm/`, {}),
  reject: (id, bid, venue_note = "") => api.post(`${V(id)}/bookings/${bid}/reject/`, { venue_note }),
  cancel: (id, bid) => api.post(`${V(id)}/bookings/${bid}/cancel/`, {}),

  members: (id) => api.get(`${V(id)}/members/`),
  addMember: (id, phone_number, role) => api.post(`${V(id)}/members/`, { phone_number, role }),
  updateMember: (id, mid, body) => api.patch(`${V(id)}/members/${mid}/`, body),

  uploadImage: (id, file) => api.post(`${V(id)}/images/`, form("image", file)),
  deleteImage: (id, imageId) => api.del(`${V(id)}/images/${imageId}/`),
};

export const subscriptions = {
  status: (venueId) => api.get("/me/subscriptions/status/", { venue: venueId }),
  history: () => api.get("/me/subscriptions/"),
  request: (plan, venueId, user_note) => api.post("/me/subscriptions/", { plan, venue: venueId, user_note }),
  cancel: (id) => api.post(`/me/subscriptions/${id}/cancel/`),
};

export const support = {
  tickets: () => api.get("/support/tickets/", { page_size: 50 }),
  ticket: (id) => api.get(`/support/tickets/${id}/`),
  create: (subject, body) => api.post("/support/tickets/", { subject, body }),
  reply: (id, body) => api.post(`/support/tickets/${id}/messages/`, { body }),
};
