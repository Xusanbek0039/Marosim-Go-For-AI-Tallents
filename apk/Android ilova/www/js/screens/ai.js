import { getServer, planner } from "../api.js";
import {
  badge, countUp, daysUntil, emptyState, errorState, formatDate, formatMoney, formatMoneyShort, html, icon, sheet,
  skeletonCards, skeletonRows, stagger,
} from "../ui.js";
import { openGuide } from "./guide.js";
import { newPlanSheet, PLAN_EVENT } from "./home.js";

const BUDGET_STATE = {
  NO_ITEMS: ["Xarajatlar yo'q", "neutral"],
  NO_BUDGET: ["Byudjet kiritilmagan", "neutral"],
  WITHIN: ["Byudjet ichida", "success"],
  AT_RISK: ["Xavf ostida", "warning"],
  OVER: ["Byudjetdan oshgan", "danger"],
};
const CATS = {
  VENUE: "To'yxona", FOOD: "Taomlar", PHOTO_VIDEO: "Foto/video", HOST_DJ: "Boshlovchi/DJ", ARTISTS: "San'atkorlar",
  DECOR: "Bezak", CAKE_EXTRAS: "Tort va qo'shimchalar", TRANSPORT: "Transport", INVITATIONS_OTHER: "Taklifnoma va boshqalar",
};
const PRICE_STATUS = { VERIFIED: ["Tasdiqlangan", "success"], ESTIMATED: ["Taxminiy", "warning"], PENDING: ["Kutilmoqda", "neutral"] };

function art(iconName, from, to, extra = "") {
  return html`<div class="relative h-40 overflow-hidden" style="background:linear-gradient(135deg, ${from}, ${to})">
    <span class="material-symbols-outlined fill-icon sparkle" style="top:18px;left:22px;font-size:16px;color:#fff">auto_awesome</span>
    <span class="material-symbols-outlined fill-icon sparkle" style="bottom:22px;right:30px;font-size:22px;color:#fff;animation-delay:.9s">auto_awesome</span>
    <span class="material-symbols-outlined fill-icon sparkle" style="top:40px;right:70px;font-size:12px;color:#fff;animation-delay:1.6s">auto_awesome</span>
    <div class="absolute inset-0 flex items-center justify-center">
      <div class="w-20 h-20 rounded-full bg-white/20 backdrop-blur flex items-center justify-center anim-float">
        <span class="material-symbols-outlined fill-icon text-white" style="font-size:42px">${iconName}</span>
      </div>
    </div>
    ${extra}
  </div>`;
}

export async function render(ctx) {
  const { view, nav } = ctx;
  view.innerHTML = String(html`
    <section class="anim-fade-up">
      <div class="flex items-center gap-gutter-sm">
        <h1 class="font-headline text-headline-lg text-light-on-surface">AI Studio</h1>
        <span class="font-label text-label-sm px-gutter-sm py-gutter-xs rounded-full bg-light-surface-container-highest text-brand-pink">AI</span>
      </div>
      <p class="font-body text-body-sm text-light-outline">Bezak, libos kiyib ko'rish va aqlli reja</p>
    </section>
    <div id="status"></div>
    <section id="cards" class="flex flex-col gap-gutter-lg">
      <article class="card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden">
        ${art("smart_toy", "#640023", "#9B4500")}
        <div class="p-gutter-lg flex flex-col gap-gutter-sm">
          <header class="flex items-center justify-between gap-gutter-sm">
            <div><h2 class="font-title text-title-md">AI Reja</h2><p class="font-body text-body-sm text-light-outline">Byudjet va marosim ssenariysi</p></div>
            ${icon("smart_toy", "text-brand-verified")}
          </header>
          <p class="font-body text-body-md text-light-on-surface-variant">Mehmonlar soni va byudjetga qarab to'liq tayyorgarlik jadvalini tuzib beradi.</p>
          <footer class="pt-gutter-sm border-t border-light-outline-variant flex justify-end gap-gutter-sm">
            <button id="plans" class="pressable px-gutter-lg py-gutter-sm rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg">Rejalarim</button>
            <button id="new-plan" class="pressable px-gutter-lg py-gutter-sm rounded-md grad text-light-on-primary font-label text-label-lg">Reja tuzish</button>
          </footer>
        </div>
      </article>
      <article class="card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden">
        ${art("palette", "#1D4ED8", "#FD8A42")}
        <div class="p-gutter-lg flex flex-col gap-gutter-sm">
          <header class="flex items-center justify-between gap-gutter-sm"><h2 class="font-title text-title-md">Zal bezagi generatori</h2>${icon("auto_awesome", "text-brand-pink")}</header>
          <p class="font-body text-body-md text-light-on-surface-variant">Tanlangan to'yxona suratini yuklang va sun'iy intellekt yordamida bezak uslubini ko'ring.</p>
          <footer class="pt-gutter-sm border-t border-light-outline-variant flex justify-end">
            <button data-web="ai-studio" data-name="AI Studio" class="pressable px-gutter-lg py-gutter-sm rounded-md grad text-light-on-primary font-label text-label-lg">Bezak yaratish</button>
          </footer>
        </div>
      </article>
      <article class="card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden">
        ${art("checkroom", "#9B4500", "#B45309")}
        <div class="p-gutter-lg flex flex-col gap-gutter-sm">
          <header class="flex items-center justify-between gap-gutter-sm"><h2 class="font-title text-title-md">Kiyib ko'rish (Virtual)</h2>${icon("checkroom", "text-brand-orange")}</header>
          <p class="font-body text-body-md text-light-on-surface-variant">Kelin-kuyov liboslari va milliy choponlarni o'z suratingizda sinab ko'ring.</p>
          <footer class="pt-gutter-sm border-t border-light-outline-variant flex justify-end gap-gutter-sm">
            <button id="tryon-guide" class="pressable px-gutter-md py-gutter-sm rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg flex items-center gap-gutter-xs">${icon("play_circle", "text-title-md", true)} Qanday ishlaydi?</button>
            <button id="tryon" class="pressable px-gutter-lg py-gutter-sm rounded-md grad text-light-on-primary font-label text-label-lg">Sinab ko'rish</button>
          </footer>
        </div>
      </article>
    </section>
  `);
  stagger(view.querySelector("#cards"));
  view.querySelector("#plans").onclick = () => nav("plans");
  view.querySelector("#new-plan").onclick = () => newPlanSheet(nav);
  view.querySelector("#tryon").onclick = () => nav("tryon");
  view.querySelector("#tryon-guide").onclick = () => openGuide({ onStart: () => nav("tryon") });
  view.querySelectorAll("[data-web]").forEach((b) => (b.onclick = () => webFeatureSheet(b.dataset.name, b.dataset.web)));

  planner.status().then((st) => {
    if (!ctx.isActive()) return;
    const el = view.querySelector("#status");
    el.innerHTML = String(html`<div class="anim-fade-up flex items-center gap-gutter-sm p-gutter-md rounded-lg bg-light-surface-container-low border border-light-outline-variant">
      <span class="w-2.5 h-2.5 rounded-full ${st.available ? "bg-light-tertiary pulse-dot" : "bg-light-error"}"></span>
      <span class="font-body text-body-sm text-light-on-surface-variant flex-1">${st.available ? "AI yordamchi ishlamoqda" : st.message || "AI yordamchi hozircha mavjud emas"}</span>
      ${st.daily_limit ? html`<span class="font-mono text-mono-sm text-light-outline">${st.messages_today}/${st.daily_limit}</span>` : ""}
    </div>`);
  }).catch(() => {});
}

function webFeatureSheet(name, path) {
  const url = `${getServer()}/${path}`;
  const s = sheet(name, html`<div class="flex flex-col items-center text-center gap-gutter-md py-gutter-md">
    <div class="w-20 h-20 rounded-full grad-br flex items-center justify-center anim-float">${icon("auto_awesome", "text-white", true)}</div>
    <p class="font-body text-body-md text-light-on-surface-variant">${name} kamera va kuchli grafik hisoblashdan foydalanadi. Hozircha bu funksiya MarosimGo veb-kabinetida ishlaydi — xuddi shu hisob bilan kiring.</p>
    <button id="open-web" class="pressable w-full py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("open_in_new", "text-title-sm")} Veb-kabinetda ochish</button>
  </div>`);
  s.el.querySelector("#open-web").onclick = () => { window.open(url, "_blank"); s.close(); };
}

// ------------------------------------------------------------------- plans
export async function plans(ctx) {
  const { view, nav } = ctx;
  view.innerHTML = String(html`
    <section class="anim-fade-up flex items-center justify-between">
      <p class="font-body text-body-sm text-light-outline">Barcha marosim rejalaringiz</p>
      <button id="new" class="pressable inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded-md grad text-light-on-primary font-label text-label-lg">${icon("add", "text-title-sm")} Yangi</button>
    </section>
    <div id="list">${skeletonRows(4)}</div>`);
  view.querySelector("#new").onclick = () => newPlanSheet(nav);
  const list = view.querySelector("#list");
  try {
    const data = await planner.plans();
    if (!ctx.isActive()) return;
    const items = data.results || [];
    list.innerHTML = items.length
      ? String(html`<div class="flex flex-col gap-gutter-sm">${items.map((p) => {
          const [label, tone] = BUDGET_STATE[p.totals?.status] || ["", "neutral"];
          const d = daysUntil(p.event_date);
          return html`<article data-plan="${p.id}" class="card pressable bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-sm">
            <header class="flex items-start justify-between gap-gutter-sm">
              <div class="min-w-0"><h3 class="font-title text-title-md truncate">${p.title || PLAN_EVENT[p.event_type]}</h3>
              <p class="font-body text-body-sm text-light-outline">${p.event_date ? formatDate(p.event_date) : "Sana belgilanmagan"}${d !== null && d >= 0 ? ` • ${d} kun qoldi` : ""}</p></div>
              ${label ? badge(label, tone) : ""}
            </header>
            <div class="flex items-center justify-between font-mono text-mono-sm text-light-on-surface-variant">
              <span>${p.item_count} band</span>
              <span>${formatMoneyShort(p.totals?.total_min)}${p.total_budget ? ` / ${formatMoneyShort(p.total_budget)}` : ""}</span>
            </div>
          </article>`;
        })}</div>`)
      : String(emptyState("smart_toy", "Rejalar yo'q", "Birinchi marosim rejangizni yarating."));
    list.querySelectorAll("[data-plan]").forEach((el) => (el.onclick = () => nav(`plan/${el.dataset.plan}`)));
    stagger(list.firstElementChild);
  } catch (err) {
    list.innerHTML = String(errorState(err));
    list.querySelector("#retry-btn").onclick = () => plans(ctx);
  }
}

export async function plan(ctx) {
  const { view, params, setTitle } = ctx;
  const id = params[0];
  view.innerHTML = String(skeletonCards(1, "h-44") + skeletonRows(4));
  let p, summary, items;
  try {
    [p, summary, items] = await Promise.all([planner.plan(id), planner.summary(id).catch(() => null), planner.items(id).catch(() => [])]);
  } catch (err) {
    view.innerHTML = String(errorState(err));
    view.querySelector("#retry-btn").onclick = () => plan(ctx);
    return;
  }
  if (!ctx.isActive()) return;
  setTitle(p.title || PLAN_EVENT[p.event_type]);
  const [stateLabel, stateTone] = BUDGET_STATE[summary?.status || p.totals?.status] || ["", "neutral"];
  const budget = Number(p.total_budget || 0);
  const used = Number(summary?.total_min || p.totals?.total_min || 0);
  const pct = budget ? Math.min(100, Math.round((used / budget) * 100)) : 0;
  const d = daysUntil(p.event_date);
  const maxCat = Math.max(1, ...(summary?.by_category || []).map((c) => Number(c.max || c.min || 0)));

  view.innerHTML = String(html`
    <section class="anim-scale-in hero-grad rounded-lg p-gutter-lg text-light-on-primary flex flex-col gap-gutter-md">
      <div class="flex items-center justify-between gap-gutter-sm">
        <span class="font-label text-label-sm opacity-90">${PLAN_EVENT[p.event_type]}${p.event_date ? ` • ${formatDate(p.event_date)}` : ""}</span>
        ${stateLabel ? badge(stateLabel, stateTone) : ""}
      </div>
      <div class="flex items-end justify-between gap-gutter-sm">
        <div><p class="font-label text-label-sm opacity-80">Taxminiy xarajat</p><p class="font-headline text-headline-lg">${formatMoneyShort(used)}</p></div>
        <div class="text-right"><p class="font-label text-label-sm opacity-80">Byudjet</p><p class="font-title text-title-md">${budget ? formatMoneyShort(budget) : "—"}</p></div>
      </div>
      <div class="w-full h-2 rounded-full bg-white/25 overflow-hidden"><div class="bar-fill h-full rounded-full bg-white" style="width:${pct}%"></div></div>
      <div class="grid grid-cols-3 gap-gutter-sm text-center">
        <div><p class="font-mono text-mono-sm"><span data-c="${p.guest_count || 0}">0</span></p><p class="font-label text-label-sm opacity-80">mehmon</p></div>
        <div><p class="font-mono text-mono-sm">${d !== null && d >= 0 ? html`<span data-c="${d}">0</span>` : "—"}</p><p class="font-label text-label-sm opacity-80">kun qoldi</p></div>
        <div><p class="font-mono text-mono-sm"><span data-c="${items.length}">0</span></p><p class="font-label text-label-sm opacity-80">band</p></div>
      </div>
    </section>

    ${summary?.warnings?.length ? html`<section class="flex flex-col gap-gutter-xs">${summary.warnings.map((w) => html`<div class="anim-fade-up flex items-start gap-gutter-sm p-gutter-md rounded-lg bg-light-surface-container-low border border-light-outline-variant">
      ${icon("warning", "text-brand-gold text-title-md", true)}<span class="font-body text-body-sm text-light-on-surface-variant">${w.message || w.code}</span></div>`)}</section>` : ""}

    ${summary?.by_category?.length ? html`<section class="flex flex-col gap-gutter-sm">
      <h3 class="font-title text-title-md">Toifalar bo'yicha</h3>
      <div id="cats" class="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-md">
        ${summary.by_category.map((c) => html`<div class="flex flex-col gap-gutter-xs">
          <div class="flex items-center justify-between"><span class="font-label text-label-lg">${c.label}</span><span class="font-mono text-mono-sm text-light-outline">${formatMoneyShort(c.min)}${c.max && c.max !== c.min ? `–${formatMoneyShort(c.max).replace(" so'm", "")}` : ""}</span></div>
          <div class="h-1.5 rounded-full bg-light-surface-container-highest overflow-hidden"><div class="bar-fill h-full rounded-full grad" style="width:${Math.max(3, Math.round((Number(c.max || c.min) / maxCat) * 100))}%"></div></div>
        </div>`)}
      </div>
    </section>` : ""}

    <section class="flex flex-col gap-gutter-sm">
      <h3 class="font-title text-title-md">Xarajat bandlari</h3>
      ${items.length ? html`<div id="items" class="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg divide-y divide-light-outline-variant">
        ${items.map((it) => {
          const [pl, pt] = PRICE_STATUS[it.price_status] || ["", "neutral"];
          return html`<div class="p-gutter-md flex items-center justify-between gap-gutter-sm">
            <div class="min-w-0"><p class="font-title text-title-sm truncate">${it.title}</p><p class="font-body text-body-sm text-light-outline">${CATS[it.category] || it.category || ""}${it.quantity && Number(it.quantity) !== 1 ? ` • ${Number(it.quantity)} ta` : ""}</p></div>
            <div class="flex flex-col items-end gap-gutter-xs shrink-0"><span class="font-mono text-mono-sm">${formatMoney(it.total_price ?? it.unit_price)}</span>${pl ? badge(pl, pt) : ""}</div>
          </div>`;
        })}
      </div>` : emptyState("receipt_long", "Bandlar hali yo'q", "Veb-kabinetdagi AI yordamchi bilan suhbatlashib xarajatlarni qo'shing.")}
    </section>
    ${summary?.cut_suggestions?.length ? html`<section class="flex flex-col gap-gutter-sm">
      <h3 class="font-title text-title-md flex items-center gap-gutter-xs">${icon("lightbulb", "text-brand-gold", true)} Tejash maslahatlari</h3>
      ${summary.cut_suggestions.map((c) => html`<div class="anim-fade-up p-gutter-md rounded-lg bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm text-light-on-surface-variant">${c.message}${Number(c.saving_min) ? html` <span class="font-mono text-light-tertiary">−${formatMoneyShort(c.saving_min)}</span>` : ""}</div>`)}
    </section>` : ""}
  `);
  view.querySelectorAll("[data-c]").forEach((el) => countUp(el, Number(el.dataset.c)));
  stagger(view.querySelector("#cats"));
  stagger(view.querySelector("#items"));
}
