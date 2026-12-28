import { auth, studios, venues } from "../api.js";
import {
  addDaysIso, busy, emptyState, errorState, field, formatDate, formatMoney, formatMoneyShort, formatPhone, hhmm, html,
  icon, img, mountCalendar, normalizePhone, raw, sheet, showFieldErrors, skeletonCards, stagger, toast, todayIso,
} from "../ui.js";
import { KINDS, renderList as renderServices } from "./services.js";

export const REGIONS = {
  TASHKENT_CITY: "Toshkent shahri", TASHKENT: "Toshkent viloyati", SAMARKAND: "Samarqand", BUKHARA: "Buxoro",
  ANDIJAN: "Andijon", FERGANA: "Farg'ona", NAMANGAN: "Namangan", KASHKADARYA: "Qashqadaryo", SURKHANDARYA: "Surxondaryo",
  KHOREZM: "Xorazm", NAVOI: "Navoiy", JIZZAKH: "Jizzax", SIRDARYO: "Sirdaryo", KARAKALPAKSTAN: "Qoraqalpog'iston",
};
export const EVENT_TYPES = {
  WEDDING: "Nikoh to'yi", NAHOR: "Nahorgi osh", ENGAGEMENT: "Fotiha", SUNNAT: "Sunnat to'yi", BESHIK: "Beshik to'yi",
  BIRTHDAY: "Tug'ilgan kun", ANNIVERSARY: "Yubiley", CORPORATE: "Korporativ", OTHER: "Boshqa",
};

const rating = (stats) =>
  stats && stats.rating_avg ? html`<span class="font-mono text-mono-sm text-brand-gold tabular-nums shrink-0">${Number(stats.rating_avg).toFixed(1)} ★</span>` : "";
// Zal narxi mehmonlar soniga qarab: FIXED — "400 kishiga 13 mln" → 13 mln ÷ 400 × mehmonlar;
// PER_GUEST — ijara + kishi boshiga × max(mehmonlar, min_guests).
const isPerGuest = (h) => h.pricing_mode === "PER_GUEST" && h.price_per_guest;
const hallGuests = (h) => (h.min_guests > 0 ? `${h.min_guests}–${h.capacity} kishi` : `${h.capacity} kishi`);
const hallPriceShort = (h) => {
  if (isPerGuest(h)) return `${formatMoneyShort(h.price_per_guest)} / kishi${Number(h.rental_fee) > 0 ? ` + ${formatMoneyShort(h.rental_fee)}` : ""}`;
  return h.price_guests ? `${formatMoneyShort(h.price)} / ${h.price_guests} kishi` : formatMoneyShort(h.price);
};

const verified = (v) => (v ? icon("verified", "text-body-md text-brand-verified", true) : "");

const state = { tab: "venues", q: "", region: "", kind: "KORTEJ" };
const SEGS = ["venues", "studios", "services"];

export async function render(ctx) {
  const { view, params, nav } = ctx;
  if (params[0] === "studios" || params[0] === "services") state.tab = params[0];
  if (KINDS[params[1]]) state.kind = params[1];

  view.innerHTML = String(html`
    <section class="anim-fade-up flex flex-col gap-gutter-md">
      <div>
        <h1 class="font-headline text-headline-lg text-light-on-surface">Katalog</h1>
        <p class="font-body text-body-sm text-light-outline">To'yxona, studiya, kortej va dekoratsiya</p>
      </div>
      <div id="seg" class="seg grid grid-cols-3 gap-gutter-xs p-gutter-xs rounded-lg bg-light-surface-container border border-light-outline-variant" data-n="3" data-active="${SEGS.indexOf(state.tab)}">
        <div class="seg-indicator grad"></div>
        <button data-seg="venues" class="py-gutter-sm rounded-md font-label text-label-lg text-center">To'yxonalar</button>
        <button data-seg="studios" class="py-gutter-sm rounded-md font-label text-label-lg text-center">Studiyalar</button>
        <button data-seg="services" class="py-gutter-sm rounded-md font-label text-label-lg text-center">Xizmatlar</button>
      </div>
    </section>
    <section class="anim-fade-up flex flex-col gap-gutter-md" style="animation-delay:.06s">
      <div class="flex items-center gap-gutter-sm">
      <div class="relative flex items-center flex-1 min-w-0">
        ${icon("search", "text-light-outline absolute left-3 pointer-events-none")}
        <input id="q" type="search" value="${state.q}" class="w-full pl-10 pr-gutter-lg py-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface placeholder-light-outline font-body text-body-md outline-none focus:border-brand-pink focus:ring-2 focus:ring-brand-pink/30" />
      </div>
      <button id="region-btn" class="pressable shrink-0 max-w-[42%] h-[50px] inline-flex items-center gap-1 px-gutter-md rounded-md border font-label text-label-lg transition-colors" aria-label="Hududni tanlash">${icon("location_on", "text-title-md")}<span class="truncate"></span>${icon("expand_more", "text-title-md")}</button>
      </div>
      <div id="kinds" class="grid grid-cols-3 gap-gutter-xs">${Object.entries(KINDS).map(([k, c]) => html`<button data-kind="${k}" class="pressable p-gutter-sm rounded-lg border flex flex-col items-center gap-1 text-center">${icon(c.icon, "text-title-lg")}<span class="font-label text-[12px] leading-4">${c.label}</span></button>`)}</div>
    </section>
    <section id="list" class="flex flex-col gap-gutter-lg"></section>
  `);

  const seg = view.querySelector("#seg");
  const qInput = view.querySelector("#q");
  const paintSeg = () => {
    seg.dataset.active = String(SEGS.indexOf(state.tab));
    seg.querySelectorAll("[data-seg]").forEach((b) => {
      const on = b.dataset.seg === state.tab;
      b.classList.toggle("text-light-on-primary", on);
      b.classList.toggle("text-light-outline", !on);
    });
    qInput.placeholder = state.tab === "venues" ? "To'yxona nomi yoki tuman..." : state.tab === "services" ? "Xizmat nomi yoki tuman..." : "Studiya nomi...";
    view.querySelector("#region-btn").classList.toggle("hidden", state.tab === "studios");
    const kinds = view.querySelector("#kinds");
    kinds.classList.toggle("hidden", state.tab !== "services");
    kinds.querySelectorAll("[data-kind]").forEach((b) => {
      const on = b.dataset.kind === state.kind;
      b.classList.toggle("border-brand-pink", on);
      b.classList.toggle("bg-light-surface-container-low", on);
      b.classList.toggle("text-brand-pink", on);
      b.classList.toggle("border-light-outline-variant", !on);
      b.classList.toggle("bg-light-surface-container-lowest", !on);
      b.querySelector(".material-symbols-outlined").classList.toggle("fill-icon", on);
    });
  };
  paintSeg();
  view.querySelectorAll("[data-kind]").forEach((b) => (b.onclick = () => {
    if (state.kind === b.dataset.kind) return;
    state.kind = b.dataset.kind;
    paintSeg();
    load();
  }));
  seg.querySelectorAll("[data-seg]").forEach((b) => (b.onclick = () => {
    if (state.tab === b.dataset.seg) return;
    state.tab = b.dataset.seg;
    paintSeg();
    load();
  }));

  // region: one button, the list opens in a bottom sheet
  const regionBtn = view.querySelector("#region-btn");
  const paintRegion = () => {
    const on = Boolean(state.region);
    regionBtn.querySelector(".truncate").textContent = on ? REGIONS[state.region] : "Hudud";
    regionBtn.classList.toggle("border-brand-pink", on);
    regionBtn.classList.toggle("text-brand-pink", on);
    regionBtn.classList.toggle("bg-light-surface-container-low", on);
    regionBtn.classList.toggle("border-light-outline-variant", !on);
    regionBtn.classList.toggle("text-light-on-surface", !on);
    regionBtn.classList.toggle("bg-light-surface-container-lowest", !on);
  };
  paintRegion();
  regionBtn.onclick = () => {
    const rows = [["", "Barcha hududlar"], ...Object.entries(REGIONS)];
    const s = sheet("Hududni tanlang", html`<div class="flex flex-col">${rows.map(([k, v]) => {
      const on = k === state.region;
      return html`<button data-region="${k}" class="pressable flex items-center justify-between gap-gutter-md py-gutter-md border-b border-light-outline-variant last:border-b-0 text-left font-body text-body-lg ${on ? "text-brand-pink" : "text-light-on-surface"}"><span>${v}</span>${on ? icon("check_circle", "fill-icon text-title-md") : ""}</button>`;
    })}</div>`);
    s.el.querySelectorAll("[data-region]").forEach((b) => (b.onclick = () => {
      const changed = state.region !== b.dataset.region;
      state.region = b.dataset.region;
      s.close();
      paintRegion();
      if (changed) load();
    }));
  };

  let timer;
  qInput.oninput = () => { clearTimeout(timer); timer = setTimeout(() => { state.q = qInput.value.trim(); load(); }, 350); };

  const list = view.querySelector("#list");
  let seq = 0;
  async function load() {
    const my = ++seq;
    list.innerHTML = String(skeletonCards(3, state.tab === "venues" ? "h-72" : "h-56"));
    try {
      if (state.tab === "services") {
        await renderServices(list, { kind: state.kind, q: state.q, region: state.region }, ctx);
        return;
      }
      if (state.tab === "venues") {
        const data = await venues.catalog({ q: state.q, region: state.region });
        if (my !== seq || !ctx.isActive()) return;
        list.innerHTML = data.length
          ? String(html`${data.map(venueCard)}`)
          : String(emptyState("castle", "To'yxona topilmadi", "Qidiruv yoki hudud filtrini o'zgartirib ko'ring."));
        list.querySelectorAll("[data-venue]").forEach((el) => (el.onclick = () => nav(`venue/${el.dataset.venue}`)));
      } else {
        const data = await studios.catalog(state.q);
        if (my !== seq || !ctx.isActive()) return;
        list.innerHTML = data.length
          ? String(html`${data.map(studioCard)}`)
          : String(emptyState("photo_camera", "Studiya topilmadi", "Boshqa nom bilan qidirib ko'ring."));
        list.querySelectorAll("[data-studio]").forEach((el) => (el.onclick = () => nav(`studio/${el.dataset.studio}`)));
      }
      stagger(list);
    } catch (err) {
      if (my !== seq) return;
      list.innerHTML = String(errorState(err));
      list.querySelector("#retry-btn").onclick = load;
    }
  }
  load();
}

const venueCard = (v, i) => html`<article data-venue="${v.id}" class="card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden">
  <div class="relative overflow-hidden">
    ${img(v.cover_image || v.images?.[0]?.image, v.name, "img-zoom w-full h-44 object-cover", 240)}
    ${i === 0 ? html`<span class="absolute top-3 left-3 px-gutter-sm py-gutter-xs rounded-full bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm">Top tanlov</span>` : ""}
  </div>
  <div class="p-gutter-lg flex flex-col gap-gutter-sm">
    <header class="flex items-start justify-between gap-gutter-sm">
      <div class="min-w-0">
        <h2 class="font-title text-title-md text-light-on-surface flex items-center gap-gutter-xs">${v.name} ${verified(v.is_verified)}</h2>
        <p class="font-body text-body-sm text-light-outline">${[REGIONS[v.region], v.district, v.address].filter(Boolean).join(" • ")}</p>
      </div>
      ${rating(v.stats)}
    </header>
    <p class="font-body text-body-md text-light-on-surface-variant">${v.capacity_min}–${v.capacity_max} kishi${v.venue_type ? ` • ${v.venue_type}` : ""}</p>
    <footer class="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
      <div class="flex flex-col">
        <span class="font-label text-label-sm text-light-outline">${v.price_per_guest_from ? "Kishi boshiga" : "Boshlang'ich narx"}</span>
        <span class="font-mono text-mono-sm text-light-on-surface tabular-nums">${v.price_per_guest_from ? `${formatMoneyShort(v.price_per_guest_from)} dan` : formatMoneyShort(v.base_price)}</span>
      </div>
      <span class="pressable inline-flex items-center px-gutter-lg py-gutter-sm rounded-md grad text-light-on-primary font-label text-label-lg">Band qilish</span>
    </footer>
  </div>
</article>`;

const studioCard = (s) => {
  const cover = s.images?.[0]?.image || s.profile_picture;
  return html`<article data-studio="${s.id}" class="card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden">
    <div class="relative overflow-hidden">${img(cover, s.name, "img-zoom w-full h-36 object-cover", 240)}
      ${s.reels?.length ? html`<span class="absolute top-3 right-3 px-gutter-sm py-gutter-xs rounded-full bg-black/60 text-white font-label text-label-sm flex items-center gap-gutter-xs">${icon("movie", "text-body-md")} ${s.reels.length} reels</span>` : ""}
    </div>
    <div class="p-gutter-lg flex flex-col gap-gutter-sm">
      <header class="flex items-start justify-between gap-gutter-sm">
        <div class="min-w-0">
          <h2 class="font-title text-title-md text-light-on-surface flex items-center gap-gutter-xs">${s.name} ${verified(s.is_verified)}</h2>
          <p class="font-body text-body-sm text-light-outline">${s.address || "Manzil ko'rsatilmagan"}</p>
        </div>
        ${rating(s.stats)}
      </header>
      ${s.description ? html`<p class="font-body text-body-md text-light-on-surface-variant line-clamp-2">${s.description}</p>` : ""}
      <footer class="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
        <span class="font-body text-body-sm text-light-outline flex items-center gap-gutter-xs">${icon("photo_library", "text-body-md")} ${s.images?.length || 0} ta ish</span>
        <span class="pressable px-gutter-lg py-gutter-sm rounded-md grad text-light-on-primary font-label text-label-lg">Batafsil</span>
      </footer>
    </div>
  </article>`;
};

// ------------------------------------------------------------------- venue
function carousel(images, alt) {
  if (!images.length) return html`<div class="rounded-lg overflow-hidden">${img(null, alt, "w-full h-56")}</div>`;
  return html`<div class="relative -mx-page-margin">
    <div id="carousel" class="flex overflow-x-auto snap-x snap-mandatory no-scrollbar scroll-smooth">
      ${images.map((src) => html`<div class="snap-center shrink-0 w-full px-page-margin"><div class="rounded-lg overflow-hidden">${img(src, alt, "w-full h-56 object-cover", 360)}</div></div>`)}
    </div>
    ${images.length > 1 ? html`<div id="dots" class="absolute bottom-3 left-0 right-0 flex justify-center gap-1.5">${images.map((_, i) => html`<span class="h-1.5 rounded-full bg-white shadow transition-all duration-300 ${i === 0 ? "w-5" : "w-1.5 opacity-60"}"></span>`)}</div>` : ""}
  </div>`;
}
function bindCarousel(root) {
  const c = root.querySelector("#carousel"), dots = root.querySelector("#dots");
  if (!c || !dots) return;
  c.addEventListener("scroll", () => {
    const i = Math.round(c.scrollLeft / c.clientWidth);
    [...dots.children].forEach((d, j) => { d.classList.toggle("w-5", i === j); d.classList.toggle("w-1.5", i !== j); d.classList.toggle("opacity-60", i !== j); });
  }, { passive: true });
}


export async function venue(ctx) {
  const { view, params, setTitle } = ctx;
  const id = params[0];
  view.innerHTML = String(skeletonCards(1, "h-56") + skeletonCards(2, "h-24"));
  let detail;
  try { detail = await venues.detail(id); } catch (err) {
    view.innerHTML = String(errorState(err));
    view.querySelector("#retry-btn").onclick = () => venue(ctx);
    return;
  }
  if (!ctx.isActive()) return;
  const v = detail.venue;
  setTitle(v.name);
  const images = [v.cover_image, ...(v.images || []).map((x) => x.image)].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i);
  const days = Array.from({ length: 60 }, (_, i) => addDaysIso(todayIso(), i));
  let selected = days[0];

  view.innerHTML = String(html`
    <div class="anim-fade-in">${carousel(images, v.name)}</div>
    <section class="anim-fade-up flex flex-col gap-gutter-sm">
      <div class="flex items-start justify-between gap-gutter-sm">
        <h2 class="font-headline text-headline-lg flex items-center gap-gutter-xs">${v.name} ${verified(v.is_verified)}</h2>
        ${rating(v.stats)}
      </div>
      <p class="font-body text-body-sm text-light-outline flex items-center gap-gutter-xs">${icon("location_on", "text-body-md")} ${[REGIONS[v.region], v.district, v.address].filter(Boolean).join(", ")}</p>
      <div class="grid grid-cols-3 gap-gutter-sm mt-gutter-xs">
        ${[["groups", `${v.capacity_min}–${v.capacity_max}`, "kishi"], ["payments", formatMoneyShort(v.price_per_guest_from || v.base_price).replace(" so'm", ""), v.price_per_guest_from ? "so'm / kishi" : "so'mdan"], ["meeting_room", detail.halls.length, "zal"]].map(([ic, val, lab]) => html`
          <div class="p-gutter-sm rounded-md bg-light-surface-container-low border border-light-outline-variant flex flex-col items-center text-center gap-gutter-xs">
            ${icon(ic, "text-brand-orange")}<span class="font-mono text-mono-sm tabular-nums">${val}</span><span class="font-label text-label-sm text-light-outline">${lab}</span>
          </div>`)}
      </div>
      ${v.description ? html`<p class="font-body text-body-md text-light-on-surface-variant mt-gutter-xs">${v.description}</p>` : ""}
      ${v.phone_number ? html`<a href="tel:${v.phone_number}" class="pressable self-start inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg">${icon("call", "text-title-sm text-light-tertiary")} ${formatPhone(v.phone_number)}</a>` : ""}
    </section>
    <section class="anim-fade-up flex flex-col gap-gutter-sm" style="animation-delay:.08s">
      <h3 class="font-title text-title-md">Bo'sh sanani tanlang</h3>
      <div id="dates"></div>
      <div id="halls" class="flex flex-col gap-gutter-sm"></div>
    </section>
  `);
  bindCarousel(view);

  const datesEl = view.querySelector("#dates");
  const hallsEl = view.querySelector("#halls");
  mountCalendar(datesEl, { days, selected, onSelect: (d) => { selected = d; paintHalls(); } });

  let avail = null;
  const loadAvail = async () => {
    hallsEl.innerHTML = String(skeletonCards(Math.max(1, detail.halls.length), "h-28"));
    try {
      avail = await venues.availability(id, days[0], days[days.length - 1]);
    } catch { avail = null; }
    if (ctx.isActive()) paintHalls();
  };
  const paintHalls = () => {
    if (!detail.halls.length) {
      hallsEl.innerHTML = String(emptyState("meeting_room", "Zallar kiritilmagan", "To'yxona hali zal va smenalarni qo'shmagan."));
      return;
    }
    hallsEl.innerHTML = String(html`${detail.halls.map((h) => {
      const free = new Set(avail?.free?.[h.id]?.[selected] || []);
      return html`<article class="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-sm">
        <header class="flex items-center justify-between gap-gutter-sm">
          <div><p class="font-title text-title-sm">${h.name}</p><p class="font-body text-body-sm text-light-outline">${hallGuests(h)}</p></div>
          <span class="font-mono text-mono-sm tabular-nums text-right">${hallPriceShort(h)}</span>
        </header>
        <div class="flex flex-wrap gap-gutter-xs">
          ${h.sessions.length ? h.sessions.map((s) => {
            const isFree = avail ? free.has(s.id) : true;
            return html`<button data-session="${s.id}" data-hall="${h.id}" ${raw(isFree ? "" : "disabled")} class="pressable px-gutter-md py-gutter-xs rounded-full border font-label text-label-sm flex items-center gap-gutter-xs ${isFree ? "border-light-tertiary text-light-tertiary" : "border-light-outline-variant text-light-outline line-through opacity-60"}">
              ${icon(isFree ? "event_available" : "event_busy", "text-body-md")} ${s.name} ${hhmm(s.starts_at)}–${hhmm(s.ends_at)}
            </button>`;
          }) : html`<span class="font-body text-body-sm text-light-outline">Smenalar yo'q</span>`}
        </div>
      </article>`;
    })}`);
    stagger(hallsEl);
    hallsEl.querySelectorAll("[data-session]:not([disabled])").forEach((b) => (b.onclick = () => {
      const hall = detail.halls.find((h) => h.id === b.dataset.hall);
      const session = hall.sessions.find((s) => s.id === b.dataset.session);
      bookingSheet(ctx, v, hall, session, selected, loadAvail);
    }));
  };
  loadAvail();
}

function bookingSheet(ctx, v, hall, session, date, onDone) {
  const me = auth.cachedMe();
  const types = Object.entries(EVENT_TYPES);
  let type = "WEDDING";
  const perGuest = isPerGuest(hall);
  const minGuests = hall.min_guests || 0;
  const s = sheet("Band qilish", html`<div class="flex flex-col gap-gutter-md">
    <div class="rounded-lg hero-grad text-light-on-primary p-gutter-md flex flex-col gap-gutter-xs">
      <span class="font-title text-title-md">${v.name} • ${hall.name}</span>
      <span class="font-body text-body-sm opacity-90">${formatDate(date)} • ${session.name} ${hhmm(session.starts_at)}–${hhmm(session.ends_at)}</span>
      <span id="price" class="font-mono text-mono-sm">${formatMoney(hall.price)}</span>
      <span id="price-detail" class="font-body text-body-sm opacity-90 hidden"></span>
    </div>
    <div class="flex flex-col gap-gutter-xs">
      <span class="font-label text-label-sm text-light-outline">Tadbir turi</span>
      <div class="flex flex-wrap gap-gutter-xs">${types.map(([k, l]) => html`<button type="button" data-type="${k}" class="pressable px-gutter-md py-gutter-xs rounded-full border font-label text-label-sm ${k === type ? "border-brand-pink bg-light-surface-container-highest text-light-on-surface" : "border-light-outline-variant text-light-outline"}">${l}</button>`)}</div>
      <span data-err="event_type" class="hidden font-body text-body-sm text-light-error"></span>
    </div>
    <div class="grid grid-cols-2 gap-gutter-sm">
      ${field(
        "guest_count",
        perGuest ? "Mehmonlar soni *" : "Mehmonlar soni",
        `type="number" inputmode="numeric" min="${minGuests || 1}" max="${hall.capacity}" placeholder="${minGuests ? `${minGuests}–${hall.capacity}` : hall.capacity}"`,
      )}
      ${field("contact_phone", "Aloqa telefoni", 'type="tel" inputmode="tel"', me?.phone_number || "")}
    </div>
    <div id="calc" class="rounded-lg border border-light-outline-variant bg-light-surface-container-low p-gutter-md flex flex-col gap-gutter-xs" aria-live="polite">
      <span class="font-label text-label-sm text-light-outline flex items-center gap-gutter-xs">${icon("calculate", "text-body-md")} Narx hisobi</span>
      <span id="calc-hint" class="font-body text-body-sm text-light-outline">Mehmonlar sonini kiriting — narx shu yerda hisoblanadi${minGuests ? ` (kamida ${minGuests} kishi)` : ""}.</span>
      <div id="calc-result" class="hidden flex flex-col gap-gutter-xs">
        <div class="flex items-baseline justify-between gap-gutter-sm">
          <span class="font-body text-body-md text-light-on-surface-variant">Jami</span>
          <span id="calc-total" class="font-mono text-title-md text-light-on-surface tabular-nums"></span>
        </div>
        <span id="calc-lines" class="font-body text-body-sm text-light-outline tabular-nums"></span>
      </div>
    </div>
    ${field("note", "Izoh (ixtiyoriy)", 'placeholder="Qo\'shimcha istaklar..."')}
    <p id="form-error" class="hidden font-body text-body-sm text-light-error"></p>
    <button id="submit" class="pressable w-full py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg">So'rov yuborish</button>
    <p class="font-body text-body-sm text-light-outline text-center">To'yxona so'rovni tasdiqlagach, bron "Bronlarim" bo'limida ko'rinadi.</p>
  </div>`);
  s.el.querySelectorAll("[data-type]").forEach((b) => (b.onclick = () => {
    type = b.dataset.type;
    s.el.querySelectorAll("[data-type]").forEach((x) => {
      const on = x === b;
      x.classList.toggle("border-brand-pink", on); x.classList.toggle("bg-light-surface-container-highest", on);
      x.classList.toggle("text-light-on-surface", on); x.classList.toggle("border-light-outline-variant", !on); x.classList.toggle("text-light-outline", !on);
    });
  }));
  // Shu kun va smenaning aniq narxi serverdan (qoidalar, chegirma, kishi boshiga narx shu yerda hisoblanadi).
  const priceEl = s.el.querySelector("#price"), detailEl = s.el.querySelector("#price-detail");
  const guestsEl = s.el.querySelector("#guest_count");
  const calcHint = s.el.querySelector("#calc-hint"), calcResult = s.el.querySelector("#calc-result");
  const calcTotal = s.el.querySelector("#calc-total"), calcLines = s.el.querySelector("#calc-lines");
  const setHint = (text, error = false) => {
    calcHint.textContent = text;
    calcHint.classList.toggle("hidden", !text);
    calcHint.classList.toggle("text-light-error", error);
    calcHint.classList.toggle("text-light-outline", !error);
  };
  let quoteSeq = 0, quoteTimer;
  /** Narx tafsiloti: "200 000 so'm × 400 kishi + 5 000 000 so'm ijara • Dam olish kuni". */
  const breakdown = (q, guests) => {
    const parts = [];
    if (q.package_price && q.price_guests) parts.push(`${formatMoney(q.package_price)} ${q.price_guests} kishi uchun →`);
    if (q.price_per_guest) {
      parts.push(`${formatMoney(q.price_per_guest)} × ${q.billable_guests} kishi`);
      if (Number(q.rental_fee) > 0) parts.push(`+ ${formatMoney(q.rental_fee)} ijara`);
      if (guests && q.billable_guests > guests) parts.push(`(kamida ${q.billable_guests} kishi hisoblanadi)`);
    }
    if (q.rules?.length) parts.push(`• ${q.rules.map((r) => r.name).join(" + ")}`);
    return parts.join(" ");
  };
  // Shu kun va smenaning aniq narxi serverdan (qoidalar, chegirma, kishi boshiga narx shu yerda hisoblanadi).
  const refreshQuote = async () => {
    const my = ++quoteSeq;
    const guests = Number(guestsEl.value) || 0;
    if (guests && guests > hall.capacity) {
      calcResult.classList.add("hidden");
      return setHint(`Bu zal ko'pi bilan ${hall.capacity} kishiga mo'ljallangan.`, true);
    }
    if (guests) setHint("Hisoblanmoqda…");
    try {
      const q = await venues.quote(v.id, { hall: hall.id, session: session.id, date, guests: guests || undefined });
      if (my !== quoteSeq) return;
      priceEl.textContent = formatMoney(q.price);
      const lines = breakdown(q, guests);
      detailEl.textContent = lines;
      detailEl.classList.toggle("hidden", !lines);
      if (!guests) {
        calcResult.classList.add("hidden");
        return setHint(`Mehmonlar sonini kiriting — narx shu yerda hisoblanadi${minGuests ? ` (kamida ${minGuests} kishi)` : ""}.`);
      }
      calcTotal.textContent = formatMoney(q.price);
      calcLines.textContent = lines;
      calcResult.classList.remove("hidden");
      setHint(guests < minGuests ? `Bu zalni kamida ${minGuests} kishiga band qilish mumkin.` : "", guests < minGuests);
    } catch {
      if (my !== quoteSeq) return;
      calcResult.classList.add("hidden");
      if (guests) setHint("Narxni hisoblab bo'lmadi. Internetni tekshirib, qayta urinib ko'ring.", true);
    }
  };
  guestsEl.addEventListener("input", () => { clearTimeout(quoteTimer); quoteTimer = setTimeout(refreshQuote, 300); });
  refreshQuote();

  const guestError = (msg) => {
    const box = s.el.querySelector('[data-err="guest_count"]');
    box.textContent = msg;
    box.classList.toggle("hidden", !msg);
    return Boolean(msg);
  };
  s.el.querySelector("#submit").onclick = async (e) => {
    const val = (id) => s.el.querySelector(`#${id}`).value.trim();
    const body = { session: session.id, date, event_type: type };
    const guests = Number(val("guest_count")) || 0;
    if (guestError(
      (perGuest || minGuests) && !guests ? "Mehmonlar sonini kiriting: narx shunga qarab hisoblanadi"
        : guests && guests < minGuests ? `Bu zalni kamida ${minGuests} kishiga band qilish mumkin`
          : guests > hall.capacity ? `Ko'pi bilan ${hall.capacity} kishi` : "",
    )) return;
    if (guests) body.guest_count = guests;
    if (val("contact_phone")) body.contact_phone = normalizePhone(val("contact_phone"));
    if (val("note")) body.note = val("note");
    const done = busy(e.currentTarget);
    try {
      await venues.book(body);
      s.close();
      celebrate();
      toast("So'rov yuborildi! To'yxona javobini kuting.", "success");
      onDone?.();
    } catch (err) {
      done();
      if (!showFieldErrors(s.el, err)) {
        const box = s.el.querySelector("#form-error");
        box.textContent = err.message;
        box.classList.remove("hidden");
      }
    }
  };
}

/** Muvaffaqiyatli bronda konfetti animatsiyasi. */
export function celebrate() {
  const colors = ["#1D4ED8", "#9B4500", "#B45309", "#FD8A42", "#0F766E", "#0369A1"];
  const layer = document.createElement("div");
  layer.className = "fixed inset-0 pointer-events-none z-[90] overflow-hidden";
  for (let i = 0; i < 70; i++) {
    const p = document.createElement("span");
    const size = 6 + Math.random() * 6;
    p.style.cssText = `position:absolute;left:${Math.random() * 100}%;top:-20px;width:${size}px;height:${size * 0.5}px;background:${colors[i % colors.length]};border-radius:2px;opacity:.95`;
    layer.appendChild(p);
    p.animate(
      [{ transform: "translate(0,0) rotate(0)" }, { transform: `translate(${(Math.random() - 0.5) * 160}px, ${window.innerHeight + 40}px) rotate(${Math.random() * 720}deg)` }],
      { duration: 1600 + Math.random() * 1400, delay: Math.random() * 300, easing: "cubic-bezier(.2,.6,.4,1)", fill: "forwards" },
    );
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 3400);
}

// ------------------------------------------------------------------ studio
export async function studio(ctx) {
  const { view, params, setTitle, nav } = ctx;
  const id = params[0];
  view.innerHTML = String(skeletonCards(1, "h-40") + skeletonCards(1, "h-64"));
  let s;
  try { s = await studios.detail(id); } catch (err) {
    view.innerHTML = String(errorState(err));
    view.querySelector("#retry-btn").onclick = () => studio(ctx);
    return;
  }
  if (!ctx.isActive()) return;
  setTitle(s.name);
  const items = [...(s.reels || []), ...(s.images || [])];

  view.innerHTML = String(html`
    <section class="anim-scale-in bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-md">
      <div class="flex items-center gap-gutter-md">
        <div class="w-16 h-16 rounded-full overflow-hidden border-2 border-brand-pink shrink-0">${img(s.profile_picture, s.name, "w-full h-full object-cover", 64)}</div>
        <div class="min-w-0">
          <h2 class="font-headline text-headline-md flex items-center gap-gutter-xs">${s.name} ${verified(s.is_verified)}</h2>
          <p class="font-body text-body-sm text-light-outline">${s.address || ""}</p>
        </div>
      </div>
      <div class="grid grid-cols-3 gap-gutter-sm text-center">
        <div><p class="font-mono text-mono-sm text-brand-gold">${s.stats?.rating_avg ? `${Number(s.stats.rating_avg).toFixed(1)} ★` : "—"}</p><p class="font-label text-label-sm text-light-outline">${s.stats?.rating_count || 0} sharh</p></div>
        <div><p class="font-mono text-mono-sm">${s.images?.length || 0}</p><p class="font-label text-label-sm text-light-outline">suratlar</p></div>
        <div><p class="font-mono text-mono-sm">${s.stats?.like_count || 0}</p><p class="font-label text-label-sm text-light-outline">yoqtirish</p></div>
      </div>
      ${s.description ? html`<p class="font-body text-body-md text-light-on-surface-variant">${s.description}</p>` : ""}
      <div class="grid grid-cols-2 gap-gutter-sm">
        ${s.phone_number ? html`<a href="tel:${s.phone_number}" class="pressable py-gutter-sm rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("call", "text-title-sm")} Qo'ng'iroq</a>` : html`<span></span>`}
        <button id="chat" ${raw(s.chat_enabled ? "" : "disabled")} class="pressable py-gutter-sm rounded-md grad text-light-on-primary font-label text-label-lg flex items-center justify-center gap-gutter-xs ${s.chat_enabled ? "" : "opacity-50"}">${icon("chat", "text-title-sm")} Yozish</button>
      </div>
    </section>
    <section class="flex flex-col gap-gutter-sm">
      <h3 class="font-title text-title-md">Portfolio</h3>
      ${items.length ? html`<div id="grid" class="grid grid-cols-2 gap-gutter-sm">${items.map((it) => html`
        <div class="relative rounded-md overflow-hidden bg-light-surface-container ${it.kind === "VIDEO" ? "row-span-2" : ""}">
          ${img(it.image, it.caption || s.name, `w-full ${it.kind === "VIDEO" ? "h-full min-h-[260px]" : "h-32"} object-cover`, 180)}
          ${it.kind === "VIDEO" ? html`<span class="absolute top-2 left-2 text-white drop-shadow">${icon("play_circle", "", true)}</span>` : ""}
          <button data-like="${it.id}" data-on="${it.engagement?.my_reaction === "like" ? "1" : "0"}" class="absolute bottom-2 right-2 px-gutter-sm py-gutter-xs rounded-full bg-black/55 text-white flex items-center gap-gutter-xs font-label text-label-sm">
            ${icon("favorite", `text-body-md ${it.engagement?.my_reaction === "like" ? "text-[#FF93A6]" : ""}`, it.engagement?.my_reaction === "like")}<span>${it.engagement?.like_count || 0}</span>
          </button>
        </div>`)}</div>` : emptyState("photo_library", "Portfolio bo'sh", "Studiya hali ishlarini joylamagan.")}
    </section>
  `);
  stagger(view.querySelector("#grid"));
  view.querySelector("#chat")?.addEventListener("click", () => nav(`chat/${s.id}`));
  view.querySelectorAll("[data-like]").forEach((b) => (b.onclick = async (e) => {
    e.stopPropagation();
    const on = b.dataset.on === "1";
    try {
      const eng = await studios.react(s.id, b.dataset.like, on ? null : "like");
      b.dataset.on = on ? "0" : "1";
      b.innerHTML = String(html`${icon("favorite", `text-body-md anim-pop ${!on ? "text-[#FF93A6]" : ""}`, !on)}<span>${eng.like_count}</span>`);
    } catch (err) { toast(err.message, "error"); }
  }));
}

