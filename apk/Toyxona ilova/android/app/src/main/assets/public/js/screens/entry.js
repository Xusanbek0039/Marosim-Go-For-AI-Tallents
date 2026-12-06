import { owner } from "../api.js";
import { busy, errorState, field, formatMoney, html, icon, normalizePhone, raw, shake, showFieldErrors, skeletonCards, toast, todayIso } from "../ui.js";
import { EVENT_TYPES, can, currentVenue, hourRange } from "../venue.js";

const inputCls = "w-full px-gutter-md py-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md outline-none focus:border-brand-pink focus:ring-2 focus:ring-brand-pink/30";

function takePrefill() {
  try {
    const v = JSON.parse(sessionStorage.getItem("mg_entry_prefill") || "null");
    sessionStorage.removeItem("mg_entry_prefill");
    return v || {};
  } catch { return {}; }
}

/** To'yxona o'z mijozini yozadi (CONFIRMED) yoki smenani yopadi (BLOCKED). */
export async function render(ctx) {
  const { view, params, back, setTitle } = ctx;
  view.innerHTML = String(skeletonCards(2, "h-48"));
  const pre = takePrefill();
  const st = { mode: params[0] === "block" ? "BLOCKED" : "CONFIRMED", date: pre.date || todayIso(), hall: pre.hall || null, session: pre.session || null };

  let venue;
  try { venue = await currentVenue(true); } catch (err) {
    view.innerHTML = String(errorState(err));
    view.querySelector("#retry-btn").onclick = () => render(ctx);
    return;
  }
  if (!ctx.isActive()) return;
  const halls = (venue.halls || []).filter((h) => h.is_active);
  if (!st.hall || !halls.some((h) => h.id === st.hall)) st.hall = halls[0]?.id || null;

  // Shu kun uchun zalning smenalari va bandligi.
  let day = null; // { halls, bookings }
  const loadDay = async () => {
    day = null;
    drawSessions();
    try {
      const d = await owner.calendar(venue.id, st.date, st.date);
      if (!ctx.isActive()) return;
      day = d;
    } catch (err) { toast(err.message, "error"); day = { halls: [], bookings: [] }; }
    drawSessions();
  };

  const canBook = can(venue, "MANAGE_BOOKINGS");
  const canBlock = can(venue, "MANAGE_SCHEDULE");
  if (st.mode === "CONFIRMED" && !canBook && canBlock) st.mode = "BLOCKED";

  view.innerHTML = String(html`
    <div class="grid grid-cols-2 gap-1 p-1 rounded-lg bg-light-surface-container border border-light-outline-variant">
      <button data-mode="CONFIRMED" class="pressable py-gutter-sm rounded-md font-label text-label-lg" ${raw(canBook ? "" : "disabled")}>Mijoz bron</button>
      <button data-mode="BLOCKED" class="pressable py-gutter-sm rounded-md font-label text-label-lg" ${raw(canBlock ? "" : "disabled")}>Slotni yopish</button>
    </div>
    <form id="f" class="flex flex-col gap-gutter-md" novalidate>
      <div class="grid grid-cols-2 gap-gutter-sm">
        <label class="flex flex-col gap-gutter-xs"><span class="font-label text-label-sm text-light-outline">Sana</span>
          <input id="date" type="date" min="${todayIso()}" value="${st.date}" class="${inputCls}" /></label>
        <label class="flex flex-col gap-gutter-xs"><span class="font-label text-label-sm text-light-outline">Zal</span>
          <select id="hall" class="${inputCls}">${halls.map((h) => html`<option value="${h.id}" ${raw(h.id === st.hall ? "selected" : "")}>${h.name}</option>`)}</select></label>
      </div>
      <div class="flex flex-col gap-gutter-xs"><span class="font-label text-label-sm text-light-outline">Smena</span>
        <div id="sessions" class="flex flex-wrap gap-gutter-sm"></div>
        <span data-err="session" class="hidden font-body text-body-sm text-light-error"></span></div>
      <div id="client" class="flex flex-col gap-gutter-md">
        <label class="flex flex-col gap-gutter-xs"><span class="font-label text-label-sm text-light-outline">Marosim turi</span>
          <select id="event_type" class="${inputCls}">${Object.entries(EVENT_TYPES).map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select></label>
        <div class="grid grid-cols-[1fr_120px] gap-gutter-sm">
          ${field("contact_name", "Mijoz ismi", 'autocomplete="name" placeholder="Ism familiya"')}
          ${field("guest_count", "Mehmonlar", 'type="number" inputmode="numeric" min="1" placeholder="350"')}
        </div>
        ${field("contact_phone", "Telefon", 'type="tel" inputmode="tel" placeholder="+998 90 123 45 67"', "+998 ")}
        <div id="price" class="hidden bg-light-surface-container-low rounded-md p-gutter-md flex items-center justify-between"></div>
      </div>
      <label class="flex flex-col gap-gutter-xs"><span id="note-label" class="font-label text-label-sm text-light-outline">Ichki izoh</span>
        <textarea id="venue_note" rows="2" class="${inputCls}" placeholder=""></textarea>
        <span data-err="venue_note" class="hidden font-body text-body-sm text-light-error"></span></label>
      <p id="form-error" class="hidden font-body text-body-sm text-light-error bg-light-surface-container-low rounded-md p-gutter-sm"></p>
      <button id="submit" class="pressable w-full py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg flex items-center justify-center gap-gutter-xs"></button>
    </form>`);

  const $ = (s) => view.querySelector(s);
  const drawMode = () => {
    const block = st.mode === "BLOCKED";
    setTitle(block ? "Slotni yopish" : "Mijoz yozish");
    view.querySelectorAll("[data-mode]").forEach((b) => {
      const on = b.dataset.mode === st.mode;
      b.className = `pressable py-gutter-sm rounded-md font-label text-label-lg ${on ? "grad text-light-on-primary" : b.disabled ? "text-light-outline-variant" : "text-light-on-surface"}`;
    });
    $("#client").classList.toggle("hidden", block);
    $("#note-label").textContent = block ? "Sabab (masalan: ta'mir, dam olish)" : "Ichki izoh (mijozga ko'rinmaydi)";
    $("#venue_note").placeholder = block ? "Ta'mir ishlari" : "Avans 30% — 9-dekabrgacha";
    $("#submit").innerHTML = String(html`${icon(block ? "block" : "check", "text-title-sm")} <span>${block ? "Smenani yopish" : "Saqlash va tasdiqlash"}</span>`);
  };

  function drawSessions() {
    const box = $("#sessions");
    if (!box) return;
    if (!day) { box.innerHTML = '<div class="skeleton h-10 w-full"></div>'; return; }
    const hall = day.halls.find((h) => h.id === st.hall);
    const sessions = (hall?.sessions || []).filter((s) => s.is_active);
    const taken = new Set(day.bookings.filter((b) => b.status === "CONFIRMED" || b.status === "BLOCKED").map((b) => b.session.id));
    const requested = new Set(day.bookings.filter((b) => b.status === "REQUESTED").map((b) => b.session.id));
    if (st.session && (taken.has(st.session) || !sessions.some((s) => s.id === st.session))) st.session = null;
    if (!st.session) st.session = sessions.find((s) => !taken.has(s.id))?.id || null;
    box.innerHTML = sessions.length
      ? String(html`${sessions.map((s) => {
          const busy_ = taken.has(s.id);
          const on = s.id === st.session;
          return html`<button type="button" data-s="${s.id}" ${raw(busy_ ? "disabled" : "")} class="pressable px-gutter-md py-gutter-xs rounded-full border font-label text-label-lg ${busy_ ? "line-through text-light-outline-variant border-light-outline-variant" : on ? "bg-light-on-surface text-light-surface border-light-on-surface" : "bg-light-surface-container-lowest border-light-outline-variant"}">${s.name} ${hourRange(s)}${requested.has(s.id) && !busy_ ? raw(' <span class="text-brand-orange">•</span>') : ""}</button>`;
        })}`)
      : '<p class="font-body text-body-sm text-light-outline">Bu zalda faol smena yo\'q.</p>';
    box.querySelectorAll("[data-s]").forEach((b) => (b.onclick = () => { st.session = b.dataset.s; drawSessions(); }));
    const reqNote = st.session && requested.has(st.session);
    const err = view.querySelector('[data-err="session"]');
    err.textContent = reqNote ? "Bu smenaga mijozlardan so'rov bor — saqlasangiz, ular avtomatik rad etiladi." : "";
    err.classList.toggle("hidden", !reqNote);
    const h = (venue.halls || []).find((x) => x.id === st.hall);
    const price = $("#price");
    if (h) {
      price.innerHTML = String(html`<span class="font-body text-body-sm text-light-outline">Narx (zal narxidan)</span><span class="font-mono text-mono-sm">${formatMoney(h.effective_base_price)}</span>`);
      price.classList.remove("hidden");
    }
  }

  view.querySelectorAll("[data-mode]").forEach((b) => (b.onclick = () => { if (!b.disabled) { st.mode = b.dataset.mode; drawMode(); } }));
  $("#date").onchange = (e) => { st.date = e.target.value || todayIso(); st.session = null; loadDay(); };
  $("#hall").onchange = (e) => { st.hall = e.target.value; st.session = null; drawSessions(); };

  $("#f").onsubmit = async (e) => {
    e.preventDefault();
    const form = $("#f");
    const errBox = $("#form-error");
    errBox.classList.add("hidden");
    if (!st.session) {
      errBox.textContent = "Bo'sh smenani tanlang.";
      errBox.classList.remove("hidden");
      shake(form);
      return;
    }
    const body = { session: st.session, date: st.date, status: st.mode, venue_note: $("#venue_note").value.trim() };
    if (st.mode === "CONFIRMED") {
      body.event_type = $("#event_type").value;
      body.contact_name = $("#contact_name").value.trim();
      const g = parseInt($("#guest_count").value, 10);
      if (g > 0) body.guest_count = g;
      const phone = $("#contact_phone").value.replace(/\D/g, "");
      if (phone.length > 3) body.contact_phone = normalizePhone($("#contact_phone").value);
    }
    const stop = busy($("#submit"));
    try {
      await owner.createEntry(venue.id, body);
      toast(st.mode === "BLOCKED" ? "Smena yopildi" : "Mijoz yozildi — smena band", "success");
      back();
    } catch (err) {
      stop();
      if (!showFieldErrors(view, err)) {
        errBox.textContent = err.status === 409 ? "Bu smena allaqachon band. Boshqa smena yoki sanani tanlang." : err.message;
        errBox.classList.remove("hidden");
      }
      shake(form);
      if (err.status === 409) loadDay();
    }
  };

  drawMode();
  loadDay();
}
