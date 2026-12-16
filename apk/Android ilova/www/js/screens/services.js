/** Xizmatlar: kortej, kelin-kuyov uyi dekoratsiyasi, tug'ilgan kun dekoratsiyasi вЂ” katalog, tafsilot va buyurtma. */
import { auth, services } from "../api.js";
import {
  addDaysIso, busy, emptyState, errorState, field, formatMoney, formatPhone, html, icon, img, mountCalendar, normalizePhone, raw, sheet,
  showFieldErrors, skeletonCards, stagger, toast, todayIso,
} from "../ui.js";
import { REGIONS } from "./catalog.js";

export const KINDS = {
  KORTEJ: { label: "Kortej", long: "To'y korteji", icon: "directions_car", hint: "Limuzin va eskort mashinalar" },
  HOME_DECOR: { label: "Uy bezagi", long: "Kelin-kuyov uyi dekoratsiyasi", icon: "home", hint: "Kelin salom, nikoh to'yi" },
  BIRTHDAY_DECOR: { label: "Tug'ilgan kun", long: "Tug'ilgan kun dekoratsiyasi", icon: "celebration", hint: "Sharlar, ism yozuvlari" },
};
export const FEATURES = {
  SIREN: ["Sirena", "campaign"],
  BEACON: ["Migalka", "emergency"],
  LOUDSPEAKER: ["Karnay", "volume_up"],
  SUNROOF: ["Lyuk", "wb_sunny"],
  CONVERTIBLE: ["Ochiq tom", "directions_car"],
  LED_LIGHTS: ["LED chiroqlar", "lightbulb"],
  FLAGS: ["Bayroqchalar", "flag"],
  CAMERA: ["Videoga olish", "videocam"],
};
export const SERVICE_EVENTS = {
  WEDDING: "Nikoh to'yi", ENGAGEMENT: "Fotiha / unashtiruv", KELIN_SALOM: "Kelin salom", BIRTHDAY: "Tug'ilgan kun",
  ANNIVERSARY: "Yubiley", OTHER: "Boshqa",
};
const MON = ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"];
const inputCls = "w-full px-gutter-md py-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md outline-none focus:border-brand-pink focus:ring-2 focus:ring-brand-pink/30";

export const featureChips = (features = []) => (features.length
  ? html`<div class="flex flex-wrap gap-1">${features.map((f) => html`<span class="inline-flex items-center gap-[2px] px-2 py-[2px] rounded-full bg-light-surface-container-high text-light-on-surface-variant text-[12px] font-label">${icon(FEATURES[f]?.[1] || "check", "text-[14px]")}${FEATURES[f]?.[0] || f}</span>`)}</div>`
  : "");

const serviceCard = (p, kind) => html`<article data-service="${p.id}" class="card pressable bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden">
  <div class="relative overflow-hidden">
    ${img(p.cover_image || p.images?.[0]?.image, p.name, "img-zoom w-full h-44 object-cover", 360)}
    <span class="absolute top-3 left-3 px-gutter-sm py-gutter-xs rounded-full bg-light-surface-container-lowest/95 border border-light-outline-variant font-label text-label-sm flex items-center gap-1">${icon(KINDS[kind]?.icon || "storefront", "text-[16px] text-brand-pink", true)}${(p.categories || [p.category]).map((c) => KINDS[c]?.label).filter(Boolean).join(" + ")}</span>
  </div>
  <div class="p-gutter-lg flex flex-col gap-gutter-sm">
    <div class="min-w-0">
      <h2 class="font-title text-title-md text-light-on-surface flex items-center gap-gutter-xs">${p.name} ${p.is_verified ? icon("verified", "text-body-md text-brand-verified", true) : ""}</h2>
      <p class="font-body text-body-sm text-light-outline">${[REGIONS[p.region], p.district].filter(Boolean).join(" вЂў ")}</p>
    </div>
    ${p.description ? html`<p class="font-body text-body-sm text-light-on-surface-variant line-clamp-2">${p.description}</p>` : ""}
    <footer class="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
      <span class="font-body text-body-sm text-light-outline">Narx</span>
      <span class="font-title text-title-sm text-brand-pink">${formatMoney(p.base_price)} dan</span>
    </footer>
  </div>
</article>`;

/** Katalogning "Xizmatlar" bo'limi: tur chiplari + ro'yxat (catalog.js ichida chiziladi). */
export async function renderList(container, { kind, q, region }, ctx) {
  container.innerHTML = String(skeletonCards(3, "h-72"));
  const data = await services.catalog({ category: kind, q, region });
  if (!ctx.isActive()) return;
  container.innerHTML = data.length
    ? String(html`${data.map((p) => serviceCard(p, kind))}`)
    : String(emptyState(KINDS[kind].icon, "Hozircha topilmadi", "Boshqa hudud yoki nom bilan qidirib ko'ring."));
  container.querySelectorAll("[data-service]").forEach((el) => (el.onclick = () => ctx.nav(`service/${el.dataset.service}/${kind}`)));
  stagger(container);
}

/* ------------------------------------------------------------------ detail */
export async function detail(ctx) {
  const { view, params, setTitle } = ctx;
  const [id, kindParam] = params;
  view.innerHTML = String(skeletonCards(3, "h-48"));
  let data, avail;
  const from = todayIso(), to = addDaysIso(from, 59);
  try {
    [data, avail] = await Promise.all([services.detail(id, kindParam || undefined), services.availability(id, from, to)]);
  } catch (err) {
    if (!ctx.isActive()) return;
    view.innerHTML = String(errorState(err));
    view.querySelector("#retry-btn").onclick = () => detail(ctx);
    return;
  }
  if (!ctx.isActive()) return;
  const p = data.provider;
  const kind = kindParam || p.category;
  setTitle(p.name);
  const cars = data.cars || [];
  const packages = data.packages || [];
  const photos = [p.cover_image, ...(p.images || []).map((x) => x.image)].filter(Boolean);
  const days = avail.days || {};
  // Kortej: mijoz mashinani o'zi tanlamaydi вЂ” nechta mashina va qanday imkoniyatlar kerakligini belgilaydi,
  // qaysi mashinalar chiqishini guruh hal qiladi. Bitta kortej kuniga bitta buyurtmaga band bo'ladi.
  const offered = [...new Set(cars.flatMap((c) => c.features || []))].filter((f) => FEATURES[f]);
  const sel = { date: "", pkg: "", need: cars.length ? 1 : 0, feats: new Set() };

  view.innerHTML = String(html`
    <section class="-mx-page-margin -mt-gutter-lg">
      <div class="flex overflow-x-auto snap-x snap-mandatory no-scrollbar">${photos.length
        ? photos.map((src) => html`<div class="snap-center shrink-0 w-full h-60">${img(src, p.name, "w-full h-full object-cover")}</div>`)
        : html`<div class="w-full h-48">${img(null, "", "w-full h-full")}</div>`}</div>
      ${photos.length > 1 ? html`<p class="text-center font-body text-[12px] text-light-outline pt-1">${icon("swipe", "text-[14px] align-[-2px]")} ${photos.length} ta rasm</p>` : ""}
    </section>
    <section class="anim-fade-up flex flex-col gap-gutter-sm">
      <div class="flex flex-wrap gap-gutter-xs">${(p.categories || [p.category]).map((c) => html`<span class="px-gutter-sm py-gutter-xs rounded-full bg-light-surface-container-high font-label text-label-sm flex items-center gap-1">${icon(KINDS[c].icon, "text-[16px] text-brand-pink", true)}${KINDS[c].long}</span>`)}</div>
      <h1 class="font-headline text-headline-lg">${p.name}</h1>
      <p class="font-body text-body-sm text-light-outline flex items-center gap-1">${icon("location_on", "text-[18px]")}${[REGIONS[p.region], p.district, p.address].filter(Boolean).join(", ")}</p>
      ${p.description ? html`<p class="font-body text-body-md text-light-on-surface-variant">${p.description}</p>` : ""}
      ${p.phone_number ? html`<a href="tel:${p.phone_number}" class="pressable self-start flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded-full bg-light-surface-container border border-light-outline-variant font-label text-label-lg">${icon("call", "text-title-sm text-light-tertiary", true)} ${formatPhone(p.phone_number)}</a>` : ""}
    </section>

    ${cars.length ? html`<section class="flex flex-col gap-gutter-md">
      <div><h2 class="font-title text-title-md">Kortej buyurtmasi</h2><p class="font-body text-body-sm text-light-outline">Nechta mashina va qanday imkoniyatlar kerakligini belgilang вЂ” qaysi mashinalar chiqishini guruh hal qiladi</p></div>
      <div class="flex items-center justify-between gap-gutter-md p-gutter-md rounded-lg bg-light-surface-container-lowest border border-light-outline-variant">
        <div><p class="font-title text-title-sm">Mashinalar soni</p><p class="font-body text-[12px] text-light-outline">Guruhda ${cars.length} ta mashina bor</p></div>
        <div class="flex items-center gap-gutter-sm">
          <button id="need-minus" type="button" aria-label="Kamaytirish" class="pressable w-10 h-10 rounded-full bg-light-surface-container border border-light-outline-variant flex items-center justify-center">${icon("remove", "text-title-md")}</button>
          <span id="need" class="font-headline text-headline-md tabular-nums w-8 text-center">1</span>
          <button id="need-plus" type="button" aria-label="Ko'paytirish" class="pressable w-10 h-10 rounded-full bg-light-surface-container border border-light-outline-variant flex items-center justify-center">${icon("add", "text-title-md")}</button>
        </div>
      </div>
      ${offered.length ? html`<div class="flex flex-col gap-gutter-xs">
        <p class="font-title text-title-sm">Kerakli imkoniyatlar</p>
        <div class="flex flex-wrap gap-gutter-xs">${offered.map((f) => html`<button type="button" data-feat="${f}" class="pressable px-gutter-md py-gutter-xs rounded-full border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-lg flex items-center gap-1">${icon(FEATURES[f][1], "text-[18px]")}${FEATURES[f][0]}</button>`)}</div>
      </div>` : ""}
      <details class="rounded-lg bg-light-surface-container-low border border-light-outline-variant">
        <summary class="pressable px-gutter-md py-gutter-sm font-label text-label-lg flex items-center gap-1">${icon("directions_car", "text-title-sm text-brand-pink")} Guruh mashinalari (${cars.length})</summary>
        <div class="flex flex-col gap-gutter-sm p-gutter-sm">${cars.map((c) => html`<div class="card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden flex">
          <div class="w-28 shrink-0 bg-light-surface-container">${img(c.image, `${c.brand} ${c.model}`, "w-full h-full object-cover min-h-[100px]", 112)}</div>
          <div class="p-gutter-md flex-1 min-w-0 flex flex-col gap-1">
            <p class="font-title text-title-sm">${c.brand} ${c.model}</p>
            <p class="font-body text-[12px] text-light-outline">${[c.color, c.year, c.seats ? `${c.seats} o'rin` : "", `kamida ${c.min_hours} soat`].filter(Boolean).join(" В· ")}</p>
            <p class="font-mono text-mono-sm text-brand-pink">${formatMoney(c.hourly_price)} / soat</p>
            ${featureChips(c.features)}
          </div>
        </div>`)}</div>
      </details>
    </section>` : ""}

    ${packages.length ? html`<section class="flex flex-col gap-gutter-sm">
      <div><h2 class="font-title text-title-md">Paketlar</h2><p class="font-body text-body-sm text-light-outline">${cars.length ? "Ixtiyoriy: tayyor to'plam" : "Bittasini tanlang"}</p></div>
      <div class="flex flex-col gap-gutter-md">${packages.map((x) => html`<button data-pkg="${x.id}" class="pkg pressable card text-left bg-light-surface-container-lowest border-2 border-light-outline-variant rounded-lg overflow-hidden flex">
        <div class="w-28 shrink-0 bg-light-surface-container">${img(x.image, x.name, "w-full h-full object-cover min-h-[110px]", 112)}</div>
        <div class="p-gutter-md flex-1 min-w-0 flex flex-col gap-1">
          <div class="flex items-start justify-between gap-gutter-xs"><p class="font-title text-title-sm">${x.name}</p><span class="tick hidden">${icon("check_circle", "text-brand-pink", true)}</span></div>
          ${x.description ? html`<p class="font-body text-[12px] text-light-outline">${x.description}</p>` : ""}
          <p class="font-mono text-mono-sm text-brand-pink">${formatMoney(x.price)}${x.price_unit === "HOURLY" ? " / soat" : ""}</p>
          ${x.includes?.length ? html`<ul class="font-body text-[12px] text-light-on-surface-variant">${x.includes.map((t) => html`<li class="flex items-center gap-1">${icon("check", "text-[14px] text-light-tertiary")}${t}</li>`)}</ul>` : ""}
        </div>
      </button>`)}</div>
    </section>` : ""}

    <section class="flex flex-col gap-gutter-sm">
      <div><h2 class="font-title text-title-md">Sana</h2><p class="font-body text-body-sm text-light-outline">Yaqin 60 kun ichida bo'sh kunlar</p></div>
      <div id="dates"></div>
    </section>
    <div class="h-20"></div>
    <div class="fixed left-0 right-0 bottom-0 z-30 safe-bottom bg-light-surface-container-lowest/95 backdrop-blur border-t border-light-outline-variant">
      <div class="max-w-md mx-auto px-page-margin py-gutter-md flex items-center gap-gutter-md">
        <div class="min-w-0 flex-1"><p id="sum-label" class="font-body text-[12px] text-light-outline">Tanlang: ${cars.length ? "mashinalar soni" : "paket"} va sana</p><p id="sum" class="font-title text-title-md truncate">${formatMoney(p.base_price)} dan</p></div>
        <button id="book" class="pressable px-gutter-lg py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg flex items-center gap-1">${icon("event_available", "text-title-sm")} Buyurtma</button>
      </div>
    </div>`);

  const mark = (el, on) => {
    el.classList.toggle("border-brand-pink", on);
    el.classList.toggle("border-light-outline-variant", !on);
    el.querySelector(".tick")?.classList.toggle("hidden", !on);
  };
  let quoteSeq = 0;
  const refresh = async () => {
    const needEl = view.querySelector("#need");
    if (needEl) needEl.textContent = String(sel.need);
    view.querySelector("#need-minus")?.toggleAttribute("disabled", sel.need <= 1);
    view.querySelector("#need-plus")?.toggleAttribute("disabled", sel.need >= cars.length);
    view.querySelectorAll("[data-feat]").forEach((el) => {
      const on = sel.feats.has(el.dataset.feat);
      el.classList.toggle("border-brand-pink", on); el.classList.toggle("text-brand-pink", on);
      el.classList.toggle("bg-light-surface-container-low", on); el.classList.toggle("border-light-outline-variant", !on);
    });
    view.querySelectorAll("[data-pkg]").forEach((el) => mark(el, el.dataset.pkg === sel.pkg));
    const label = view.querySelector("#sum-label");
    const sum = view.querySelector("#sum");
    if (!sel.pkg && !sel.need) { label.textContent = "Tanlang: paket va sana"; sum.textContent = `${formatMoney(p.base_price)} dan`; return; }
    const my = ++quoteSeq;
    try {
      const body = { package: sel.pkg || null };
      if (sel.need) Object.assign(body, { cars_needed: sel.need, required_features: [...sel.feats] });
      const q = await services.quote(p.id, body);
      if (my !== quoteSeq) return;
      label.textContent = `${sel.date ? new Date(`${sel.date}T00:00:00`).getDate() + "-" + MON[Number(sel.date.slice(5, 7)) - 1] + " В· " : ""}${sel.need ? `${sel.need} ta mashina В· ` : ""}${q.hours ? `${q.hours} soat В· ` : ""}taxminiy narx`;
      sum.textContent = formatMoney(q.price);
    } catch { /* narx ixtiyoriy */ }
  };
  view.querySelector("#need-minus")?.addEventListener("click", () => { sel.need = Math.max(1, sel.need - 1); refresh(); });
  view.querySelector("#need-plus")?.addEventListener("click", () => { sel.need = Math.min(cars.length, sel.need + 1); refresh(); });
  view.querySelectorAll("[data-feat]").forEach((el) => (el.onclick = () => {
    const k = el.dataset.feat;
    if (sel.feats.has(k)) sel.feats.delete(k); else sel.feats.add(k);
    refresh();
  }));
  view.querySelectorAll("[data-pkg]").forEach((el) => (el.onclick = () => { sel.pkg = sel.pkg === el.dataset.pkg ? "" : el.dataset.pkg; refresh(); }));
  mountCalendar(view.querySelector("#dates"), { days: Object.keys(days).sort(), isFree: (d) => days[d].remaining > 0, onSelect: (d) => { sel.date = d; refresh(); } });
  refresh();
  view.querySelector("#book").onclick = () => {
    if (!sel.pkg && !sel.need) { toast("Paket tanlang", "error"); return; }
    if (!sel.date) { toast("Sanani tanlang", "error"); view.querySelector("#dates").scrollIntoView({ behavior: "smooth", block: "center" }); return; }
    bookSheet(p, kind, sel, ctx);
  };
}

function bookSheet(p, kind, sel, ctx) {
  const me = auth.cachedMe?.() || null;
  const kortej = kind === "KORTEJ";
  const defaultEvent = kind === "BIRTHDAY_DECOR" ? "BIRTHDAY" : kind === "HOME_DECOR" ? "KELIN_SALOM" : "WEDDING";
  const s = sheet("Buyurtma berish", html`<form id="bk" class="flex flex-col gap-gutter-md" novalidate>
    <div class="rounded-md bg-light-surface-container-low p-gutter-md flex items-center gap-gutter-sm">
      ${icon(KINDS[kind]?.icon || "storefront", "text-brand-pink", true)}
      <div class="min-w-0"><p class="font-title text-title-sm truncate">${p.name}</p><p class="font-body text-body-sm text-light-outline">${sel.date}</p></div>
    </div>
    <label class="flex flex-col gap-gutter-xs">
      <span class="font-label text-label-sm text-light-outline">Marosim</span>
      <select id="b-type" class="${inputCls}">${Object.entries(SERVICE_EVENTS).map(([k, v]) => html`<option value="${k}" ${raw(k === defaultEvent ? "selected" : "")}>${v}</option>`)}</select>
    </label>
    <div class="grid grid-cols-2 gap-gutter-sm">
      ${field("b-time", "Boshlanish vaqti", 'type="time"')}
      ${kortej ? field("b-hours", "Necha soat", 'type="number" inputmode="numeric" min="1" max="24" placeholder="3"') : html`<span></span>`}
    </div>
    ${field("b-address", kortej ? "Qayerdan olib ketish" : "Manzil (qaysi uy)", 'placeholder="Mahalla, ko\'cha, uy"')}
    ${field("b-phone", "Bog'lanish uchun telefon", 'type="tel" inputmode="tel"', me?.phone_number || "+998 ")}
    <label class="flex flex-col gap-gutter-xs">
      <span class="font-label text-label-sm text-light-outline">Izoh</span>
      <textarea id="b-note" rows="3" class="${inputCls}" placeholder="${kind === "BIRTHDAY_DECOR" ? "Yozuv: В«Jannatim onamВ», ranglar: pushti va oq" : kortej ? "ZAGS dan to'yxonagacha, oq lentalar bilan" : "Ranglar, gullar, qo'shimcha istaklar"}"></textarea>
    </label>
    <button id="b-send" class="pressable w-full py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("send", "text-title-sm")} So'rov yuborish</button>
    <p class="font-body text-[12px] text-light-outline text-center">Xizmat egasi tasdiqlagach xabar olasiz. Hozircha to'lov olinmaydi.</p>
  </form>`);
  s.el.querySelector("#bk").onsubmit = async (e) => {
    e.preventDefault();
    const val = (id) => s.el.querySelector(`#${id}`)?.value.trim() || "";
    const phone = normalizePhone(val("b-phone"));
    const body = {
      provider: p.id, date: sel.date, event_type: val("b-type"), address: val("b-address"), note: val("b-note"),
      contact_phone: phone.length === 13 ? phone : "",
    };
    if (sel.pkg) body.package = sel.pkg;
    if (sel.need) Object.assign(body, { cars_needed: sel.need, required_features: [...sel.feats] });
    if (val("b-time")) body.start_time = val("b-time");
    if (val("b-hours")) body.hours = Number(val("b-hours"));
    const stop = busy(s.el.querySelector("#b-send"));
    try {
      await services.book(body);
      s.close();
      toast("So'rov yuborildi! Javobni Bronlarim bo'limida ko'rasiz.", "success");
      ctx.nav("bookings");
    } catch (err) {
      stop();
      const map = { contact_phone: "b-phone", hours: "b-hours", start_time: "b-time", address: "b-address", note: "b-note" };
      if (!showFieldErrors(s.el, err, map)) toast(err.status === 409 ? "Bu sana endi band. Boshqa kunni tanlang." : err.message, "error");
    }
  };
}

/* ---------------------------------------------------- my service bookings */
const SB_STATUS = {
  REQUESTED: ["Kutilmoqda", "warning", "Xizmat egasi so'rovingizni ko'rib chiqmoqda."],
  CONFIRMED: ["Tasdiqlangan", "success", "Xizmat siz uchun band qilindi."],
  REJECTED: ["Rad etildi", "danger", "Boshqa sana yoki xizmat tanlang."],
  CANCELLED: ["Bekor qilindi", "neutral", ""],
};
const what = (b) => [
  b.package?.name,
  b.cars_needed ? `${b.cars_needed} ta mashina` : "",
  (b.cars || []).map((c) => `${c.brand} ${c.model}`).join(", "),
].filter(Boolean).join(" В· ") || "Xizmat";
const wantedFeatures = (b) => [...new Set([...(b.required_features || []), ...(b.cars || []).flatMap((c) => c.features || [])])];
const statusBadge = (label, tone) => {
  const tones = { success: "text-light-tertiary", warning: "text-light-secondary", danger: "text-light-error", neutral: "text-light-outline" };
  return html`<span class="font-label text-label-sm px-gutter-sm py-gutter-xs rounded-full shrink-0 bg-light-surface-container-highest ${tones[tone] || tones.neutral}">${label}</span>`;
};

export function serviceBookingCard(b, formatDate) {
  const [label, tone] = SB_STATUS[b.status] || [b.status, "neutral"];
  return html`<article class="card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-md">
    <header class="flex items-start justify-between gap-gutter-sm">
      <div class="min-w-0 flex items-start gap-gutter-sm">
        <div class="w-10 h-10 rounded-full grad-br text-light-on-primary flex items-center justify-center shrink-0">${icon(KINDS[b.provider?.category]?.icon || "storefront", "text-title-md", true)}</div>
        <div class="min-w-0">
          <h2 class="font-title text-title-md text-light-on-surface truncate">${b.provider?.name}</h2>
          <p class="font-body text-body-sm text-light-outline">${formatDate(b.date)}${b.start_time ? ` вЂў ${String(b.start_time).slice(0, 5)}` : ""} вЂў ${KINDS[b.provider?.category]?.label || "Xizmat"}</p>
        </div>
      </div>
      ${statusBadge(label, tone)}
    </header>
    <p class="font-body text-body-md text-light-on-surface-variant">${what(b)} вЂў ${SERVICE_EVENTS[b.event_type] || ""}</p>
    ${wantedFeatures(b).length ? featureChips(wantedFeatures(b)) : ""}
    <footer class="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
      <span class="font-mono text-mono-sm text-light-on-surface tabular-nums">${b.quoted_price ? `Jami: ${formatMoney(b.quoted_price)}` : "Narx kelishiladi"}</span>
      <button data-detail="${b.id}" class="pressable px-gutter-md py-gutter-xs rounded-md ${b.status === "CONFIRMED" ? "grad text-light-on-primary" : "bg-light-surface-container-high border border-light-outline-variant text-light-on-surface"} font-label text-label-lg">Batafsil</button>
    </footer>
  </article>`;
}

export function serviceBookingSheet(b, reload, { confirmSheet, formatDate }) {
  const [label, tone, hint] = SB_STATUS[b.status] || [b.status, "neutral", ""];
  const canCancel = b.status === "REQUESTED" || (b.status === "CONFIRMED" && b.date >= todayIso());
  const rows = [
    ["Sana", `${formatDate(b.date)}${b.start_time ? `, ${String(b.start_time).slice(0, 5)}` : ""}`],
    ["Nima", what(b)],
    b.hours ? ["Davomiyligi", `${b.hours} soat`] : null,
    b.address ? ["Manzil", b.address] : null,
    ["Narx", b.quoted_price ? formatMoney(b.quoted_price) : "Kelishiladi"],
  ].filter(Boolean);
  const s = sheet(b.provider?.name || "Buyurtma", html`<div class="flex flex-col gap-gutter-lg">
    ${statusBadge(label, tone)}
    ${hint ? html`<p class="font-body text-body-md text-light-on-surface-variant">${hint}</p>` : ""}
    <div class="flex flex-col">${rows.map(([k, v]) => html`<div class="flex items-start justify-between gap-gutter-md py-gutter-sm border-b border-light-outline-variant"><span class="font-body text-body-sm text-light-outline shrink-0">${k}</span><span class="font-title text-title-sm text-right">${v}</span></div>`)}</div>
    ${b.required_features?.length ? html`<div class="flex flex-col gap-gutter-xs"><p class="font-label text-label-sm text-light-outline">Kerakli imkoniyatlar</p>${featureChips(b.required_features)}</div>` : ""}
    ${(b.cars || []).length ? html`<div class="flex flex-col gap-gutter-sm">${b.cars.map((c) => html`<div class="rounded-md bg-light-surface-container-low p-gutter-sm flex flex-col gap-1"><p class="font-title text-title-sm">${c.brand} ${c.model}${c.color ? ` В· ${c.color}` : ""}</p>${featureChips(c.features)}</div>`)}</div>` : ""}
    ${b.note ? html`<p class="font-body text-body-sm text-light-on-surface-variant p-gutter-sm rounded-md bg-light-surface-container-low">${b.note}</p>` : ""}
    <div class="grid ${canCancel && b.provider?.phone_number ? "grid-cols-2" : "grid-cols-1"} gap-gutter-sm">
      ${b.provider?.phone_number ? html`<a href="tel:${b.provider.phone_number}" class="pressable py-gutter-md rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("call", "text-title-sm text-light-tertiary")} Qo'ng'iroq</a>` : ""}
      ${canCancel ? html`<button id="cancel" class="pressable py-gutter-md rounded-md border border-light-error text-light-error font-label text-label-lg">Bekor qilish</button>` : ""}
    </div>
  </div>`);
  s.el.querySelector("#cancel")?.addEventListener("click", async (e) => {
    if (!(await confirmSheet("Bekor qilinsinmi?", "Buyurtma bekor qilinadi va xizmat egasiga xabar boradi.", "Bekor qilish", true))) return;
    const done = busy(e.target.closest("button"));
    try { await services.cancel(b.id); s.close(); toast("Buyurtma bekor qilindi", "success"); reload(); } catch (err) { done(); toast(err.message, "error"); }
  });
}
