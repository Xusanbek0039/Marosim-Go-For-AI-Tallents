import { owner } from "../api.js";
import { busy, emptyState, errorState, field, formatMoneyShort, html, icon, raw, sheet, showFieldErrors, skeletonCards, stagger, toast } from "../ui.js";
import { can, currentVenue, hhmm, hourRange, invalidateVenues } from "../venue.js";

const HALL_TONES = ["from-[#B8892B] to-[#7A4E12]", "from-[#8E9AA6] to-[#4E5A66]", "from-[#8A1538] to-[#D9622B]", "from-[#2F6B4F] to-[#173F2C]"];

export async function render(ctx) {
  const { view } = ctx;
  view.innerHTML = String(skeletonCards(2, "h-56"));
  let venue, cal;
  try {
    venue = await currentVenue(true);
    const t = new Date().toISOString().slice(0, 10);
    cal = await owner.calendar(venue.id, t, t); // zallar + smenalar
  } catch (err) {
    if (!ctx.isActive()) return;
    view.innerHTML = String(errorState(err));
    view.querySelector("#retry-btn").onclick = () => render(ctx);
    return;
  }
  if (!ctx.isActive()) return;

  const manageHalls = can(venue, "MANAGE_HALLS");
  const manageSchedule = can(venue, "MANAGE_SCHEDULE");
  const sessionsOf = (id) => cal.halls.find((h) => h.id === id)?.sessions || [];
  const reload = async () => { invalidateVenues(); await render(ctx); };

  view.innerHTML = String(html`
    <div class="flex items-start justify-between gap-gutter-md">
      <div class="flex flex-col gap-gutter-xs">
        <h1 class="font-headline text-headline-lg">Zallar va smenalar</h1>
        <p class="font-body text-body-sm text-light-outline">Narx, sig'im va kun bo'linishi</p>
      </div>
      ${manageHalls ? html`<button id="add" class="pressable shrink-0 px-gutter-md py-gutter-xs rounded-md grad text-light-on-primary font-label text-label-lg flex items-center gap-1">${icon("add", "text-title-sm")} Zal</button>` : ""}
    </div>
    <div id="list" class="flex flex-col gap-gutter-md">
      ${venue.halls.length ? venue.halls.map((h, i) => {
        const sessions = sessionsOf(h.id);
        return html`<article class="card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden ${h.is_active ? "" : "opacity-70"}">
          <div class="h-24 bg-gradient-to-br ${HALL_TONES[i % HALL_TONES.length]} p-gutter-md flex items-end justify-between text-white">
            <h2 class="font-headline text-headline-md">${h.name}</h2>
            <span class="font-label text-label-sm px-gutter-sm py-gutter-xs rounded-full bg-white/25">${h.is_active ? "Faol" : "Nofaol"}</span>
          </div>
          <div class="p-gutter-md flex flex-col gap-gutter-sm">
            <div class="flex items-center gap-gutter-md font-body text-body-sm">
              <span class="flex items-center gap-1">${icon("groups", "text-[18px] text-light-outline")}${h.capacity} kishi</span>
              <span class="flex items-center gap-1 font-mono text-mono-sm">${icon("payments", "text-[18px] text-light-outline")}${formatMoneyShort(h.effective_base_price)}</span>
              ${h.base_price === null ? html`<span class="font-body text-[12px] text-light-outline">(umumiy narx)</span>` : ""}
            </div>
            <span class="font-label text-label-sm text-light-outline">SMENALAR</span>
            <div class="flex flex-wrap gap-gutter-xs">${sessions.length ? sessions.map((s) => html`<span class="px-gutter-sm py-gutter-xs rounded-full border border-light-outline-variant font-body text-body-sm ${s.is_active ? "" : "line-through text-light-outline"}">${s.name} ${hourRange(s)}</span>`) : html`<span class="font-body text-body-sm text-light-outline">Smena yo'q</span>`}</div>
            ${manageHalls || manageSchedule ? html`<div class="grid grid-cols-2 gap-gutter-sm pt-gutter-xs">
              ${manageHalls ? html`<button data-edit="${h.id}" class="pressable py-gutter-sm rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg flex items-center justify-center gap-1">${icon("edit", "text-title-sm")} Tahrirlash</button>` : html`<span></span>`}
              ${manageSchedule ? html`<button data-sess="${h.id}" class="pressable py-gutter-sm rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg flex items-center justify-center gap-1">${icon("schedule", "text-title-sm")} Smenalar</button>` : ""}
            </div>` : ""}
          </div>
        </article>`;
      }) : emptyState("meeting_room", "Zal yo'q", "Birinchi zalingizni qo'shing — unga standart smenalar (Nahor, Kunduzgi, Kechki) ochiladi.")}
      ${manageHalls ? html`<button id="add2" class="pressable w-full bg-light-surface-container-lowest border border-dashed border-light-outline-variant rounded-lg p-gutter-md flex items-center gap-gutter-md text-left">
        <span class="w-10 h-10 rounded-full bg-light-surface-container flex items-center justify-center">${icon("add")}</span>
        <span><span class="block font-title text-title-sm">Yangi zal qo'shish</span><span class="block font-body text-body-sm text-light-outline">Har bir zal o'z jadvali bilan</span></span>
      </button>` : ""}
    </div>`);
  stagger(view.querySelector("#list"));

  const byId = (id) => venue.halls.find((h) => h.id === id);
  view.querySelector("#add")?.addEventListener("click", () => hallSheet(venue, null, reload));
  view.querySelector("#add2")?.addEventListener("click", () => hallSheet(venue, null, reload));
  view.querySelectorAll("[data-edit]").forEach((b) => (b.onclick = () => hallSheet(venue, byId(b.dataset.edit), reload)));
  view.querySelectorAll("[data-sess]").forEach((b) => (b.onclick = () => sessionsSheet(venue, byId(b.dataset.sess), sessionsOf(b.dataset.sess), reload)));
}

function hallSheet(venue, hall, done) {
  const s = sheet(hall ? "Zalni tahrirlash" : "Yangi zal", html`<form id="f" class="flex flex-col gap-gutter-md" novalidate>
    ${field("name", "Zal nomi", 'placeholder="Oltin zal"', hall?.name || "")}
    ${field("capacity", "Sig'im (kishi)", 'type="number" inputmode="numeric" min="1"', hall?.capacity ?? "")}
    ${field("base_price", "Narx, so'm (bo'sh — to'yxonaning umumiy narxi)", 'type="number" inputmode="numeric" min="0"', hall?.base_price ? Math.round(Number(hall.base_price)) : "")}
    ${hall ? html`<label class="flex items-center justify-between gap-gutter-md p-gutter-md rounded-md bg-light-surface-container-low">
      <span class="font-title text-title-sm">Zal faol</span><input id="is_active" type="checkbox" class="w-5 h-5 accent-[var(--brand-pink)]" ${raw(hall.is_active ? "checked" : "")} /></label>` : ""}
    <p id="form-error" class="hidden font-body text-body-sm text-light-error"></p>
    <button id="save" class="pressable w-full py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg">Saqlash</button>
  </form>`);
  s.el.querySelector("#f").onsubmit = async (e) => {
    e.preventDefault();
    const v = (id) => s.el.querySelector(`#${id}`).value.trim();
    const body = { name: v("name"), capacity: parseInt(v("capacity"), 10) || null, base_price: v("base_price") === "" ? null : v("base_price") };
    if (hall) body.is_active = s.el.querySelector("#is_active").checked;
    const stop = busy(s.el.querySelector("#save"));
    try {
      if (hall) await owner.updateHall(venue.id, hall.id, body);
      else await owner.addHall(venue.id, body);
      s.close();
      toast(hall ? "Zal saqlandi" : "Zal qo'shildi", "success");
      done();
    } catch (err) {
      stop();
      if (!showFieldErrors(s.el, err)) { const box = s.el.querySelector("#form-error"); box.textContent = err.message; box.classList.remove("hidden"); }
    }
  };
}

function sessionsSheet(venue, hall, sessions, done) {
  let changed = false;
  const s = sheet(`${hall.name}: smenalar`, html`<div class="flex flex-col gap-gutter-md">
    <p class="font-body text-body-sm text-light-outline">Bir zal smenalari vaqt bo'yicha kesishmasligi kerak. Smena o'chirilmaydi — nofaol qilinadi.</p>
    <div class="flex flex-col gap-gutter-sm">${sessions.map((x) => html`<div data-row="${x.id}" class="grid grid-cols-[1fr_82px_82px_36px] gap-gutter-xs items-center">
      <input data-k="name" value="${x.name}" class="min-w-0 px-gutter-sm py-gutter-sm rounded-md bg-light-surface-container-lowest border border-light-outline-variant font-body text-body-sm" />
      <input data-k="starts_at" type="time" value="${hhmm(x.starts_at)}" class="px-1 py-gutter-sm rounded-md bg-light-surface-container-lowest border border-light-outline-variant font-mono text-mono-sm" />
      <input data-k="ends_at" type="time" value="${hhmm(x.ends_at)}" class="px-1 py-gutter-sm rounded-md bg-light-surface-container-lowest border border-light-outline-variant font-mono text-mono-sm" />
      <input data-k="is_active" type="checkbox" ${raw(x.is_active ? "checked" : "")} aria-label="Faol" class="w-5 h-5 justify-self-center accent-[var(--brand-pink)]" />
    </div>`)}</div>
    <button id="save" class="pressable w-full py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg">O'zgarishlarni saqlash</button>
    <div class="border-t border-light-outline-variant pt-gutter-md flex flex-col gap-gutter-sm">
      <span class="font-label text-label-sm text-light-outline">YANGI SMENA</span>
      <div class="grid grid-cols-[1fr_82px_82px] gap-gutter-xs">
        <input id="n-name" placeholder="Nomi" class="min-w-0 px-gutter-sm py-gutter-sm rounded-md bg-light-surface-container-lowest border border-light-outline-variant font-body text-body-sm" />
        <input id="n-start" type="time" value="18:00" class="px-1 py-gutter-sm rounded-md bg-light-surface-container-lowest border border-light-outline-variant font-mono text-mono-sm" />
        <input id="n-end" type="time" value="23:00" class="px-1 py-gutter-sm rounded-md bg-light-surface-container-lowest border border-light-outline-variant font-mono text-mono-sm" />
      </div>
      <button id="add" class="pressable w-full py-gutter-sm rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg flex items-center justify-center gap-1">${icon("add", "text-title-sm")} Smena qo'shish</button>
    </div>
  </div>`, { onClose: () => { if (changed) done(); } });

  s.el.querySelector("#save").onclick = async (e) => {
    const stop = busy(e.currentTarget);
    try {
      for (const x of sessions) {
        const row = s.el.querySelector(`[data-row="${x.id}"]`);
        const val = (k) => row.querySelector(`[data-k="${k}"]`);
        const body = {};
        if (val("name").value.trim() !== x.name) body.name = val("name").value.trim();
        if (val("starts_at").value !== hhmm(x.starts_at)) body.starts_at = val("starts_at").value;
        if (val("ends_at").value !== hhmm(x.ends_at)) body.ends_at = val("ends_at").value;
        if (val("is_active").checked !== x.is_active) body.is_active = val("is_active").checked;
        if (Object.keys(body).length) { await owner.updateSession(venue.id, hall.id, x.id, body); changed = true; }
      }
      toast("Smenalar saqlandi", "success");
      s.close();
    } catch (err) {
      stop();
      const fe = err.fieldErrors || {};
      toast(Object.values(fe)[0] || err.message, "error");
    }
  };
  s.el.querySelector("#add").onclick = async (e) => {
    const name = s.el.querySelector("#n-name").value.trim();
    if (!name) { toast("Smena nomini kiriting", "error"); return; }
    const stop = busy(e.currentTarget);
    try {
      await owner.addSession(venue.id, hall.id, { name, starts_at: s.el.querySelector("#n-start").value, ends_at: s.el.querySelector("#n-end").value });
      changed = true;
      toast("Smena qo'shildi", "success");
      s.close();
    } catch (err) {
      stop();
      const fe = err.fieldErrors || {};
      toast(Object.values(fe)[0] || err.message, "error");
    }
  };
}

