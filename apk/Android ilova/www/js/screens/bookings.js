import { services, venues } from "../api.js";
import {
  badge, busy, confirmSheet, emptyState, errorState, formatDate, formatDateTime, formatMoney, formatMoneyShort, formatPhone,
  hhmm, html, icon, sheet, skeletonCards, stagger, todayIso, toast,
} from "../ui.js";
import { EVENT_TYPES } from "./catalog.js";
import { serviceBookingCard, serviceBookingSheet } from "./services.js";

const STATUS = {
  REQUESTED: ["Kutilmoqda", "warning", "To'yxona so'rovingizni ko'rib chiqmoqda."],
  CONFIRMED: ["Tasdiqlangan", "success", "Smena siz uchun band qilindi."],
  BLOCKED: ["Yopiq", "neutral", ""],
  REJECTED: ["Rad etildi", "danger", "Boshqa smena yoki to'yxona tanlang."],
  CANCELLED: ["Bekor qilindi", "neutral", ""],
};

let tab = "active";

export async function render(ctx) {
  const { view, nav } = ctx;
  view.innerHTML = String(html`
    <section class="anim-fade-up flex flex-col gap-gutter-md">
      <div>
        <h1 class="font-headline text-headline-lg text-light-on-surface">Bronlarim</h1>
        <p class="font-body text-body-sm text-light-outline">Band qilingan to'yxona va xizmatlar</p>
      </div>
      <div id="seg" class="seg grid grid-cols-2 gap-gutter-xs p-gutter-xs rounded-lg bg-light-surface-container border border-light-outline-variant">
        <div class="seg-indicator grad"></div>
        <button data-seg="active" class="py-gutter-sm rounded-md font-label text-label-lg text-center">Faol bronlar <span data-count="active"></span></button>
        <button data-seg="history" class="py-gutter-sm rounded-md font-label text-label-lg text-center">Tarix <span data-count="history"></span></button>
      </div>
    </section>
    <section id="list" class="flex flex-col gap-gutter-md">${skeletonCards(2, "h-40")}</section>
  `);
  const seg = view.querySelector("#seg");
  const list = view.querySelector("#list");
  let data = [];

  const paint = () => {
    seg.dataset.active = tab === "history" ? "1" : "0";
    seg.querySelectorAll("[data-seg]").forEach((b) => {
      const on = b.dataset.seg === tab;
      b.classList.toggle("text-light-on-primary", on);
      b.classList.toggle("text-light-outline", !on);
    });
    const today = todayIso();
    const isActive = (b) => (b.status === "REQUESTED" || b.status === "CONFIRMED") && b.date >= today;
    const active = data.filter(isActive).sort((a, b) => a.date.localeCompare(b.date));
    const history = data.filter((b) => !isActive(b)).sort((a, b) => b.date.localeCompare(a.date));
    seg.querySelector('[data-count="active"]').textContent = active.length ? `(${active.length})` : "";
    seg.querySelector('[data-count="history"]').textContent = history.length ? `(${history.length})` : "";
    const rows = tab === "active" ? active : history;
    list.innerHTML = rows.length
      ? String(html`${rows.map((b) => (b._service ? serviceBookingCard(b, formatDate) : card(b)))}`)
      : String(tab === "active"
        ? emptyState("event_available", "Faol bronlar yo'q", "Katalogdan to'yxona, kortej yoki dekoratsiyani tanlab band qiling.",
          html`<button id="go-catalog" class="pressable mt-gutter-sm px-gutter-lg py-gutter-sm rounded-md grad text-light-on-primary font-label text-label-lg">Katalogga o'tish</button>`)
        : emptyState("history", "Yakunlangan bronlar yo'q", "O'tgan marosimlaringiz tarixi shu yerda saqlanadi."));
    list.querySelector("#go-catalog")?.addEventListener("click", () => nav("catalog"));
    list.querySelectorAll("[data-detail]").forEach((b) => (b.onclick = () => {
      const row = data.find((x) => x.id === b.dataset.detail);
      if (row?._service) serviceBookingSheet(row, load, { confirmSheet, formatDate }); else detailSheet(row, load);
    }));
    stagger(list);
  };
  seg.querySelectorAll("[data-seg]").forEach((b) => (b.onclick = () => { if (tab !== b.dataset.seg) { tab = b.dataset.seg; paint(); } }));

  async function load() {
    try {
      const [v, sv] = await Promise.all([venues.myBookings(), services.myBookings().catch(() => [])]);
      data = [...(Array.isArray(v) ? v : v?.results || []), ...sv.map((x) => ({ ...x, _service: true }))];
      if (ctx.isActive()) paint();
    } catch (err) {
      list.innerHTML = String(errorState(err));
      list.querySelector("#retry-btn").onclick = () => { list.innerHTML = String(skeletonCards(2, "h-40")); load(); };
    }
  }
  paint();
  list.innerHTML = String(skeletonCards(2, "h-40"));
  load();
}

const code = (id) => `#MG-${String(id).replace(/-/g, "").slice(0, 4).toUpperCase()}`;

function card(b) {
  const [label, tone] = STATUS[b.status] || [b.status, "neutral"];
  return html`<article class="card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-md">
    <header class="flex items-start justify-between gap-gutter-sm">
      <div class="min-w-0">
        <h2 class="font-title text-title-md text-light-on-surface truncate">${b.venue?.name}</h2>
        <p class="font-body text-body-sm text-light-outline">${formatDate(b.date)} • ${hhmm(b.session?.starts_at)} • ${code(b.id)}</p>
      </div>
      ${badge(label, tone)}
    </header>
    <p class="font-body text-body-md text-light-on-surface-variant">${b.hall?.name}${b.guest_count ? ` (${b.guest_count} kishi)` : ""} • ${EVENT_TYPES[b.event_type] || b.event_type}</p>
    <footer class="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
      <span class="font-mono text-mono-sm text-light-on-surface tabular-nums">${b.quoted_price ? `Jami: ${formatMoneyShort(b.quoted_price)}` : "Narx kelishiladi"}</span>
      <button data-detail="${b.id}" class="pressable px-gutter-md py-gutter-xs rounded-md ${b.status === "CONFIRMED" ? "grad text-light-on-primary" : "bg-light-surface-container-high border border-light-outline-variant text-light-on-surface"} font-label text-label-lg">Batafsil</button>
    </footer>
  </article>`;
}

function detailSheet(b, reload) {
  if (!b) return;
  const [label, tone, hint] = STATUS[b.status] || [b.status, "neutral", ""];
  const steps = [
    ["send", "So'rov yuborildi", formatDateTime(b.created_at), true],
    [b.status === "REJECTED" ? "cancel" : "verified", b.status === "REJECTED" ? "Rad etildi" : "To'yxona tasdig'i", b.decided_at ? formatDateTime(b.decided_at) : "Kutilmoqda", Boolean(b.decided_at)],
    ["celebration", "Marosim kuni", formatDate(b.date), b.status === "CONFIRMED" && b.date < todayIso()],
  ];
  const canCancel = b.status === "REQUESTED" || (b.status === "CONFIRMED" && b.date >= todayIso());
  const s = sheet(b.venue?.name || "Bron", html`<div class="flex flex-col gap-gutter-lg">
    <div class="flex items-center justify-between">${badge(label, tone)}<span class="font-mono text-mono-sm text-light-outline">${code(b.id)}</span></div>
    ${hint ? html`<p class="font-body text-body-md text-light-on-surface-variant">${hint}</p>` : ""}
    <ol class="relative flex flex-col gap-gutter-lg pl-gutter-xl stagger">
      <span class="absolute left-[11px] top-2 bottom-2 w-0.5 bg-light-outline-variant"></span>
      ${steps.map(([ic, t, sub, done], i) => html`<li class="relative" style="--i:${i}">
        <span class="absolute -left-[24px] top-0 w-6 h-6 rounded-full flex items-center justify-center ${done ? "grad text-white" : "bg-light-surface-container-highest text-light-outline"}">${icon(ic, "text-[16px]", true)}</span>
        <p class="font-title text-title-sm">${t}</p><p class="font-body text-body-sm text-light-outline">${sub}</p>
      </li>`)}
    </ol>
    <div class="grid grid-cols-2 gap-gutter-sm">
      ${[["Zal", b.hall?.name], ["Smena", `${b.session?.name || ""} ${hhmm(b.session?.starts_at)}–${hhmm(b.session?.ends_at)}`], ["Mehmonlar", b.guest_count ? `${b.guest_count} kishi` : "—"], ["Narx", b.quoted_price ? formatMoney(b.quoted_price) : "Kelishiladi"]].map(([k, v]) => html`
        <div class="p-gutter-sm rounded-md bg-light-surface-container-low border border-light-outline-variant"><span class="font-label text-label-sm text-light-outline block">${k}</span><span class="font-body text-body-md">${v}</span></div>`)}
    </div>
    ${b.note ? html`<p class="font-body text-body-sm text-light-on-surface-variant p-gutter-sm rounded-md bg-light-surface-container-low">${b.note}</p>` : ""}
    <div class="grid ${canCancel ? "grid-cols-2" : "grid-cols-1"} gap-gutter-sm">
      ${b.venue?.phone_number ? html`<a href="tel:${b.venue.phone_number}" class="pressable py-gutter-md rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("call", "text-title-sm text-light-tertiary")} ${formatPhone(b.venue.phone_number)}</a>` : ""}
      ${canCancel ? html`<button id="cancel" class="pressable py-gutter-md rounded-md border border-light-error text-light-error font-label text-label-lg">Bronni bekor qilish</button>` : ""}
    </div>
  </div>`);
  s.el.querySelector("#cancel")?.addEventListener("click", async (e) => {
    if (!(await confirmSheet("Bekor qilinsinmi?", "Bu bron bekor qilinadi va smena boshqalarga bo'shatiladi.", "Bekor qilish", true))) return;
    const done = busy(e.target.closest("button"));
    try {
      await venues.cancel(b.id);
      s.close();
      toast("Bron bekor qilindi", "success");
      reload();
    } catch (err) { done(); toast(err.message, "error"); }
  });
}

