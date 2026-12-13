import { provider as api } from "../api.js";
import { setRequestCount } from "../app.js";
import { countUp, emptyState, errorState, html, icon, skeletonCards, stagger, toast, todayIso } from "../ui.js";
import { MONTHS, PUBLICATION, can, currentProvider, dayLabel, isKortej, isOwner, monthRange } from "../provider.js";
import { bindCards, openEntry, orderCard } from "./orders.js";

function millions(n) {
  if (n >= 1e9) return [+(n / 1e9).toFixed(1), "mlrd"];
  if (n >= 1e6) return [+(n / 1e6).toFixed(1), "mln"];
  if (n >= 1e3) return [Math.round(n / 1e3), "ming"];
  return [Math.round(n), ""];
}

/** Guruh ID kartasi: a'zolar shu raqam bilan qo'shilish so'rovini yuboradi. */
export function teamIdCard(p, pendingJoins = 0) {
  const code = p.join_code || "——————";
  return html`<button data-go="team" class="card pressable anim-fade-up text-left bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-md flex items-center gap-gutter-md">
    <div class="w-11 h-11 rounded-full bg-light-surface-container flex items-center justify-center shrink-0">${icon("groups", "text-brand-pink", true)}</div>
    <div class="min-w-0 flex-1">
      <p class="font-body text-body-sm text-light-outline">Guruh ID raqami</p>
      <p class="font-mono text-headline-md tracking-[6px]">${code}</p>
    </div>
    ${pendingJoins ? html`<span class="px-gutter-sm py-gutter-xs rounded-full bg-brand-pink text-white font-label text-label-sm">${pendingJoins} so'rov</span>` : icon("chevron_right", "text-light-outline")}
  </button>`;
}

export async function render(ctx) {
  const { view, nav } = ctx;
  view.innerHTML = String(skeletonCards(3, "h-36"));
  try {
    const p = await currentProvider();
    const today = todayIso();
    const now = new Date();
    const [from, to] = monthRange(now.getFullYear(), now.getMonth());
    const owner = isOwner(p);
    const [cal, pending, upcoming, joins] = await Promise.all([
      api.calendar(p.id, from, to),
      api.bookings(p.id, { status: "REQUESTED", from: today }),
      api.bookings(p.id, { status: "CONFIRMED", from: today }),
      owner ? api.joinRequests(p.id).catch(() => []) : [],
    ]);
    if (!ctx.isActive()) return;

    const confirmed = cal.bookings.filter((b) => b.status === "CONFIRMED");
    const revenue = confirmed.reduce((n, b) => n + Number(b.quoted_price || 0), 0);
    const [rev, unit] = millions(revenue);
    const busyDays = new Set(cal.bookings.filter((b) => b.status !== "REQUESTED").map((b) => b.date)).size;
    const days = Number(to.slice(8));
    const pct = Math.round((busyDays / days) * 100);
    const next = upcoming.slice(0, 3);
    setRequestCount(pending.length);
    const [pubLabel, , pubText] = PUBLICATION[p.publication_status] || ["", "", ""];
    const manage = can(p, "MANAGE_BOOKINGS");

    view.innerHTML = String(html`
      <section class="anim-scale-in hero-grad relative overflow-hidden rounded-xl p-gutter-lg text-light-on-primary flex flex-col gap-gutter-sm">
        <div class="flex items-center justify-between">
          <span class="font-body text-body-sm opacity-90">${MONTHS[now.getMonth()]} daromadi (tasdiqlangan)</span>
          ${icon(isKortej(p) ? "directions_car" : "celebration", "opacity-80")}
        </div>
        <div class="font-headline text-display-lg leading-none"><span id="rev">0</span> <span class="text-headline-md">${unit} so'm</span></div>
        <div class="flex items-center justify-between font-body text-body-sm opacity-90 mt-gutter-xs">
          <span>Band kunlar: ${busyDays} / ${days}</span><span>${confirmed.length} ta buyurtma</span>
        </div>
        <div class="h-1.5 rounded-full bg-white/25 overflow-hidden"><div id="bar" class="h-full rounded-full bg-white transition-all duration-1000" style="width:0"></div></div>
      </section>

      ${p.publication_status !== "APPROVED" ? html`<div class="anim-fade-up flex items-start gap-gutter-sm rounded-lg p-gutter-md bg-light-surface-container-low border border-light-outline-variant">
        ${icon("hourglass_top", "text-brand-orange")}
        <div><p class="font-title text-title-sm">${pubLabel}</p><p class="font-body text-body-sm text-light-outline">${pubText}</p></div>
      </div>` : ""}

      <section class="grid grid-cols-2 gap-gutter-sm">
        <button data-go="orders" class="card pressable anim-fade-up text-left bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-xs">
          <span class="flex items-center gap-gutter-xs font-body text-body-sm text-light-outline">${icon("move_to_inbox", "text-title-sm text-brand-orange")} Yangi so'rovlar</span>
          <span id="c-req" class="font-headline text-headline-lg">0</span>
          <span class="font-label text-label-sm ${pending.length ? "text-brand-pink" : "text-light-outline"}">${pending.length ? "javob kutmoqda" : "hammasi ko'rilgan"}</span>
        </button>
        <button data-go="calendar" class="card pressable anim-fade-up text-left bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-xs" style="animation-delay:.05s">
          <span class="flex items-center gap-gutter-xs font-body text-body-sm text-light-outline">${icon("event_available", "text-title-sm text-light-tertiary")} Oldinda</span>
          <span id="c-up" class="font-headline text-headline-lg">0</span>
          <span class="font-label text-label-sm text-light-tertiary">tasdiqlangan tadbir</span>
        </button>
      </section>

      ${isKortej(p) || owner ? teamIdCard(p, joins.length) : ""}

      ${pending.length ? html`<section class="flex flex-col gap-gutter-sm">
        <div class="flex items-center justify-between">
          <span class="font-label text-label-sm text-light-outline">JAVOB KUTAYOTGAN BUYURTMALAR</span>
          <button data-go="orders" class="font-label text-label-sm text-brand-pink">Barchasi</button>
        </div>
        <div id="pending" class="flex flex-col gap-gutter-md">${pending.slice(0, 2).map((b) => orderCard(b, manage))}</div>
      </section>` : ""}

      <section class="flex flex-col gap-gutter-sm">
        <div class="flex items-center justify-between">
          <span class="font-label text-label-sm text-light-outline">YAQIN TADBIRLAR · ${dayLabel(today).toUpperCase()}</span>
          <button data-go="calendar" class="font-label text-label-sm text-brand-pink">Kalendar</button>
        </div>
        <div id="next">${next.length
          ? html`<div class="flex flex-col gap-gutter-md">${next.map((b) => orderCard(b, manage))}</div>`
          : emptyState("event_busy", "Yaqin tadbir yo'q", "Qabul qilingan buyurtmalar shu yerda chiqadi.")}</div>
      </section>

      ${can(p, "MANAGE_BOOKINGS") ? html`<section class="grid grid-cols-2 gap-gutter-sm">
        <button id="entry" class="pressable py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("add", "text-title-sm")} Mijoz yozish</button>
        <button id="block" class="pressable py-gutter-md rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("block", "text-title-sm")} Kunni yopish</button>
      </section>` : ""}
    `);
    countUp(view.querySelector("#rev"), rev);
    countUp(view.querySelector("#c-req"), pending.length);
    countUp(view.querySelector("#c-up"), upcoming.length);
    requestAnimationFrame(() => { const bar = view.querySelector("#bar"); if (bar) bar.style.width = `${Math.min(pct, 100)}%`; });
    stagger(view.querySelector("#next > div"));
    view.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => nav(b.dataset.go)));
    const reload = () => render(ctx);
    bindCards(view, p, [...pending, ...next], reload);
    view.querySelector("#entry")?.addEventListener("click", () => openEntry(p, {}, reload));
    view.querySelector("#block")?.addEventListener("click", () => openEntry(p, { blocked: true }, reload));
    if (joins.length && ctx.isActive()) toast(`${joins.length} kishi guruhga qo'shilmoqchi`, "info");
  } catch (err) {
    if (!ctx.isActive()) return;
    view.innerHTML = String(errorState(err));
    view.querySelector("#retry-btn").onclick = () => render(ctx);
  }
}
