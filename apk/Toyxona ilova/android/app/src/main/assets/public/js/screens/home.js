import { owner } from "../api.js";
import { setRequestCount } from "../app.js";
import { countUp, emptyState, errorState, html, icon, skeletonCards, stagger, todayIso, badge } from "../ui.js";
import { EVENT_TYPES, MONTHS, STATUS, bookingName, currentVenue, dayLabel, hhmm, monthRange, weekRange } from "../venue.js";
import { openBooking } from "./requests.js";

/** Tasdiqlangan yozuv narxi: so'rovdagi narx, bo'lmasa zalning narxi. */
export function bookingPrice(b, venue) {
  if (b.quoted_price) return Number(b.quoted_price);
  const hall = (venue.halls || []).find((h) => h.id === b.hall.id);
  return Number(hall?.effective_base_price || venue.base_price || 0);
}

function millions(n) {
  if (n >= 1e9) return [+(n / 1e9).toFixed(1), "mlrd"];
  if (n >= 1e6) return [Math.round(n / 1e6), "mln"];
  if (n >= 1e3) return [Math.round(n / 1e3), "ming"];
  return [Math.round(n), ""];
}

export async function render(ctx) {
  const { view, nav } = ctx;
  view.innerHTML = String(skeletonCards(3, "h-36"));
  try {
    const venue = await currentVenue();
    const today = todayIso();
    const now = new Date();
    const [from, to] = monthRange(now.getFullYear(), now.getMonth());
    const [wFrom, wTo] = weekRange();
    const [cal, pending, week] = await Promise.all([
      owner.calendar(venue.id, from, to),
      owner.bookings(venue.id, { status: "REQUESTED", from: today }),
      owner.bookings(venue.id, { status: "CONFIRMED", from: wFrom, to: wTo }),
    ]);
    if (!ctx.isActive()) return;

    const confirmed = cal.bookings.filter((b) => b.status === "CONFIRMED");
    const occupied = cal.bookings.filter((b) => b.status === "CONFIRMED" || b.status === "BLOCKED").length;
    const days = Number(to.slice(8));
    const slots = cal.halls.filter((h) => h.is_active).reduce((n, h) => n + h.sessions.filter((s) => s.is_active).length, 0) * days;
    const pct = slots ? Math.round((occupied / slots) * 100) : 0;
    const revenue = confirmed.reduce((n, b) => n + bookingPrice(b, venue), 0);
    const [rev, unit] = millions(revenue);
    const newToday = pending.filter((b) => String(b.created_at).slice(0, 10) === today).length;
    const todays = cal.bookings
      .filter((b) => b.date === today)
      .sort((a, b) => a.session.starts_at.localeCompare(b.session.starts_at));
    setRequestCount(pending.length);

    view.innerHTML = String(html`
      <section class="anim-scale-in hero-grad relative overflow-hidden rounded-xl p-gutter-lg text-light-on-primary flex flex-col gap-gutter-sm">
        <div class="flex items-center justify-between">
          <span class="font-body text-body-sm opacity-90">${MONTHS[now.getMonth()]} daromadi (tasdiqlangan)</span>
          ${icon("payments", "opacity-80")}
        </div>
        <div class="font-headline text-display-lg leading-none"><span id="rev">0</span> <span class="text-headline-md">${unit} so'm</span></div>
        <div class="flex items-center justify-between font-body text-body-sm opacity-90 mt-gutter-xs">
          <span>Bandlik: ${occupied} / ${slots} smena</span><span>${pct}%</span>
        </div>
        <div class="h-1.5 rounded-full bg-white/25 overflow-hidden"><div id="bar" class="h-full rounded-full bg-white transition-all duration-1000" style="width:0"></div></div>
      </section>

      <section class="grid grid-cols-2 gap-gutter-sm">
        <button data-go="requests" class="card pressable anim-fade-up text-left bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-xs">
          <span class="flex items-center gap-gutter-xs font-body text-body-sm text-light-outline">${icon("move_to_inbox", "text-title-sm text-brand-orange")} Yangi so'rovlar</span>
          <span id="c-req" class="font-headline text-headline-lg">0</span>
          <span class="font-label text-label-sm ${newToday ? "text-brand-pink" : "text-light-outline"}">${newToday ? `${newToday} tasi bugun keldi` : "Bugun yangi yo'q"}</span>
        </button>
        <button data-go="schedule" class="card pressable anim-fade-up text-left bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-xs" style="animation-delay:.05s">
          <span class="flex items-center gap-gutter-xs font-body text-body-sm text-light-outline">${icon("event_available", "text-title-sm text-light-tertiary")} Bu hafta</span>
          <span id="c-week" class="font-headline text-headline-lg">0</span>
          <span class="font-label text-label-sm text-light-tertiary">tasdiqlangan tadbir</span>
        </button>
      </section>

      <section class="flex flex-col gap-gutter-sm">
        <div class="flex items-center justify-between">
          <span class="font-label text-label-sm text-light-outline">BUGUN · ${dayLabel(today).toUpperCase()}</span>
          <button data-go="schedule" class="font-label text-label-sm text-brand-pink">Jadval</button>
        </div>
        <div id="today">
          ${todays.length
            ? html`<div class="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg divide-y divide-light-outline-variant overflow-hidden">${todays.map((b) => {
                const [label, tone] = STATUS[b.status] || [b.status, "neutral"];
                return html`<button data-b="${b.id}" class="pressable w-full text-left p-gutter-md flex items-center gap-gutter-md">
                  <div class="w-14 shrink-0"><p class="font-mono text-mono-sm">${hhmm(b.session.starts_at)}</p><p class="font-body text-[12px] text-light-outline">${b.session.name}</p></div>
                  <div class="w-1 self-stretch rounded-full ${b.status === "CONFIRMED" ? "bg-light-tertiary" : b.status === "REQUESTED" ? "bg-brand-orange" : "bg-light-outline-variant"}"></div>
                  <div class="min-w-0 flex-1"><p class="font-title text-title-sm truncate">${b.status === "BLOCKED" ? "Smena yopiq" : EVENT_TYPES[b.event_type] || "Tadbir"}</p><p class="font-body text-body-sm text-light-outline truncate">${bookingName(b)} · ${b.hall.name}</p></div>
                  ${badge(label, tone)}
                </button>`;
              })}</div>`
            : emptyState("event_busy", "Bugun tadbir yo'q", "Bugungi smenalar bo'sh. Mijoz yozsangiz, shu yerda ko'rinadi.")}
        </div>
      </section>

      <section class="grid grid-cols-2 gap-gutter-sm">
        <button data-go="entry" class="pressable py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("add", "text-title-sm")} Mijoz yozish</button>
        <button data-go="entry/block" class="pressable py-gutter-md rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("block", "text-title-sm")} Slotni yopish</button>
      </section>
    `);
    countUp(view.querySelector("#rev"), rev);
    countUp(view.querySelector("#c-req"), pending.length);
    countUp(view.querySelector("#c-week"), week.length);
    requestAnimationFrame(() => { const bar = view.querySelector("#bar"); if (bar) bar.style.width = `${Math.min(pct, 100)}%`; });
    stagger(view.querySelector("#today > div"));
    view.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => nav(b.dataset.go)));
    view.querySelectorAll("[data-b]").forEach((el) => (el.onclick = () => {
      const b = todays.find((x) => x.id === el.dataset.b);
      openBooking(venue, b, [], () => render(ctx));
    }));
  } catch (err) {
    if (!ctx.isActive()) return;
    view.innerHTML = String(errorState(err));
    view.querySelector("#retry-btn").onclick = () => render(ctx);
  }
}
