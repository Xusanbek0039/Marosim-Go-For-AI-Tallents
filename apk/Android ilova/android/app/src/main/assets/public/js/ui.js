import { mediaUrl } from "./api.js";

// ------------------------------------------------------------------ html
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

/** Tagged template: interpolated values are escaped unless wrapped with raw(). */
export function html(strings, ...values) {
  let out = "";
  strings.forEach((s, i) => {
    out += s;
    if (i < values.length) out += renderValue(values[i]);
  });
  return new Raw(out);
}
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(s);
function renderValue(v) {
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(renderValue).join("");
  if (v === false || v === null || v === undefined) return "";
  return esc(v);
}

export const icon = (name, cls = "", fill = false) =>
  raw(`<span class="material-symbols-outlined ${fill ? "fill-icon " : ""}${cls}" aria-hidden="true">${esc(name)}</span>`);

// ---------------------------------------------------------------- format
const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
const pad = (n) => String(n).padStart(2, "0");

export function formatDate(value) {
  if (!value) return "—";
  const [y, m, d] = String(value).slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return value;
  return `${d}-${MONTHS[m - 1][0].toUpperCase()}${MONTHS[m - 1].slice(1)}, ${y}`;
}
export function formatDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function formatTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function formatMoney(value) {
  if (value === null || value === undefined || value === "") return "—";
  const n = Math.round(Number(value));
  return `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} so'm`;
}
/** 45000000 -> "45 mln so'm" (kartalar uchun ixcham ko'rinish). */
export function formatMoneyShort(value) {
  if (value === null || value === undefined || value === "") return "—";
  const n = Number(value);
  if (n >= 1e9) return `${+(n / 1e9).toFixed(1)} mlrd so'm`;
  if (n >= 1e6) return `${+(n / 1e6).toFixed(1)} mln so'm`;
  if (n >= 1e3) return `${+(n / 1e3).toFixed(0)} ming so'm`;
  return formatMoney(n);
}
export function formatPhone(e164) {
  if (!e164) return "—";
  const m = /^\+998(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(e164);
  return m ? `+998 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : e164;
}
export const hhmm = (t) => (t ? String(t).slice(0, 5) : "");
export function initials(first, last, fallback = "MG") {
  return (`${(first || "")[0] || ""}${(last || "")[0] || ""}`.toUpperCase()) || fallback;
}
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayIso = () => iso(new Date());
export const addDaysIso = (base, n) => { const d = new Date(`${base}T00:00:00`); d.setDate(d.getDate() + n); return iso(d); };
export function daysUntil(dateStr) {
  if (!dateStr) return null;
  const a = new Date(`${todayIso()}T00:00:00`), b = new Date(`${String(dateStr).slice(0, 10)}T00:00:00`);
  return Math.round((b - a) / 86400000);
}

/** "+998 90 123 45 67" / "901234567" -> "+998901234567". */
export function normalizePhone(input) {
  const digits = String(input || "").replace(/\D/g, "");
  if (digits.length === 9) return `+998${digits}`;
  if (digits.length === 12 && digits.startsWith("998")) return `+${digits}`;
  return input.trim().startsWith("+") ? `+${digits}` : `+${digits}`;
}

// ---------------------------------------------------------------- images
// Kartochkalar kichik nusxani oladi: serverning /media/_w<kenglik>/ manzili (apps.core.thumbnails).
const THUMB_WIDTHS = [320, 480, 720];

/** "/media/venues/a.webp" -> "/media/_w480/venues/a.webp" (faqat serverning ommaviy rasmlari uchun). */
export function thumbUrl(url, width) {
  if (!url || !width) return url;
  const w = THUMB_WIDTHS.find((x) => x >= width) || THUMB_WIDTHS[THUMB_WIDTHS.length - 1];
  return url.replace(/\/media\/(?!_w\d+\/)/, `/media/_w${w}/`);
}

const PLACEHOLDER =
  '<span class="material-symbols-outlined" style="font-size:40px;opacity:.7">image</span>';

/**
 * Rasm yuklanmasa yashirib qo'ymaymiz: avval qayta urinamiz (sekin mobil internetda birinchi so'rov
 * uzilib qolishi mumkin), kichik nusxa ishlamasa asl rasmga o'tamiz, oxirida joy belgisini ko'rsatamiz.
 */
window.mgImgError = (el) => {
  const tries = Number(el.dataset.tries || 0) + 1;
  el.dataset.tries = String(tries);
  const full = el.dataset.full || el.dataset.src;
  if (tries === 1 && el.dataset.src !== full) {
    el.src = full; // kichik nusxa yo'q (masalan eski server) — darhol asl rasm
    return;
  }
  if (tries <= 3) {
    // Sekin internet: asl rasmni 1.5 s / 3 s dan keyin yana so'raymiz.
    setTimeout(() => {
      if (el.isConnected) el.src = `${full}${full.includes("?") ? "&" : "?"}r=${tries}`;
    }, tries * 1500);
    return;
  }
  el.classList.add("loaded");
  const box = document.createElement("div");
  box.className = `${el.className.replace(/\blazy\b|\bloaded\b/g, "")} grad-br flex items-center justify-center text-light-on-primary`;
  box.innerHTML = PLACEHOLDER;
  el.replaceWith(box);
};

/** `width` — rasm ekranda egallaydigan taxminiy kenglik (CSS px); berilsa kichik nusxa yuklanadi. */
export function img(src, alt, cls = "", width = 0) {
  const full = mediaUrl(src);
  if (!full) {
    return raw(`<div class="${esc(cls)} grad-br flex items-center justify-center text-light-on-primary">${PLACEHOLDER}</div>`);
  }
  // Retina ekran: CSS kenglik × 2 (ko'pi bilan 720).
  const url = width ? thumbUrl(full, Math.min(width * 2, 720)) : full;
  return raw(
    `<img src="${esc(url)}" data-src="${esc(url)}" data-full="${esc(full)}" alt="${esc(alt)}" loading="lazy" decoding="async" class="lazy ${esc(cls)}" onload="this.classList.add('loaded')" onerror="mgImgError(this)">`,
  );
}

// --------------------------------------------------------------- loaders
export const skeletonCards = (n = 3, h = "h-64") =>
  html`<div class="flex flex-col gap-gutter-lg">${Array.from({ length: n }, () => html`<div class="skeleton ${h} w-full"></div>`)}</div>`;
export const skeletonRows = (n = 4) =>
  html`<div class="flex flex-col gap-gutter-sm">${Array.from({ length: n }, () => html`<div class="skeleton h-16 w-full"></div>`)}</div>`;
export const spinner = (cls = "") => icon("progress_activity", `anim-spin ${cls}`);

export function emptyState(iconName, title, text, action = "") {
  return html`<div class="anim-scale-in bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-xl text-center flex flex-col items-center gap-gutter-sm">
    <div class="w-14 h-14 rounded-full bg-light-surface-container flex items-center justify-center anim-float">${icon(iconName, "text-brand-orange")}</div>
    <p class="font-title text-title-sm text-light-on-surface">${title}</p>
    <p class="font-body text-body-sm text-light-outline">${text}</p>
    ${action}
  </div>`;
}

export function errorState(err, retryId = "retry-btn") {
  return emptyState(
    err && err.code === "network_error" ? "wifi_off" : "error",
    "Ma'lumot yuklanmadi",
    err ? err.message : "Noma'lum xatolik",
    html`<button id="${retryId}" class="pressable mt-gutter-sm px-gutter-lg py-gutter-sm rounded-md grad text-light-on-primary font-label text-label-lg">Qayta urinish</button>`,
  );
}

/** Bolalarga --i berib, ketma-ket chiqish animatsiyasini yoqadi. */
export function stagger(container) {
  if (!container) return;
  [...container.children].forEach((el, i) => el.style.setProperty("--i", Math.min(i, 10)));
  container.classList.add("stagger");
}

// ----------------------------------------------------------------- toast
export function toast(message, type = "info") {
  const colors = {
    info: "bg-light-on-surface text-light-surface",
    success: "bg-light-tertiary text-white",
    error: "bg-light-error text-white",
  };
  const icons = { info: "info", success: "check_circle", error: "error" };
  const el = document.createElement("div");
  el.className = `toast ${colors[type]} max-w-[90vw] px-gutter-lg py-gutter-md rounded-lg shadow-xl flex items-center gap-gutter-sm font-label text-label-lg`;
  el.innerHTML = `${icon(icons[type], "", true)}<span>${esc(message)}</span>`;
  document.body.appendChild(el);
  setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 260); }, 2600);
}

// ----------------------------------------------------------------- sheet
const openSheets = [];
export function closeTopSheet() {
  const s = openSheets[openSheets.length - 1];
  if (s) { s.close(); return true; }
  return false;
}

/** Pastdan chiqadigan oyna. Qaytaradi: { el, close }. */
export function sheet(title, body, { onClose } = {}) {
  const root = document.getElementById("overlay-root");
  const wrap = document.createElement("div");
  wrap.className = "sheet-backdrop fixed inset-0 z-50 bg-black/40 flex items-end justify-center";
  wrap.innerHTML = String(html`<div class="sheet w-full max-w-md bg-light-surface-container-lowest rounded-t-xl border-t border-light-outline-variant max-h-[88vh] flex flex-col safe-bottom">
    <div class="flex justify-center pt-gutter-sm"><div class="w-10 h-1 rounded-full bg-light-outline-variant"></div></div>
    <div class="flex items-center justify-between px-gutter-lg py-gutter-md">
      <h2 class="font-headline text-headline-md text-light-on-surface">${title}</h2>
      <button data-close class="pressable w-9 h-9 rounded-full bg-light-surface-container border border-light-outline-variant flex items-center justify-center text-light-on-surface" aria-label="Yopish">${icon("close", "text-title-md")}</button>
    </div>
    <div class="sheet-body overflow-y-auto px-gutter-lg pb-gutter-lg">${body}</div>
  </div>`);
  root.appendChild(wrap);
  requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add("open")));

  const api = {
    el: wrap.querySelector(".sheet-body"),
    close() {
      const i = openSheets.indexOf(api);
      if (i >= 0) openSheets.splice(i, 1);
      wrap.classList.remove("open");
      setTimeout(() => wrap.remove(), 330);
      onClose?.();
    },
  };
  openSheets.push(api);
  wrap.addEventListener("click", (e) => { if (e.target === wrap || e.target.closest("[data-close]")) api.close(); });

  // drag down to dismiss
  const panel = wrap.querySelector(".sheet");
  let startY = null, dy = 0;
  panel.addEventListener("touchstart", (e) => { if (api.el.scrollTop <= 0) { startY = e.touches[0].clientY; dy = 0; } }, { passive: true });
  panel.addEventListener("touchmove", (e) => {
    if (startY === null) return;
    dy = Math.max(0, e.touches[0].clientY - startY);
    if (dy > 0) { panel.style.transition = "none"; panel.style.transform = `translateY(${dy}px)`; }
  }, { passive: true });
  panel.addEventListener("touchend", () => {
    if (startY === null) return;
    panel.style.transition = ""; panel.style.transform = "";
    if (dy > 110) api.close();
    startY = null;
  });
  return api;
}

/** Butun ekranli oyna (video qo'llanma). Telefonning "Orqaga" tugmasi sheet kabi yopadi. Qaytaradi: { el, close }. */
export function fullscreen(body, { onClose, label = "" } = {}) {
  const wrap = document.createElement("div");
  wrap.className = "anim-fade-in fixed inset-0 z-[60] flex flex-col text-white";
  wrap.style.background = "#141513";
  wrap.setAttribute("role", "dialog");
  wrap.setAttribute("aria-modal", "true");
  wrap.setAttribute("aria-label", label);
  wrap.innerHTML = String(body);
  document.getElementById("overlay-root").appendChild(wrap);
  const api = {
    el: wrap,
    close() {
      const i = openSheets.indexOf(api);
      if (i < 0) return;
      openSheets.splice(i, 1);
      onClose?.();
      wrap.remove();
    },
  };
  openSheets.push(api);
  wrap.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) api.close(); });
  return api;
}

export function confirmSheet(title, text, okLabel = "Tasdiqlash", danger = false) {
  return new Promise((resolve) => {
    let answered = false;
    const s = sheet(title, html`<p class="font-body text-body-md text-light-on-surface-variant mb-gutter-lg">${text}</p>
      <div class="grid grid-cols-2 gap-gutter-sm">
        <button data-no class="pressable py-gutter-md rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg">Bekor</button>
        <button data-yes class="pressable py-gutter-md rounded-md ${danger ? "bg-light-error" : "grad"} text-white font-label text-label-lg">${okLabel}</button>
      </div>`, { onClose: () => { if (!answered) resolve(false); } });
    s.el.querySelector("[data-yes]").onclick = () => { answered = true; resolve(true); s.close(); };
    s.el.querySelector("[data-no]").onclick = () => { answered = true; resolve(false); s.close(); };
  });
}

// ---------------------------------------------------------------- ripple
export function installRipple() {
  document.addEventListener("pointerdown", (e) => {
    const target = e.target.closest(".pressable");
    if (!target) return;
    const rect = target.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height) / 2;
    const ink = document.createElement("span");
    ink.className = "ripple-ink";
    ink.style.width = ink.style.height = `${size}px`;
    ink.style.left = `${e.clientX - rect.left - size / 2}px`;
    ink.style.top = `${e.clientY - rect.top - size / 2}px`;
    target.appendChild(ink);
    setTimeout(() => ink.remove(), 600);
  }, { passive: true });
}

/** Tugmani yuklanish holatiga o'tkazadi; qaytaruvchi funksiya asl holatni tiklaydi. */
export function busy(btn) {
  if (!btn) return () => {};
  const original = btn.innerHTML;
  btn.disabled = true;
  btn.classList.add("opacity-80");
  btn.innerHTML = `${spinner("text-title-sm")}`;
  return () => { btn.disabled = false; btn.classList.remove("opacity-80"); btn.innerHTML = original; };
}

export function shake(el) {
  if (!el) return;
  el.classList.remove("anim-shake");
  void el.offsetWidth;
  el.classList.add("anim-shake");
}

/** Raqamni 0 dan qiymatgacha animatsiya bilan sanaydi. */
export function countUp(el, to, suffix = "", ms = 900) {
  if (!el) return;
  const start = performance.now();
  const step = (t) => {
    const p = Math.min(1, (t - start) / ms);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = `${Math.round(to * eased)}${suffix}`;
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export const field = (id, label, attrs = "", value = "") => html`<label class="flex flex-col gap-gutter-xs">
  <span class="font-label text-label-sm text-light-outline">${label}</span>
  <input id="${id}" value="${value}" ${raw(attrs)} class="w-full px-gutter-md py-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface placeholder-light-outline font-body text-body-md outline-none focus:border-brand-pink focus:ring-2 focus:ring-brand-pink/30 transition-shadow" />
  <span data-err="${id}" class="font-body text-body-sm text-light-error hidden"></span>
</label>`;

export function showFieldErrors(root, err, map = {}) {
  root.querySelectorAll("[data-err]").forEach((e) => { e.textContent = ""; e.classList.add("hidden"); });
  const fe = err && err.fieldErrors ? err.fieldErrors : {};
  let shown = false;
  for (const [k, msg] of Object.entries(fe)) {
    const el = root.querySelector(`[data-err="${map[k] || k}"]`);
    if (el) { el.textContent = msg; el.classList.remove("hidden"); shown = true; }
  }
  return shown;
}

export const badge = (text, tone = "neutral") => {
  const tones = {
    neutral: "bg-light-surface-container-highest text-light-outline",
    success: "bg-light-surface-container-highest text-light-tertiary",
    warning: "bg-light-surface-container-lowest border border-light-outline-variant text-light-secondary",
    danger: "bg-light-surface-container-highest text-light-error",
    brand: "bg-light-surface-container-highest text-brand-pink",
  };
  return html`<span class="font-label text-label-sm px-gutter-sm py-gutter-xs rounded-full shrink-0 ${tones[tone] || tones.neutral}">${text}</span>`;
};

/* ------------------------------------------------------------------ ixcham oylik kalendar */
const CAL_MONTHS = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];
const CAL_WEEK = ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"];

/**
 * Sanalar ro'yxatini bitta ixcham oy panjarasida ko'rsatadi (‹ › bilan oy almashadi).
 * `days` — tanlash mumkin bo'lgan ISO sanalar; `isFree(d)` false bo'lsa kun o'chiq (band);
 * `onSelect(d)` tanlanganda chaqiriladi. Qaytaradi: { setSelected(d), refresh() }.
 */
export function mountCalendar(el, { days, isFree = () => true, selected = "", onSelect = () => {} }) {
  const inRange = new Set(days);
  const months = [...new Set(days.map((d) => d.slice(0, 7)))];
  let sel = selected;
  let mi = Math.max(0, months.indexOf((sel || days[0] || "").slice(0, 7)));
  const today = todayIso();

  const paint = () => {
    const ym = months[mi];
    if (!ym) { el.innerHTML = ""; return; }
    const [y, m] = ym.split("-").map(Number);
    const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7; // dushanbadan boshlanadi
    const count = new Date(y, m, 0).getDate();
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push(html`<span></span>`);
    for (let n = 1; n <= count; n++) {
      const d = `${ym}-${String(n).padStart(2, "0")}`;
      if (!inRange.has(d)) { cells.push(html`<span class="h-9 grid place-items-center font-label text-label-sm text-light-outline opacity-35">${n}</span>`); continue; }
      const free = isFree(d);
      const on = d === sel;
      const cls = on ? "grad text-light-on-primary shadow-sm"
        : free ? `bg-light-surface-container-lowest border ${d === today ? "border-light-primary" : "border-light-outline-variant"}`
        : "text-light-outline opacity-45 line-through";
      cells.push(html`<button type="button" data-cal-day="${d}" ${raw(free ? "" : "disabled")} class="pressable h-9 rounded-md grid place-items-center font-title text-[15px] tabular-nums transition-colors duration-150 ${cls}">${n}</button>`);
    }
    el.innerHTML = String(html`<div class="rounded-lg border border-light-outline-variant bg-light-surface-container-low p-gutter-sm flex flex-col gap-gutter-xs">
      <div class="flex items-center justify-between">
        <button type="button" data-cal-nav="-1" ${raw(mi > 0 ? "" : "disabled")} class="pressable w-9 h-9 grid place-items-center rounded-full disabled:opacity-30">${icon("chevron_left")}</button>
        <span class="font-title text-title-sm">${CAL_MONTHS[m - 1]} ${y}</span>
        <button type="button" data-cal-nav="1" ${raw(mi < months.length - 1 ? "" : "disabled")} class="pressable w-9 h-9 grid place-items-center rounded-full disabled:opacity-30">${icon("chevron_right")}</button>
      </div>
      <div class="grid grid-cols-7 gap-1 text-center font-label text-[12px] text-light-outline">${CAL_WEEK.map((w) => html`<span>${w}</span>`)}</div>
      <div class="grid grid-cols-7 gap-1">${cells}</div>
    </div>`);
    el.querySelectorAll("[data-cal-nav]").forEach((b) => (b.onclick = () => { mi = Math.min(months.length - 1, Math.max(0, mi + Number(b.dataset.calNav))); paint(); }));
    el.querySelectorAll("[data-cal-day]:not([disabled])").forEach((b) => (b.onclick = () => { sel = b.dataset.calDay; paint(); onSelect(sel); }));
  };
  paint();
  return {
    setSelected(d) { sel = d; const k = months.indexOf(d.slice(0, 7)); if (k >= 0) mi = k; paint(); },
    refresh: paint,
  };
}
