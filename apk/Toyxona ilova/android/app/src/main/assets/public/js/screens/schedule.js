import { owner } from "../api.js";
import { badge, emptyState, errorState, html, icon, raw, skeletonCards, todayIso } from "../ui.js";
import { EVENT_TYPES, MONTHS, WEEKDAYS, bookingName, can, currentVenue, dayLabel, hourRange, monthRange } from "../venue.js";
import { openBooking } from "./requests.js";

/** Kalendar holati ekranlar orasida saqlanadi (orqaga qaytganda shu oy/zal ochiladi). */
const state = { year: null, month: null, hallId: null, day: null };

/** Bir smenaning shu kundagi holati: occupying yozuv, yoki so'rovlar ro'yxati, yoki bo'sh. */
function slotState(bookings, date, sessionId) {
  const rows = bookings.filter((b) => b.date === date && b.session.id === sessionId);
  const taken = rows.find((b) => b.status === "CONFIRMED" || b.status === "BLOCKED");
  if (taken) return { kind: taken.status, booking: taken, requests: [] };
  const requests = rows.filter((b) => b.status === "REQUESTED");
  return requests.length ? { kind: "REQUESTED", requests } : { kind: "FREE", requests: [] };
}

const DOT = { CONFIRMED: "bg-light-tertiary", REQUESTED: "bg-brand-orange", BLOCKED: "bg-light-outline", FREE: "bg-light-outline-variant" };

/** Mijoz yozish ekraniga oldindan tanlangan sana/zal/smenani uzatadi. */
export function prefillEntry(data) {
  try { sessionStorage.setItem("mg_entry_prefill", JSON.stringify(data)); } catch { /* */ }
}

export async function render(ctx) {
  const { view, nav } = ctx;
  const now = new Date();
  if (state.year === null) { state.year = now.getFullYear(); state.month = now.getMonth(); }
  view.innerHTML = String(skeletonCards(2, "h-72"));

  let venue, cal;
  try {
    venue = await currentVenue();
    const [from, to] = monthRange(state.year, state.month);
    cal = await owner.calendar(venue.id, from, to);
  } catch (err) {
    if (!ctx.isActive()) return;
    view.innerHTML = String(errorState(err));
    view.querySelector("#retry-btn").onclick = () => render(ctx);
    return;
  }
  if (!ctx.isActive()) return;

  const halls = cal.halls.filter((h) => h.is_active);
  if (!halls.length) {
    view.innerHTML = String(emptyState("meeting_room", "Faol zal yo'q", "Jadval yuritish uchun avval zal qo'shing.",
      html`<button id="go" class="pressable mt-gutter-sm px-gutter-lg py-gutter-sm rounded-md grad text-light-on-primary font-label text-label-lg">Zallar</button>`));
    view.querySelector("#go").onclick = () => nav("halls");
    return;
  }
  if (!halls.some((h) => h.id === state.hallId)) state.hallId = halls[0].id;
  const today = todayIso();
  const [from, to] = monthRange(state.year, state.month);
  if (!state.day || state.day < from || state.day > to) state.day = today >= from && today <= to ? today : from;

  const draw = () => {
    const hall = halls.find((h) => h.id === state.hallId);
    const sessions = hall.sessions.filter((s) => s.is_active);
    const bookings = cal.bookings.filter((b) => b.hall.id === hall.id);
    const first = new Date(state.year, state.month, 1);
    const lead = (first.getDay() + 6) % 7;
    const days = Number(to.slice(8));
    const pad = (n) => String(n).padStart(2, "0");
    const iso = (d) => `${state.year}-${pad(state.month + 1)}-${pad(d)}`;

    const cells = [];
    for (let i = 0; i < lead; i++) cells.push(html`<div></div>`);
    for (let d = 1; d <= days; d++) {
      const date = iso(d);
      const states = sessions.map((s) => slotState(bookings, date, s.id).kind);
      const full = states.length && states.every((k) => k === "CONFIRMED" || k === "BLOCKED");
      const sel = date === state.day;
      cells.push(html`<button data-day="${date}" class="pressable aspect-square rounded-md flex flex-col items-center justify-center gap-[3px] border ${sel ? "grad text-light-on-primary border-transparent" : date === today ? "border-brand-pink bg-light-surface-container-lowest" : full ? "bg-light-surface-container-high border-light-outline-variant" : "bg-light-surface-container-lowest border-light-outline-variant"} ${date < today && !sel ? "opacity-50" : ""}">
        <span class="font-title text-title-sm leading-none">${d}</span>
        <span class="flex gap-[2px]">${states.map((k) => raw(`<span class="w-[5px] h-[5px] rounded-full ${sel ? "bg-white" : DOT[k]}${sel && k === "FREE" ? " opacity-40" : ""}"></span>`))}</span>
      </button>`);
    }

    const daySlots = sessions.map((s) => ({ s, st: slotState(bookings, state.day, s.id) }));
    const manage = can(venue, "MANAGE_BOOKINGS") || can(venue, "MANAGE_SCHEDULE");

    view.innerHTML = String(html`
      <div class="flex flex-col gap-gutter-xs">
        <h1 class="font-headline text-headline-lg">Bandlik jadvali</h1>
        <p class="font-body text-body-sm text-light-outline">Har bir zal alohida yuritiladi</p>
      </div>
      <div class="flex gap-gutter-sm overflow-x-auto no-scrollbar -mx-page-margin px-page-margin">${halls.map((h) => html`
        <button data-hall="${h.id}" class="pressable shrink-0 px-gutter-md py-gutter-xs rounded-full border font-label text-label-lg ${h.id === hall.id ? "bg-light-on-surface text-light-surface border-light-on-surface" : "bg-light-surface-container-lowest border-light-outline-variant"}">${h.name} · ${h.capacity}</button>`)}
      </div>
      <section class="anim-fade-in bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-sm">
        <div class="flex items-center justify-between">
          <button id="prev" aria-label="Oldingi oy" class="pressable w-9 h-9 rounded-full bg-light-surface-container border border-light-outline-variant flex items-center justify-center">${icon("chevron_left")}</button>
          <span class="font-headline text-headline-md">${MONTHS[state.month]} ${state.year}</span>
          <button id="next" aria-label="Keyingi oy" class="pressable w-9 h-9 rounded-full bg-light-surface-container border border-light-outline-variant flex items-center justify-center">${icon("chevron_right")}</button>
        </div>
        <div class="grid grid-cols-7 gap-1 text-center font-label text-label-sm text-light-outline">${WEEKDAYS.map((w) => html`<span>${w}</span>`)}</div>
        <div class="grid grid-cols-7 gap-1">${cells}</div>
        <div class="flex flex-wrap gap-gutter-md font-body text-[12px] text-light-outline pt-gutter-xs">
          ${[["CONFIRMED", "Band"], ["REQUESTED", "So'rov"], ["BLOCKED", "Yopiq"], ["FREE", "Bo'sh"]].map(([k, l]) => html`<span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full ${DOT[k]}"></span>${l}</span>`)}
        </div>
      </section>
      <section class="flex flex-col gap-gutter-sm">
        <div class="flex items-center justify-between">
          <span class="font-title text-title-md">${dayLabel(state.day)}</span>
          <span class="font-body text-body-sm text-light-outline">${sessions.length} smena</span>
        </div>
        ${sessions.length
          ? html`<div id="slots" class="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg divide-y divide-light-outline-variant overflow-hidden">${daySlots.map(({ s, st }) => html`
            <button data-slot="${s.id}" class="pressable w-full text-left p-gutter-md flex items-center gap-gutter-md">
              <div class="w-16 shrink-0"><p class="font-mono text-mono-sm">${hourRange(s)}</p><p class="font-body text-[12px] text-light-outline">${s.name}</p></div>
              <div class="min-w-0 flex-1">
                <p class="font-title text-title-sm truncate">${st.kind === "FREE" ? "Bo'sh" : st.kind === "REQUESTED" ? `${st.requests.length} ta so'rov kutmoqda` : st.kind === "BLOCKED" ? bookingName(st.booking) : `${EVENT_TYPES[st.booking.event_type] || "Tadbir"} · ${bookingName(st.booking)}`}</p>
                ${st.booking?.guest_count ? html`<p class="font-body text-body-sm text-light-outline">${st.booking.guest_count} mehmon</p>` : ""}
              </div>
              ${st.kind === "FREE" ? (manage && state.day >= today ? icon("add_circle", "text-brand-pink") : badge("Bo'sh", "neutral"))
                : st.kind === "REQUESTED" ? badge("Ko'rish", "warning")
                : st.kind === "BLOCKED" ? badge("Yopiq", "neutral") : badge("Band", "success")}
            </button>`)}</div>`
          : emptyState("schedule", "Smena yo'q", "Bu zalda faol smena yo'q. Zallar bo'limidan smena qo'shing.")}
      </section>`);

    view.querySelectorAll("[data-hall]").forEach((b) => (b.onclick = () => { state.hallId = b.dataset.hall; draw(); }));
    view.querySelectorAll("[data-day]").forEach((b) => (b.onclick = () => { state.day = b.dataset.day; draw(); }));
    const shift = (n) => {
      const d = new Date(state.year, state.month + n, 1);
      state.year = d.getFullYear(); state.month = d.getMonth(); state.day = null;
      render(ctx);
    };
    view.querySelector("#prev").onclick = () => shift(-1);
    view.querySelector("#next").onclick = () => shift(1);
    view.querySelectorAll("[data-slot]").forEach((el) => (el.onclick = () => {
      const { s, st } = daySlots.find((x) => x.s.id === el.dataset.slot);
      if (st.kind === "FREE") {
        if (!manage || state.day < today) return;
        prefillEntry({ date: state.day, hall: hall.id, session: s.id });
        nav("entry");
      } else if (st.kind === "REQUESTED") {
        if (st.requests.length === 1) openBooking(venue, st.requests[0], st.requests, () => render(ctx));
        else nav("requests");
      } else {
        openBooking(venue, st.booking, [], () => render(ctx));
      }
    }));
  };
  draw();
}
