import { provider as api } from "../api.js";
import { emptyState, errorState, html, icon, skeletonCards, stagger, todayIso } from "../ui.js";
import { MONTHS, WEEKDAYS, can, currentProvider, dayLabel, monthRange } from "../provider.js";
import { bindCards, openEntry, orderCard } from "./orders.js";

let ym = null; // [year, month]
let selected = null;

export async function render(ctx) {
  const { view } = ctx;
  if (!ym) { const d = new Date(); ym = [d.getFullYear(), d.getMonth()]; }
  selected = selected || todayIso();
  view.innerHTML = String(skeletonCards(2, "h-48"));
  let p;
  try {
    p = await currentProvider();
  } catch (err) {
    view.innerHTML = String(errorState(err));
    view.querySelector("#retry-btn").onclick = () => render(ctx);
    return;
  }

  const draw = async () => {
    const [y, m] = ym;
    const [from, to] = monthRange(y, m);
    let cal;
    try {
      cal = await api.calendar(p.id, from, to);
    } catch (err) {
      if (!ctx.isActive()) return;
      view.innerHTML = String(errorState(err));
      view.querySelector("#retry-btn").onclick = draw;
      return;
    }
    if (!ctx.isActive()) return;
    const cap = cal.daily_capacity || 1;
    const byDay = {};
    for (const b of cal.bookings) (byDay[b.date] ||= []).push(b);
    const first = new Date(y, m, 1);
    const lead = (first.getDay() + 6) % 7;
    const days = Number(to.slice(8));
    const today = todayIso();
    const iso = (d) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    if (selected.slice(0, 7) !== from.slice(0, 7)) selected = from.slice(0, 7) === today.slice(0, 7) ? today : from;

    const cell = (d) => {
      const date = iso(d);
      const rows = byDay[date] || [];
      const blocked = rows.some((b) => b.status === "BLOCKED");
      const taken = rows.filter((b) => b.status === "CONFIRMED").length;
      const req = rows.filter((b) => b.status === "REQUESTED").length;
      const full = blocked || taken >= cap;
      const past = date < today;
      const sel = date === selected;
      return html`<button data-d="${date}" class="pressable relative aspect-square rounded-md flex flex-col items-center justify-center gap-[2px] border
        ${sel ? "border-brand-pink bg-light-surface-container-low" : "border-transparent"}
        ${full ? "bg-light-surface-container-high" : ""} ${past ? "opacity-45" : ""}">
        <span class="font-label text-label-lg ${date === today ? "text-brand-pink" : ""}">${d}</span>
        <span class="flex gap-[2px] h-1.5">
          ${blocked ? html`<span class="w-1.5 h-1.5 rounded-full bg-light-outline"></span>` : ""}
          ${Array.from({ length: Math.min(taken, 3) }, () => html`<span class="w-1.5 h-1.5 rounded-full bg-light-tertiary"></span>`)}
          ${req ? html`<span class="w-1.5 h-1.5 rounded-full bg-brand-orange"></span>` : ""}
        </span>
      </button>`;
    };

    const dayRows = (byDay[selected] || []).slice().sort((a, b) => String(a.start_time || "").localeCompare(String(b.start_time || "")));
    const taken = dayRows.filter((b) => b.status === "CONFIRMED").length;
    const closed = dayRows.some((b) => b.status === "BLOCKED");
    const manage = can(p, "MANAGE_BOOKINGS");

    view.innerHTML = String(html`
      <section class="anim-fade-up bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-gutter-md flex flex-col gap-gutter-sm">
        <div class="flex items-center justify-between">
          <button id="prev" class="glass-btn w-10 h-10 rounded-full flex items-center justify-center" aria-label="Oldingi oy">${icon("chevron_left")}</button>
          <p class="font-headline text-headline-md">${MONTHS[m]} ${y}</p>
          <button id="next" class="glass-btn w-10 h-10 rounded-full flex items-center justify-center" aria-label="Keyingi oy">${icon("chevron_right")}</button>
        </div>
        <div class="grid grid-cols-7 gap-1 text-center">
          ${WEEKDAYS.map((w) => html`<span class="font-label text-label-sm text-light-outline py-1">${w}</span>`)}
          ${Array.from({ length: lead }, () => html`<span></span>`)}
          ${Array.from({ length: days }, (_, i) => cell(i + 1))}
        </div>
        <div class="flex flex-wrap gap-gutter-md justify-center font-body text-[12px] text-light-outline pt-gutter-xs">
          <span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-light-tertiary"></span>Tasdiqlangan</span>
          <span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-brand-orange"></span>So'rov</span>
          <span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-light-outline"></span>Yopiq</span>
          <span>Kuniga ${cap} ta buyurtma</span>
        </div>
      </section>
      <section class="flex flex-col gap-gutter-sm">
        <div class="flex items-center justify-between">
          <span class="font-label text-label-sm text-light-outline">${dayLabel(selected).toUpperCase()}</span>
          <span class="font-label text-label-sm ${closed || taken >= cap ? "text-light-error" : "text-light-tertiary"}">${closed ? "Yopiq" : `${Math.max(0, cap - taken)} ta joy bo'sh`}</span>
        </div>
        <div id="day">${dayRows.length
          ? html`<div class="flex flex-col gap-gutter-md">${dayRows.map((b) => orderCard(b, manage))}</div>`
          : emptyState("event_available", "Bu kun bo'sh", "Mijozlar bu kunga buyurtma bera oladi.")}</div>
        ${selected >= today && manage ? html`<div class="grid grid-cols-2 gap-gutter-sm">
          <button id="entry" class="pressable py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("add", "text-title-sm")} Mijoz yozish</button>
          ${closed ? "" : html`<button id="block" class="pressable py-gutter-md rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("block", "text-title-sm")} Kunni yopish</button>`}
        </div>` : ""}
      </section>`);
    stagger(view.querySelector("#day > div"));
    view.querySelector("#prev").onclick = () => { ym = m === 0 ? [y - 1, 11] : [y, m - 1]; draw(); };
    view.querySelector("#next").onclick = () => { ym = m === 11 ? [y + 1, 0] : [y, m + 1]; draw(); };
    view.querySelectorAll("[data-d]").forEach((b) => (b.onclick = () => { selected = b.dataset.d; draw(); }));
    bindCards(view, p, dayRows, draw);
    view.querySelector("#entry")?.addEventListener("click", () => openEntry(p, { date: selected }, draw));
    view.querySelector("#block")?.addEventListener("click", () => openEntry(p, { date: selected, blocked: true }, draw));
  };
  draw();
}
