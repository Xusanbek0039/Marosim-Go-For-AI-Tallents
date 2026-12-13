import { ceremonies, planner } from "../api.js";
import {
  badge, busy, countUp, daysUntil, emptyState, errorState, field, formatDate, formatMoneyShort, html, icon,
  showFieldErrors, sheet, skeletonCards, skeletonRows, stagger, toast,
} from "../ui.js";
import { KINDS } from "./services.js";

const CEREMONY_STATUS = {
  DRAFT: ["Qoralama", "neutral"],
  UPLOADING: ["Yuklanmoqda", "brand"],
  PROCESSING: ["Qayta ishlanmoqda", "brand"],
  READY: ["Tayyor", "success"],
  ARCHIVED: ["Arxiv", "warning"],
};
export const PLAN_EVENT = {
  TOY: "To'y", NIKOH: "Nikoh", SUNNAT: "Sunnat to'yi", BIRTHDAY: "Tug'ilgan kun",
  ANNIVERSARY: "Yubiley", CORPORATE: "Korporativ", OTHER: "Boshqa",
};

export async function render(ctx) {
  const { view, nav } = ctx;
  view.innerHTML = String(html`
    <section class="anim-fade-up flex items-center justify-between gap-gutter-sm">
      <div>
        <h1 class="font-headline text-headline-lg text-light-on-surface">Mening marosimlarim</h1>
        <p class="font-body text-body-sm text-light-outline">Faol tadbirlar va AI reja holati</p>
      </div>
      <button id="new-plan" class="pressable inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded-md grad text-light-on-primary font-label shrink-0">
        ${icon("add", "text-title-sm")}<span class="text-label-lg">Yangi</span>
      </button>
    </section>
    <div id="hero">${skeletonCards(1, "h-48")}</div>
    <div id="invites"></div>
    <section class="anim-fade-up flex flex-col gap-gutter-sm">
      <h2 class="font-title text-title-md text-light-on-surface">Xizmatlar</h2>
      <div class="grid grid-cols-3 gap-gutter-sm">${Object.entries(KINDS).map(([k, c]) => html`<button data-kind="${k}" class="card pressable p-gutter-md rounded-lg bg-light-surface-container-lowest border border-light-outline-variant flex flex-col items-center gap-gutter-xs text-center">
        <span class="w-12 h-12 rounded-full grad-br text-light-on-primary flex items-center justify-center">${icon(c.icon, "text-title-lg", true)}</span>
        <span class="font-label text-label-lg leading-5">${c.label}</span>
        <span class="font-body text-[11px] leading-4 text-light-outline">${c.hint}</span>
      </button>`)}</div>
    </section>
    <button id="go-cards" class="pressable anim-fade-up w-full p-gutter-lg rounded-lg bg-light-surface-container-low border border-light-outline-variant flex items-center gap-gutter-md text-left">
      <span class="w-12 h-12 rounded-full grad flex items-center justify-center shrink-0">${icon("drafts", "text-white", true)}</span>
      <span class="min-w-0 flex-1"><span class="block font-title text-title-sm text-light-on-surface">Raqamli taklifnoma</span><span class="block font-body text-body-sm text-light-outline">Chiroyli havola yuboring, mehmonlar javobini kuzating</span></span>
      ${icon("chevron_right", "text-light-outline")}
    </button>
    <section class="flex flex-col gap-gutter-sm">
      <h2 class="font-title text-title-md text-light-on-surface">Marosim galereyalari</h2>
      <div id="ceremonies">${skeletonRows(2)}</div>
    </section>
    <section class="flex flex-col gap-gutter-sm">
      <h2 class="font-title text-title-md text-light-on-surface">Rejalashtirilayotgan</h2>
      <div id="plans">${skeletonRows(2)}</div>
    </section>
  `);
  view.querySelector("#new-plan").onclick = () => newPlanSheet(nav);
  view.querySelector("#go-cards").onclick = () => nav("invites");
  view.querySelectorAll("[data-kind]").forEach((b) => (b.onclick = () => nav(`catalog/services/${b.dataset.kind}`)));

  const [plansRes, cerRes, invRes] = await Promise.allSettled([planner.plans(), ceremonies.mine(), ceremonies.invitations()]);
  if (!ctx.isActive()) return;

  // ---- hero + plans
  const heroEl = view.querySelector("#hero");
  const plansEl = view.querySelector("#plans");
  if (plansRes.status === "fulfilled") {
    const plans = plansRes.value.results || [];
    const upcoming = plans
      .filter((p) => p.status !== "ARCHIVED" && p.status !== "COMPLETED")
      .sort((a, b) => String(a.event_date || "9999").localeCompare(String(b.event_date || "9999")));
    const hero = upcoming[0];
    heroEl.innerHTML = hero ? String(heroCard(hero)) : String(emptyState("celebration", "Hali reja yo'q", "AI yordamida birinchi marosimingizni rejalashtiring.",
      html`<button id="hero-new" class="pressable mt-gutter-sm px-gutter-lg py-gutter-sm rounded-md grad text-light-on-primary font-label text-label-lg">Reja tuzish</button>`));
    heroEl.querySelector("#hero-new")?.addEventListener("click", () => newPlanSheet(nav));
    if (hero) {
      heroEl.querySelector("[data-open]").onclick = () => nav(`plan/${hero.id}`);
      animateHero(heroEl, hero);
    }
    const rest = upcoming.slice(1);
    plansEl.innerHTML = rest.length
      ? String(html`<div class="flex flex-col gap-gutter-sm">${rest.map(planRow)}</div>`)
      : String(html`<p class="font-body text-body-sm text-light-outline px-gutter-xs">Boshqa rejalashtirilgan tadbirlar yo'q.</p>`);
    plansEl.querySelectorAll("[data-plan]").forEach((el) => (el.onclick = () => nav(`plan/${el.dataset.plan}`)));
    stagger(plansEl.firstElementChild);
  } else {
    heroEl.innerHTML = String(errorState(plansRes.reason, "retry-hero"));
    heroEl.querySelector("#retry-hero").onclick = () => render(ctx);
    plansEl.innerHTML = "";
  }

  // ---- invitations
  const invEl = view.querySelector("#invites");
  if (invRes.status === "fulfilled" && invRes.value.length) {
    invEl.innerHTML = String(html`<section class="flex flex-col gap-gutter-sm">
      <h2 class="font-title text-title-md text-light-on-surface flex items-center gap-gutter-xs">${icon("mail", "text-brand-pink")} Taklifnomalar</h2>
      <div id="inv-list" class="flex flex-col gap-gutter-sm">${invRes.value.map(inviteCard)}</div>
    </section>`);
    stagger(invEl.querySelector("#inv-list"));
    invEl.querySelectorAll("[data-answer]").forEach((btn) => (btn.onclick = async () => {
      const done = busy(btn);
      try {
        await ceremonies.respond(btn.dataset.id, btn.dataset.answer);
        toast(btn.dataset.answer === "accept" ? "Taklif qabul qilindi" : "Taklif rad etildi", "success");
        render(ctx);
      } catch (err) { done(); toast(err.message, "error"); }
    }));
  } else invEl.innerHTML = "";

  // ---- ceremonies
  const cerEl = view.querySelector("#ceremonies");
  if (cerRes.status === "fulfilled") {
    const list = cerRes.value.results || [];
    cerEl.innerHTML = list.length
      ? String(html`<div class="flex flex-col gap-gutter-sm">${list.map(ceremonyRow)}</div>`)
      : String(emptyState("photo_library", "Galereya hali yo'q", "Studiya marosimingiz suratlarini yuklaganda shu yerda paydo bo'ladi."));
    cerEl.querySelectorAll("[data-cer]").forEach((el) => (el.onclick = () => nav(`ceremony/${el.dataset.cer}`)));
    stagger(cerEl.firstElementChild);
  } else {
    cerEl.innerHTML = String(errorState(cerRes.reason, "retry-cer"));
    cerEl.querySelector("#retry-cer").onclick = () => render(ctx);
  }
}

function budgetPercent(plan) {
  const budget = Number(plan.total_budget || 0);
  const used = Number(plan.totals?.total_min || 0);
  if (!budget) return plan.item_count ? Math.min(100, plan.item_count * 10) : 0;
  return Math.min(100, Math.round((used / budget) * 100));
}

function heroCard(p) {
  const days = daysUntil(p.event_date);
  const pct = budgetPercent(p);
  return html`<article data-open class="card anim-scale-in bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-md">
    <header class="flex items-start justify-between gap-gutter-sm">
      <div class="min-w-0">
        <h2 class="font-title text-title-md text-light-on-surface truncate">${p.title || PLAN_EVENT[p.event_type]}</h2>
        <p class="font-body text-body-sm text-light-outline">${p.event_date ? formatDate(p.event_date) : p.approximate_date || "Sana belgilanmagan"} • ${PLAN_EVENT[p.event_type] || ""}</p>
      </div>
      <span class="font-mono text-mono-sm text-light-tertiary tabular-nums shrink-0"><span data-pct>0</span>% byudjet</span>
    </header>
    <div class="w-full h-2 rounded-full bg-light-surface-container-highest overflow-hidden">
      <div class="bar-fill h-full rounded-full grad" style="width:${pct}%"></div>
    </div>
    <div class="grid grid-cols-3 gap-gutter-sm">
      <div class="p-gutter-sm rounded-md bg-light-surface-container-low border border-light-outline-variant">
        <span class="font-label text-label-sm text-light-outline block">Mehmonlar</span>
        <span class="font-mono text-mono-sm text-light-on-surface tabular-nums"><span data-guests>0</span> kishi</span>
      </div>
      <div class="p-gutter-sm rounded-md bg-light-surface-container-low border border-light-outline-variant">
        <span class="font-label text-label-sm text-light-outline block">Qolgan kun</span>
        <span class="font-mono text-mono-sm text-light-on-surface tabular-nums">${days === null ? "—" : days < 0 ? "o'tgan" : html`<span data-days>0</span> kun`}</span>
      </div>
      <div class="p-gutter-sm rounded-md bg-light-surface-container-low border border-light-outline-variant">
        <span class="font-label text-label-sm text-light-outline block">Byudjet</span>
        <span class="font-mono text-mono-sm text-light-on-surface tabular-nums">${p.total_budget ? formatMoneyShort(p.total_budget).replace(" so'm", "") : "—"}</span>
      </div>
    </div>
    <footer class="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
      <span class="font-body text-body-sm text-light-on-surface-variant">AI Reja: ${p.item_count} ta xarajat bandi</span>
      <span class="pressable px-gutter-md py-gutter-xs rounded-md bg-light-surface-container-high border border-light-outline-variant text-light-on-surface font-label text-label-lg">Rejani ochish</span>
    </footer>
  </article>`;
}

function animateHero(el, p) {
  countUp(el.querySelector("[data-pct]"), budgetPercent(p));
  countUp(el.querySelector("[data-guests]"), p.guest_count || 0);
  const d = daysUntil(p.event_date);
  if (d !== null && d >= 0) countUp(el.querySelector("[data-days]"), d);
}

const planRow = (p) => html`<article data-plan="${p.id}" class="card pressable bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg flex items-center justify-between gap-gutter-sm">
  <div class="min-w-0">
    <h3 class="font-title text-title-md text-light-on-surface truncate">${p.title || PLAN_EVENT[p.event_type]}</h3>
    <p class="font-body text-body-sm text-light-outline">${p.event_date ? formatDate(p.event_date) : "Sana belgilanmagan"}${p.guest_count ? ` • ${p.guest_count} mehmon` : ""}</p>
  </div>
  ${icon("chevron_right", "text-light-outline")}
</article>`;

const ceremonyRow = (c) => {
  const [label, tone] = CEREMONY_STATUS[c.status] || [c.status, "neutral"];
  return html`<article data-cer="${c.id}" class="card pressable bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-md flex items-center gap-gutter-md">
    <div class="w-12 h-12 rounded-md grad-br flex items-center justify-center text-light-on-primary shrink-0">${icon("photo_library", "", true)}</div>
    <div class="min-w-0 flex-1">
      <p class="font-title text-title-sm text-light-on-surface truncate">${c.folder_name || c.title}</p>
      <p class="font-body text-body-sm text-light-outline truncate">${formatDate(c.event_date)} • ${c.studio?.name || ""}</p>
    </div>
    ${badge(label, tone)}
  </article>`;
};

const inviteCard = (i) => html`<article class="bg-light-surface-container-lowest border border-brand-pink/40 rounded-lg p-gutter-md flex flex-col gap-gutter-sm">
  <div class="flex items-start gap-gutter-md">
    ${icon("celebration", "text-title-md text-brand-pink", true)}
    <div class="min-w-0">
      <p class="font-title text-title-sm text-light-on-surface">${i.ceremony_title || "Marosim"}</p>
      <p class="font-body text-body-sm text-light-outline">${i.studio_name || ""}${i.event_date ? ` • ${formatDate(i.event_date)}` : ""}${i.inviter_display ? ` • ${i.inviter_display}` : ""}</p>
    </div>
  </div>
  <div class="grid grid-cols-2 gap-gutter-sm">
    <button data-answer="decline" data-id="${i.id}" class="pressable py-gutter-sm rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg">Rad etish</button>
    <button data-answer="accept" data-id="${i.id}" class="pressable py-gutter-sm rounded-md grad text-light-on-primary font-label text-label-lg">Qabul qilish</button>
  </div>
</article>`;

export function newPlanSheet(nav) {
  const types = Object.entries(PLAN_EVENT);
  const s = sheet("Yangi marosim rejasi", html`<form id="plan-form" class="flex flex-col gap-gutter-md" novalidate>
    ${field("title", "Nomi", 'placeholder="Masalan: Alisher & Madina to\'yi"')}
    <label class="flex flex-col gap-gutter-xs">
      <span class="font-label text-label-sm text-light-outline">Tadbir turi</span>
      <div id="event-types" class="flex flex-wrap gap-gutter-xs">
        ${types.map(([k, v], i) => html`<button type="button" data-type="${k}" class="pressable px-gutter-md py-gutter-xs rounded-full border font-label text-label-sm ${i === 0 ? "border-brand-pink bg-light-surface-container-highest text-light-on-surface" : "border-light-outline-variant text-light-outline"}">${v}</button>`)}
      </div>
    </label>
    <div class="grid grid-cols-2 gap-gutter-sm">
      ${field("event_date", "Sana", 'type="date"')}
      ${field("guest_count", "Mehmonlar", 'type="number" inputmode="numeric" min="1" placeholder="300"')}
    </div>
    ${field("total_budget", "Byudjet (so'm)", 'type="number" inputmode="numeric" min="0" placeholder="80000000"')}
    <p id="form-error" class="hidden font-body text-body-sm text-light-error"></p>
    <button id="submit" class="pressable w-full py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg">Reja yaratish</button>
  </form>`);
  let type = types[0][0];
  s.el.querySelectorAll("[data-type]").forEach((b) => (b.onclick = () => {
    type = b.dataset.type;
    s.el.querySelectorAll("[data-type]").forEach((x) => {
      const on = x === b;
      x.classList.toggle("border-brand-pink", on);
      x.classList.toggle("bg-light-surface-container-highest", on);
      x.classList.toggle("text-light-on-surface", on);
      x.classList.toggle("border-light-outline-variant", !on);
      x.classList.toggle("text-light-outline", !on);
    });
    b.classList.add("anim-pop");
    setTimeout(() => b.classList.remove("anim-pop"), 400);
  }));
  s.el.querySelector("#plan-form").onsubmit = async (e) => {
    e.preventDefault();
    const v = (id) => s.el.querySelector(`#${id}`).value.trim();
    const body = { title: v("title") || PLAN_EVENT[type], event_type: type };
    if (v("event_date")) body.event_date = v("event_date");
    if (v("guest_count")) body.guest_count = Number(v("guest_count"));
    if (v("total_budget")) body.total_budget = v("total_budget");
    body.client_request_id = crypto.randomUUID ? crypto.randomUUID() : undefined;
    const done = busy(s.el.querySelector("#submit"));
    try {
      const plan = await planner.create(body);
      s.close();
      toast("Reja yaratildi", "success");
      nav(`plan/${plan.id}`);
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

// ---------------------------------------------------------------- ceremony
export async function ceremony(ctx) {
  const { view, params, setTitle } = ctx;
  const id = params[0];
  view.innerHTML = String(skeletonCards(1, "h-32") + skeletonRows(2));
  let c, media;
  try {
    [c, media] = await Promise.all([ceremonies.detail(id), ceremonies.media(id).catch(() => [])]);
  } catch (err) {
    view.innerHTML = String(errorState(err));
    view.querySelector("#retry-btn").onclick = () => ceremony(ctx);
    return;
  }
  if (!ctx.isActive()) return;
  setTitle(c.folder_name || c.title);
  const [label, tone] = CEREMONY_STATUS[c.status] || [c.status, "neutral"];
  view.innerHTML = String(html`
    <section class="anim-scale-in hero-grad rounded-lg p-gutter-lg text-light-on-primary flex flex-col gap-gutter-sm">
      <div class="flex items-center justify-between"><span class="font-label text-label-sm opacity-90">${c.event_type || "Marosim"}</span>${badge(label, tone)}</div>
      <h2 class="font-headline text-headline-lg">${c.title}</h2>
      <p class="font-body text-body-md opacity-90">${formatDate(c.event_date)} • ${c.studio?.name || ""}</p>
    </section>
    ${c.description ? html`<p class="anim-fade-up font-body text-body-md text-light-on-surface-variant">${c.description}</p>` : ""}
    ${c.participants?.length ? html`<section class="flex flex-col gap-gutter-sm">
      <h3 class="font-title text-title-md">Ishtirokchilar</h3>
      <div class="flex flex-wrap gap-gutter-xs">${c.participants.map((p) => html`<span class="px-gutter-md py-gutter-xs rounded-full bg-light-surface-container border border-light-outline-variant font-label text-label-sm">${p.full_name}</span>`)}</div>
    </section>` : ""}
    <section class="flex flex-col gap-gutter-sm">
      <h3 class="font-title text-title-md flex items-center justify-between">Media <span class="font-mono text-mono-sm text-light-outline">${media.length} ta</span></h3>
      ${media.length
        ? html`<div id="media-grid" class="grid grid-cols-3 gap-gutter-xs">${media.map((m) => html`<div data-media="${m.id}" class="relative aspect-square rounded-md overflow-hidden skeleton">
            ${m.kind === "VIDEO" ? html`<span class="absolute bottom-1 right-1 z-10 text-white drop-shadow">${icon("play_circle", "", true)}</span>` : ""}
          </div>`)}</div>`
        : emptyState("photo_library", "Media hali yo'q", "Studiya suratlarni yuklagach, ular shu yerda ko'rinadi.")}
    </section>
  `);
  const grid = view.querySelector("#media-grid");
  if (grid) {
    stagger(grid);
    for (const cell of grid.children) {
      ceremonies.thumb(id, cell.dataset.media).then((url) => {
        const im = document.createElement("img");
        im.src = url;
        im.className = "lazy w-full h-full object-cover";
        im.onload = () => { im.classList.add("loaded"); cell.classList.remove("skeleton"); };
        cell.prepend(im);
      }).catch(() => { cell.classList.remove("skeleton"); cell.classList.add("bg-light-surface-container"); });
    }
  }
}

