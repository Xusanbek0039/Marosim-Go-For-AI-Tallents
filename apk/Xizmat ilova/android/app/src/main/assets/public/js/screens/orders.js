import { provider as api } from "../api.js";
import { setRequestCount } from "../app.js";
import {
  badge, busy, confirmSheet, emptyState, errorState, field, formatDateTime, formatMoney, formatPhone, html, icon, initials,
  normalizePhone, raw, sheet, showFieldErrors, skeletonRows, stagger, toast, todayIso,
} from "../ui.js";
import {
  EVENT_TYPES, FEATURES, STATUS, bookingName, bookingPhone, bookingWhat, bookingWhen, can, currentProvider, isKortej, shortDay,
} from "../provider.js";

const FILTERS = [
  { key: "REQUESTED", label: "Yangi" },
  { key: "CONFIRMED", label: "Tasdiqlangan" },
  { key: "REJECTED", label: "Rad etilgan" },
  { key: "CANCELLED", label: "Bekor" },
];
let filter = "REQUESTED";
const inputCls = "w-full px-gutter-md py-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md outline-none focus:border-brand-pink focus:ring-2 focus:ring-brand-pink/30";

export const featureChips = (features = [], small = true) => (features.length
  ? html`<div class="flex flex-wrap gap-1">${features.map((f) => html`<span class="inline-flex items-center gap-[2px] px-2 py-[2px] rounded-full bg-light-surface-container-high text-light-on-surface-variant ${small ? "text-[11px]" : "text-label-sm"} font-label">${icon(FEATURES[f]?.[1] || "check", "text-[14px]")}${FEATURES[f]?.[0] || f}</span>`)}</div>`
  : "");

export function orderCard(b, manage) {
  const name = bookingName(b);
  const isNew = Date.now() - new Date(b.created_at).getTime() < 24 * 3600 * 1000;
  const [label, tone] = STATUS[b.status] || [b.status, "neutral"];
  const when = bookingWhen(b);
  return html`<article class="card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-sm">
    <button data-open="${b.id}" class="pressable text-left flex items-center gap-gutter-md">
      <div class="w-11 h-11 rounded-full grad-br text-light-on-primary flex items-center justify-center shrink-0 font-title text-title-sm">${b.status === "BLOCKED" ? icon("block", "text-title-md") : initials(...name.split(" "))}</div>
      <div class="min-w-0 flex-1">
        <p class="font-title text-title-sm truncate">${name}</p>
        <p class="font-body text-body-sm text-light-outline truncate">${b.status === "BLOCKED" ? "Kun yopiq" : EVENT_TYPES[b.event_type] || "Tadbir"}${b.source === "PROVIDER" ? " · o'zimiz yozgan" : ""}</p>
      </div>
      ${b.status === "REQUESTED" && isNew ? badge("Yangi", "warning") : badge(label, tone)}
    </button>
    <div class="flex flex-wrap gap-x-gutter-md gap-y-1 bg-light-surface-container-low rounded-md px-gutter-sm py-gutter-xs font-body text-body-sm">
      <span class="flex items-center gap-1">${icon("calendar_today", "text-[16px] text-light-outline")}${shortDay(b.date)}</span>
      ${when ? html`<span class="flex items-center gap-1">${icon("schedule", "text-[16px] text-light-outline")}${when}</span>` : ""}
      ${b.address ? html`<span class="flex items-center gap-1 min-w-0">${icon("location_on", "text-[16px] text-light-outline")}<span class="truncate">${b.address}</span></span>` : ""}
    </div>
    ${b.status !== "BLOCKED" ? html`<div class="flex items-start justify-between gap-gutter-sm">
      <p class="font-body text-body-sm min-w-0">${bookingWhat(b)}</p>
      ${b.quoted_price ? html`<span class="font-mono text-mono-sm shrink-0">${formatMoney(b.quoted_price)}</span>` : ""}
    </div>` : ""}
    ${b.status === "REQUESTED" && manage ? html`<div class="grid grid-cols-2 gap-gutter-sm">
      <button data-reject="${b.id}" class="pressable py-gutter-sm rounded-md bg-light-surface-container-high border border-light-outline-variant text-light-error font-label text-label-lg flex items-center justify-center gap-1">${icon("close", "text-title-sm")} Rad etish</button>
      <button data-confirm="${b.id}" class="pressable py-gutter-sm rounded-md bg-light-tertiary text-white font-label text-label-lg flex items-center justify-center gap-1">${icon("check", "text-title-sm")} Qabul qilish</button>
    </div>` : ""}
  </article>`;
}

/** Ro'yxatdagi kartalarga ochish / qabul / rad tugmalarini ulaydi. */
export function bindCards(root, p, items, reload) {
  const byId = (id) => items.find((x) => x.id === id);
  root.querySelectorAll("[data-open]").forEach((el) => (el.onclick = () => openOrder(p, byId(el.dataset.open), reload)));
  root.querySelectorAll("[data-confirm]").forEach((el) => (el.onclick = () => decide(p, byId(el.dataset.confirm), "confirm", reload, el)));
  root.querySelectorAll("[data-reject]").forEach((el) => (el.onclick = () => decide(p, byId(el.dataset.reject), "reject", reload, el)));
}

export async function render(ctx) {
  const { view } = ctx;
  view.innerHTML = String(html`
    <div class="flex items-end justify-between gap-gutter-sm">
      <div class="flex flex-col gap-gutter-xs">
        <h1 class="font-headline text-headline-lg">Buyurtmalar</h1>
        <p class="font-body text-body-sm text-light-outline">Mijozlar ilovadan yuborgan so'rovlar</p>
      </div>
      <button id="add" class="hidden pressable w-11 h-11 rounded-full grad text-light-on-primary items-center justify-center shadow-lg" aria-label="Mijoz yozish">${icon("add", "text-title-lg")}</button>
    </div>
    <div id="chips" class="flex gap-gutter-sm overflow-x-auto no-scrollbar -mx-page-margin px-page-margin"></div>
    <div id="list">${skeletonRows(4)}</div>`);
  const chips = view.querySelector("#chips");
  const list = view.querySelector("#list");
  let p, pending = [];
  const drawChips = () => {
    chips.innerHTML = String(html`${FILTERS.map((f) => html`<button data-f="${f.key}" class="pressable shrink-0 px-gutter-md py-gutter-xs rounded-full border font-label text-label-lg ${f.key === filter ? "bg-light-on-surface text-light-surface border-light-on-surface" : "bg-light-surface-container-lowest border-light-outline-variant"}">${f.label}${f.key === "REQUESTED" && pending.length ? ` · ${pending.length}` : ""}</button>`)}`);
    chips.querySelectorAll("[data-f]").forEach((b) => (b.onclick = () => { filter = b.dataset.f; drawChips(); load(); }));
  };
  const load = async () => {
    list.innerHTML = String(skeletonRows(4));
    try {
      p = p || (await currentProvider());
      const [pend, rows] = await Promise.all([
        api.bookings(p.id, { status: "REQUESTED", from: todayIso() }),
        filter === "REQUESTED" ? null : api.bookings(p.id, { status: filter }),
      ]);
      if (!ctx.isActive()) return;
      pending = pend;
      setRequestCount(pend.length);
      drawChips();
      const add = view.querySelector("#add");
      if (can(p, "MANAGE_BOOKINGS")) { add.classList.remove("hidden"); add.classList.add("inline-flex"); add.onclick = () => openEntry(p, {}, load); }
      const items = rows ? [...rows].reverse() : pend;
      const manage = can(p, "MANAGE_BOOKINGS");
      list.innerHTML = items.length
        ? String(html`<div class="flex flex-col gap-gutter-md">${items.map((b) => orderCard(b, manage))}</div>`)
        : String(emptyState("inbox", filter === "REQUESTED" ? "Yangi buyurtma yo'q" : "Ro'yxat bo'sh",
          filter === "REQUESTED" ? "Mijoz MarosimGo ilovasidan buyurtma bersa, shu yerda ko'rinadi va butun jamoaga xabar boradi." : "Bu holatdagi buyurtmalar hali yo'q."));
      stagger(list.firstElementChild);
      bindCards(list, p, items, load);
    } catch (err) {
      if (!ctx.isActive()) return;
      list.innerHTML = String(errorState(err));
      list.querySelector("#retry-btn").onclick = load;
    }
  };
  drawChips();
  load();
}

/** Qabul / rad / bekor qilish — tasdiq so'rab. true qaytaradi, agar bajarilgan bo'lsa. */
export async function decide(p, b, action, done, btn) {
  const texts = {
    confirm: ["Buyurtmani qabul qilasizmi?", `${shortDay(b.date)} — ${bookingWhat(b)}. Mijozga tasdiq xabari boradi.`, "Qabul qilish", false],
    reject: ["Buyurtmani rad etasizmi?", "Mijozga buyurtma rad etilgani haqida xabar boradi.", "Rad etish", true],
    cancel: [b.status === "BLOCKED" ? "Kunni ochasizmi?" : "Buyurtmani bekor qilasizmi?", "Kun yana bo'sh bo'ladi va mijozlar uni band qila oladi.", b.status === "BLOCKED" ? "Ochish" : "Bekor qilish", true],
  };
  const [title, text, ok, danger] = texts[action];
  if (!(await confirmSheet(title, text, ok, danger))) return false;
  const stop = busy(btn);
  try {
    await api[action](p.id, b.id);
    toast(action === "confirm" ? "Qabul qilindi — kun band" : action === "reject" ? "Buyurtma rad etildi" : "Bekor qilindi", "success");
    done?.();
    return true;
  } catch (err) {
    stop();
    toast(err.status === 409 ? "Bu kunga joy qolmagan yoki mashina band." : err.message, "error");
    return false;
  }
}

/** Buyurtma tafsiloti (bottom sheet): kontakt, nima so'ralgan, izohlar va amallar. */
export function openOrder(p, b, onChange) {
  if (!b) return;
  const name = bookingName(b);
  const phone = bookingPhone(b);
  const manage = can(p, "MANAGE_BOOKINGS");
  const editable = b.status === "BLOCKED" ? can(p, "MANAGE_SCHEDULE") : manage;
  const [label, tone] = STATUS[b.status] || [b.status, "neutral"];
  const row = (k, v, mono = false) => html`<div class="flex items-center justify-between gap-gutter-md py-gutter-sm border-b border-light-outline-variant">
    <span class="font-body text-body-sm text-light-outline shrink-0">${k}</span><span class="${mono ? "font-mono text-mono-sm" : "font-title text-title-sm"} text-right">${v}</span></div>`;

  const s = sheet(b.status === "BLOCKED" ? "Yopiq kun" : "Buyurtma", html`<div class="flex flex-col gap-gutter-md">
    ${b.status !== "BLOCKED" ? html`<div class="flex items-center gap-gutter-md">
      <div class="w-12 h-12 rounded-full grad-br text-light-on-primary flex items-center justify-center shrink-0 font-title text-title-md">${initials(...name.split(" "))}</div>
      <div class="min-w-0 flex-1"><p class="font-headline text-headline-md truncate">${name}</p><p class="font-body text-body-sm text-light-outline">${formatPhone(phone)}</p></div>
      ${phone ? html`<a href="tel:${phone}" aria-label="Qo'ng'iroq" class="pressable w-11 h-11 rounded-full bg-light-surface-container border border-light-outline-variant flex items-center justify-center">${icon("call", "text-title-md text-light-tertiary", true)}</a>` : ""}
    </div>` : ""}
    <div>
      ${row("Holat", badge(label, tone))}
      ${b.status !== "BLOCKED" ? row("Marosim", EVENT_TYPES[b.event_type] || "—") : ""}
      ${row("Sana", shortDay(b.date))}
      ${bookingWhen(b) ? row("Vaqt", bookingWhen(b)) : ""}
      ${b.address ? row("Manzil", b.address) : ""}
      ${b.package ? row("Paket", b.package.name) : ""}
      ${b.cars_needed ? row("Kerakli mashinalar", `${b.cars_needed} ta`) : ""}
      ${b.quoted_price ? row(b.cars_needed && !b.cars?.length ? "Taxminiy narx" : "Narx", formatMoney(b.quoted_price), true) : ""}
      ${row("Manba", b.source === "USER" ? "Ilova orqali buyurtma" : "O'zimiz yozganmiz")}
      ${row("Yaratilgan", formatDateTime(b.created_at))}
    </div>
    ${b.required_features?.length ? html`<div class="flex flex-col gap-gutter-xs">
      <p class="font-label text-label-sm text-light-outline">MIJOZGA KERAKLI IMKONIYATLAR</p>
      ${featureChips(b.required_features, false)}
    </div>` : ""}
    ${b.cars?.length ? html`<div class="flex flex-col gap-gutter-sm">
      <p class="font-label text-label-sm text-light-outline">MASHINALAR</p>
      ${b.cars.map((c) => html`<div class="rounded-md bg-light-surface-container-low p-gutter-sm flex flex-col gap-1">
        <p class="font-title text-title-sm flex items-center gap-1">${icon("directions_car", "text-[18px] text-brand-pink")} ${c.brand} ${c.model}${c.color ? html`<span class="font-body text-body-sm text-light-outline"> · ${c.color}</span>` : ""}</p>
        ${featureChips(c.features)}
      </div>`)}
    </div>` : ""}
    ${b.note ? html`<div class="bg-light-surface-container-low rounded-md p-gutter-md"><p class="font-label text-label-sm text-light-outline mb-1">MIJOZ IZOHI</p><p class="font-body text-body-md whitespace-pre-wrap">${b.note}</p></div>` : ""}
    <label class="flex flex-col gap-gutter-xs">
      <span class="font-label text-label-sm text-light-outline">${b.status === "BLOCKED" ? "Sabab / izoh" : "Ichki izoh (mijozga ko'rinmaydi)"}</span>
      <div class="flex gap-gutter-sm">
        <input id="pnote" value="${b.provider_note || ""}" ${raw(editable ? "" : "disabled")} placeholder="Masalan: Avans olindi, 3 ta mashina" class="flex-1 min-w-0 px-gutter-md py-gutter-sm rounded-md bg-light-surface-container-lowest border border-light-outline-variant font-body text-body-md outline-none focus:border-brand-pink" />
        ${editable ? html`<button id="save-note" class="pressable px-gutter-md rounded-md bg-light-surface-container-high border border-light-outline-variant">${icon("save", "text-title-md")}</button>` : ""}
      </div>
    </label>
    ${b.status === "REQUESTED" && manage ? html`<div class="grid grid-cols-2 gap-gutter-sm">
      <button id="reject" class="pressable py-gutter-md rounded-md bg-light-surface-container-high border border-light-outline-variant text-light-error font-label text-label-lg">Rad etish</button>
      <button id="confirm" class="pressable py-gutter-md rounded-md bg-light-tertiary text-white font-label text-label-lg flex items-center justify-center gap-1">${icon("check_circle", "text-title-sm")} Qabul qilish</button>
    </div>` : ""}
    ${(b.status === "CONFIRMED" || b.status === "BLOCKED") && editable ? html`<button id="cancel" class="pressable w-full py-gutter-md rounded-md bg-light-surface-container-high border border-light-outline-variant text-light-error font-label text-label-lg">${b.status === "BLOCKED" ? "Kunni ochish" : "Buyurtmani bekor qilish"}</button>` : ""}
  </div>`);

  s.el.querySelector("#save-note")?.addEventListener("click", async (e) => {
    const stop = busy(e.currentTarget);
    try {
      await api.updateEntry(p.id, b.id, { provider_note: s.el.querySelector("#pnote").value.trim() });
      toast("Izoh saqlandi", "success");
      stop();
      onChange?.();
    } catch (err) { stop(); toast(err.message, "error"); }
  });
  for (const action of ["confirm", "reject", "cancel"]) {
    s.el.querySelector(`#${action}`)?.addEventListener("click", async (e) => {
      if (await decide(p, b, action, null, e.currentTarget)) { s.close(); onChange?.(); }
    });
  }
}

/** Qo'lda yozuv: o'z mijozi (CONFIRMED) yoki kunni yopish (BLOCKED). */
export async function openEntry(p, { date = todayIso(), blocked = false } = {}, onDone) {
  const kortej = isKortej(p);
  let cars = [], packages = [];
  try {
    [cars, packages] = await Promise.all([kortej ? api.cars(p.id) : [], api.packages(p.id)]);
  } catch { /* ro'yxatsiz ham yozish mumkin */ }
  cars = cars.filter((c) => c.is_active);
  packages = packages.filter((x) => x.is_active);
  const picked = new Set();
  const s = sheet(blocked ? "Kunni yopish" : "Mijoz yozish", html`<form id="entry" class="flex flex-col gap-gutter-md" novalidate>
    ${field("e-date", "Sana", `type="date" min="${todayIso()}"`, date)}
    ${blocked ? field("e-note", "Sabab (ixtiyoriy)", 'placeholder="Dam olish kuni"') : html`
      <div class="grid grid-cols-2 gap-gutter-sm">
        ${field("e-name", "Mijoz ismi", 'placeholder="Aziza"')}
        ${field("e-phone", "Telefon", 'type="tel" inputmode="tel"', "+998 ")}
      </div>
      <label class="flex flex-col gap-gutter-xs">
        <span class="font-label text-label-sm text-light-outline">Marosim</span>
        <select id="e-type" class="${inputCls}">${Object.entries(EVENT_TYPES).map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select>
      </label>
      ${packages.length ? html`<label class="flex flex-col gap-gutter-xs">
        <span class="font-label text-label-sm text-light-outline">Paket</span>
        <select id="e-package" class="${inputCls}"><option value="">— Paketsiz —</option>${packages.map((x) => html`<option value="${x.id}">${x.name} · ${formatMoney(x.price)}</option>`)}</select>
      </label>` : ""}
      ${cars.length ? html`<div class="flex flex-col gap-gutter-xs">
        <span class="font-label text-label-sm text-light-outline">Mashinalar</span>
        <div class="flex flex-wrap gap-gutter-xs">${cars.map((c) => html`<button type="button" data-car="${c.id}" class="car-chip pressable px-gutter-md py-gutter-xs rounded-full border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-lg">${c.brand} ${c.model}</button>`)}</div>
      </div>` : ""}
      <div class="grid grid-cols-2 gap-gutter-sm">
        ${field("e-time", "Boshlanish", 'type="time"')}
        ${field("e-hours", "Soat", 'type="number" inputmode="numeric" min="1" max="24" placeholder="3"')}
      </div>
      ${field("e-address", "Manzil", 'placeholder="Mahalla, ko\'cha, uy"')}
      ${field("e-note", "Ichki izoh", 'placeholder="Avans olindi"')}`}
    <button id="e-save" class="pressable w-full py-gutter-md rounded-md ${blocked ? "bg-light-on-surface text-light-surface" : "grad text-light-on-primary"} font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon(blocked ? "block" : "check", "text-title-sm")} ${blocked ? "Kunni yopish" : "Saqlash"}</button>
  </form>`);
  s.el.querySelectorAll("[data-car]").forEach((b) => (b.onclick = () => {
    const id = b.dataset.car;
    if (picked.has(id)) picked.delete(id); else picked.add(id);
    const on = picked.has(id);
    b.classList.toggle("border-brand-pink", on);
    b.classList.toggle("bg-light-surface-container-low", on);
    b.classList.toggle("text-brand-pink", on);
  }));
  const form = s.el.querySelector("#entry");
  form.onsubmit = async (e) => {
    e.preventDefault();
    const val = (id) => s.el.querySelector(`#${id}`)?.value.trim() || "";
    const body = { date: val("e-date"), status: blocked ? "BLOCKED" : "CONFIRMED", provider_note: val("e-note") };
    if (!blocked) {
      const phone = normalizePhone(val("e-phone"));
      Object.assign(body, {
        contact_name: val("e-name"),
        contact_phone: phone.length === 13 ? phone : "",
        event_type: val("e-type"),
        address: val("e-address"),
      });
      if (val("e-package")) body.package = val("e-package");
      if (picked.size) body.cars = [...picked];
      if (val("e-time")) body.start_time = val("e-time");
      if (val("e-hours")) body.hours = Number(val("e-hours"));
    }
    const stop = busy(s.el.querySelector("#e-save"));
    try {
      await api.createEntry(p.id, body);
      toast(blocked ? "Kun yopildi" : "Yozildi — kun band", "success");
      s.close();
      onDone?.();
    } catch (err) {
      stop();
      const map = { date: "e-date", contact_name: "e-name", contact_phone: "e-phone", hours: "e-hours", start_time: "e-time", address: "e-address" };
      if (!showFieldErrors(s.el, err, map)) toast(err.status === 409 ? "Bu kunga joy qolmagan yoki mashina band." : err.message, "error");
    }
  };
}
