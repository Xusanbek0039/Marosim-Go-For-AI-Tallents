import { owner } from "../api.js";
import { setRequestCount } from "../app.js";
import {
  badge, busy, confirmSheet, emptyState, errorState, formatDateTime, formatMoney, formatPhone, html, icon, initials,
  raw, sheet, skeletonRows, stagger, toast, todayIso,
} from "../ui.js";
import { EVENT_TYPES, STATUS, bookingName, bookingPhone, can, currentVenue, hourRange, shortDay } from "../venue.js";

const FILTERS = [
  { key: "REQUESTED", label: "Kutilmoqda" },
  { key: "CONFIRMED", label: "Tasdiqlangan" },
  { key: "REJECTED", label: "Rad etilgan" },
  { key: "CANCELLED", label: "Bekor" },
];
let filter = "REQUESTED";

const sameSlot = (a, b) => a.id !== b.id && a.date === b.date && a.session.id === b.session.id;

function card(b, pending, manage) {
  const name = bookingName(b);
  const rivals = pending.filter((x) => sameSlot(x, b)).length;
  const isNew = Date.now() - new Date(b.created_at).getTime() < 24 * 3600 * 1000;
  const [label, tone] = STATUS[b.status] || [b.status, "neutral"];
  return html`<article class="card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-sm">
    <button data-open="${b.id}" class="pressable text-left flex items-center gap-gutter-md">
      <div class="w-11 h-11 rounded-full grad-br text-light-on-primary flex items-center justify-center shrink-0 font-title text-title-sm">${initials(...name.split(" "))}</div>
      <div class="min-w-0 flex-1">
        <p class="font-title text-title-sm truncate">${name}</p>
        <p class="font-body text-body-sm text-light-outline truncate">${EVENT_TYPES[b.event_type] || "Tadbir"}${b.guest_count ? ` · ${b.guest_count} mehmon` : ""}</p>
      </div>
      ${b.status === "REQUESTED"
        ? rivals ? badge(raw(`${icon("warning", "text-[14px] align-[-2px]")} Raqobat`), "danger") : isNew ? badge("Yangi", "warning") : ""
        : badge(label, tone)}
    </button>
    <div class="flex flex-wrap gap-gutter-sm bg-light-surface-container-low rounded-md px-gutter-sm py-gutter-xs font-body text-body-sm">
      <span class="flex items-center gap-1">${icon("calendar_today", "text-[16px] text-light-outline")}${shortDay(b.date)}</span>
      <span class="flex items-center gap-1">${icon("schedule", "text-[16px] text-light-outline")}${b.session.name} ${hourRange(b.session)}</span>
      <span class="flex items-center gap-1">${icon("meeting_room", "text-[16px] text-light-outline")}${b.hall.name}</span>
    </div>
    ${rivals && b.status === "REQUESTED" ? html`<p class="font-body text-body-sm text-light-error">Shu smenaga yana ${rivals} ta so'rov bor — bittasini tasdiqlasangiz, qolganlari avtomatik rad etiladi.</p>` : ""}
    ${b.quoted_price ? html`<div class="flex items-center justify-between"><span class="font-body text-body-sm text-light-outline">Narx (so'rov vaqtidagi)</span><span class="font-mono text-mono-sm">${formatMoney(b.quoted_price)}</span></div>` : ""}
    ${b.status === "REQUESTED" && manage ? html`<div class="grid grid-cols-2 gap-gutter-sm">
      <button data-reject="${b.id}" class="pressable py-gutter-sm rounded-md bg-light-surface-container-high border border-light-outline-variant text-light-error font-label text-label-lg flex items-center justify-center gap-1">${icon("close", "text-title-sm")} Rad etish</button>
      <button data-confirm="${b.id}" class="pressable py-gutter-sm rounded-md bg-light-tertiary text-white font-label text-label-lg flex items-center justify-center gap-1">${icon("check", "text-title-sm")} Tasdiqlash</button>
    </div>` : ""}
  </article>`;
}

export async function render(ctx) {
  const { view } = ctx;
  view.innerHTML = String(html`
    <div class="flex flex-col gap-gutter-xs">
      <h1 class="font-headline text-headline-lg">Bron so'rovlari</h1>
      <p class="font-body text-body-sm text-light-outline">Bir smenaga bir nechta so'rov kelishi mumkin</p>
    </div>
    <div id="chips" class="flex gap-gutter-sm overflow-x-auto no-scrollbar -mx-page-margin px-page-margin"></div>
    <div id="list">${skeletonRows(4)}</div>`);
  const chips = view.querySelector("#chips");
  const list = view.querySelector("#list");

  let venue, pending = [];
  const drawChips = () => {
    chips.innerHTML = String(html`${FILTERS.map((f) => html`<button data-f="${f.key}" class="pressable shrink-0 px-gutter-md py-gutter-xs rounded-full border font-label text-label-lg ${f.key === filter ? "bg-light-on-surface text-light-surface border-light-on-surface" : "bg-light-surface-container-lowest border-light-outline-variant"}">${f.label}${f.key === "REQUESTED" && pending.length ? ` · ${pending.length}` : ""}</button>`)}`);
    chips.querySelectorAll("[data-f]").forEach((b) => (b.onclick = () => { filter = b.dataset.f; drawChips(); load(); }));
  };

  const load = async () => {
    list.innerHTML = String(skeletonRows(4));
    try {
      venue = venue || (await currentVenue());
      const today = todayIso();
      const [p, rows] = await Promise.all([
        owner.bookings(venue.id, { status: "REQUESTED", from: today }),
        filter === "REQUESTED" ? null : owner.bookings(venue.id, { status: filter }),
      ]);
      if (!ctx.isActive()) return;
      pending = p;
      setRequestCount(p.length);
      drawChips();
      // Tasdiqlangan/rad etilganlar: eng yangisi tepada.
      const items = rows ? [...rows].reverse() : p;
      const manage = can(venue, "MANAGE_BOOKINGS");
      list.innerHTML = items.length
        ? String(html`<div class="flex flex-col gap-gutter-md">${items.map((b) => card(b, pending, manage))}</div>`)
        : String(emptyState("inbox", filter === "REQUESTED" ? "Yangi so'rov yo'q" : "Ro'yxat bo'sh",
          filter === "REQUESTED" ? "Mijozlar katalogdan bron so'rasa, shu yerda ko'rinadi." : "Bu holatdagi yozuvlar hali yo'q."));
      stagger(list.firstElementChild);
      const byId = (id) => items.find((x) => x.id === id);
      list.querySelectorAll("[data-open]").forEach((el) => (el.onclick = () => openBooking(venue, byId(el.dataset.open), pending, load)));
      list.querySelectorAll("[data-confirm]").forEach((el) => (el.onclick = () => decide(venue, byId(el.dataset.confirm), "confirm", pending, load, el)));
      list.querySelectorAll("[data-reject]").forEach((el) => (el.onclick = () => decide(venue, byId(el.dataset.reject), "reject", pending, load, el)));
    } catch (err) {
      if (!ctx.isActive()) return;
      list.innerHTML = String(errorState(err));
      list.querySelector("#retry-btn").onclick = load;
    }
  };
  drawChips();
  load();
}

/** Tasdiqlash / rad etish / bekor qilish — tasdiq so'rab. true qaytaradi, agar bajarilgan bo'lsa. */
async function decide(venue, b, action, pending, done, btn) {
  const rivals = pending.filter((x) => sameSlot(x, b)).length;
  const texts = {
    confirm: ["So'rovni tasdiqlaysizmi?", `${shortDay(b.date)}, ${b.session.name} smenasi (${b.hall.name}) band bo'ladi.${rivals ? ` Shu smenadagi yana ${rivals} ta so'rov avtomatik rad etiladi.` : ""}`, "Tasdiqlash", false],
    reject: ["So'rovni rad etasizmi?", "Mijozga so'rov rad etilgani haqida xabar boradi.", "Rad etish", true],
    cancel: [b.status === "BLOCKED" ? "Smenani ochasizmi?" : "Bronni bekor qilasizmi?", "Smena yana bo'sh bo'ladi va mijozlar uni band qila oladi.", b.status === "BLOCKED" ? "Ochish" : "Bekor qilish", true],
  };
  const [title, text, ok, danger] = texts[action];
  if (!(await confirmSheet(title, text, ok, danger))) return false;
  const stop = busy(btn);
  try {
    await owner[action](venue.id, b.id);
    toast(action === "confirm" ? "Tasdiqlandi — smena band" : action === "reject" ? "So'rov rad etildi" : "Bekor qilindi", "success");
    done?.();
    return true;
  } catch (err) {
    stop();
    toast(err.status === 409 ? "Bu smena allaqachon band." : err.message, "error");
    return false;
  }
}

/** Yozuv tafsiloti (bottom sheet): kontakt, izohlar, ichki izoh va amallar. */
export function openBooking(venue, b, pending = [], onChange) {
  if (!b) return;
  const name = bookingName(b);
  const phone = bookingPhone(b);
  const manageBookings = can(venue, "MANAGE_BOOKINGS");
  const editable = b.status === "BLOCKED" ? can(venue, "MANAGE_SCHEDULE") : manageBookings;
  const [label, tone] = STATUS[b.status] || [b.status, "neutral"];
  const row = (k, v, mono = false) => html`<div class="flex items-center justify-between gap-gutter-md py-gutter-sm border-b border-light-outline-variant">
    <span class="font-body text-body-sm text-light-outline">${k}</span><span class="${mono ? "font-mono text-mono-sm" : "font-title text-title-sm"} text-right">${v}</span></div>`;

  const s = sheet(b.status === "BLOCKED" ? "Yopiq smena" : "Tafsilot", html`<div class="flex flex-col gap-gutter-md">
    ${b.status !== "BLOCKED" ? html`<div class="flex items-center gap-gutter-md">
      <div class="w-12 h-12 rounded-full grad-br text-light-on-primary flex items-center justify-center shrink-0 font-title text-title-md">${initials(...name.split(" "))}</div>
      <div class="min-w-0 flex-1"><p class="font-headline text-headline-md truncate">${name}</p><p class="font-body text-body-sm text-light-outline">${formatPhone(phone)}</p></div>
      ${phone ? html`<a href="tel:${phone}" aria-label="Qo'ng'iroq" class="pressable w-11 h-11 rounded-full bg-light-surface-container border border-light-outline-variant flex items-center justify-center">${icon("call", "text-title-md text-light-tertiary", true)}</a>` : ""}
    </div>` : ""}
    <div>
      ${row("Holat", badge(label, tone))}
      ${b.status !== "BLOCKED" ? row("Marosim turi", EVENT_TYPES[b.event_type] || "—") : ""}
      ${row("Sana va smena", `${shortDay(b.date)} · ${hourRange(b.session)}`)}
      ${row("Zal", b.hall.name)}
      ${b.guest_count ? row("Mehmonlar soni", b.guest_count) : ""}
      ${b.quoted_price ? row("Narx", formatMoney(b.quoted_price), true) : ""}
      ${row("Manba", b.source === "USER" ? "Ilova orqali so'rov" : "To'yxona yozgan")}
      ${row("Yaratilgan", formatDateTime(b.created_at))}
    </div>
    ${b.note ? html`<div class="bg-light-surface-container-low rounded-md p-gutter-md"><p class="font-label text-label-sm text-light-outline mb-1">MIJOZ IZOHI</p><p class="font-body text-body-md whitespace-pre-wrap">${b.note}</p></div>` : ""}
    <label class="flex flex-col gap-gutter-xs">
      <span class="font-label text-label-sm text-light-outline">${b.status === "BLOCKED" ? "Sabab / izoh" : "Ichki izoh (mijozga ko'rinmaydi)"}</span>
      <div class="flex gap-gutter-sm">
        <input id="vnote" value="${b.venue_note || ""}" ${raw(editable ? "" : "disabled")} placeholder="Masalan: Avans 30% — 9-dekabrgacha" class="flex-1 min-w-0 px-gutter-md py-gutter-sm rounded-md bg-light-surface-container-lowest border border-light-outline-variant font-body text-body-md outline-none focus:border-brand-pink" />
        ${editable ? html`<button id="save-note" class="pressable px-gutter-md rounded-md bg-light-surface-container-high border border-light-outline-variant">${icon("save", "text-title-md")}</button>` : ""}
      </div>
    </label>
    ${b.status === "REQUESTED" && manageBookings ? html`<div class="grid grid-cols-2 gap-gutter-sm">
      <button id="reject" class="pressable py-gutter-md rounded-md bg-light-surface-container-high border border-light-outline-variant text-light-error font-label text-label-lg">Rad etish</button>
      <button id="confirm" class="pressable py-gutter-md rounded-md bg-light-tertiary text-white font-label text-label-lg flex items-center justify-center gap-1">${icon("check_circle", "text-title-sm")} Tasdiqlash</button>
    </div>` : ""}
    ${(b.status === "CONFIRMED" || b.status === "BLOCKED") && editable ? html`<button id="cancel" class="pressable w-full py-gutter-md rounded-md bg-light-surface-container-high border border-light-outline-variant text-light-error font-label text-label-lg">${b.status === "BLOCKED" ? "Smenani ochish" : "Bronni bekor qilish"}</button>` : ""}
  </div>`);

  const after = () => { s.close(); onChange?.(); };
  s.el.querySelector("#save-note")?.addEventListener("click", async (e) => {
    const stop = busy(e.currentTarget);
    try {
      await owner.updateEntry(venue.id, b.id, { venue_note: s.el.querySelector("#vnote").value.trim() });
      toast("Izoh saqlandi", "success");
      stop();
      onChange?.();
    } catch (err) { stop(); toast(err.message, "error"); }
  });
  for (const action of ["confirm", "reject", "cancel"]) {
    s.el.querySelector(`#${action}`)?.addEventListener("click", async (e) => {
      if (await decide(venue, b, action, pending, null, e.currentTarget)) after();
    });
  }
}
