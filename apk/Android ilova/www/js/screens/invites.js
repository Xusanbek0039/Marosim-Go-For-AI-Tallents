/* Raqamli taklifnomalar (backend apps.invitation_cards): ro'yxat, tahrirlovchi, mehmon javoblari. */
import { invitationCards, mediaUrl } from "../api.js";
import {
  badge, busy, confirmSheet, emptyState, errorState, field, formatDate, formatDateTime, formatPhone, html, icon,
  raw, sheet, showFieldErrors, skeletonCards, skeletonRows, stagger, toast,
} from "../ui.js";

export const CARD_EVENTS = {
  WEDDING: "Nikoh to'yi", ENGAGEMENT: "Fotiha / unashtiruv", SUNNAT: "Sunnat to'yi", BESHIK: "Beshik to'yi",
  BIRTHDAY: "Tug'ilgan kun", ANNIVERSARY: "Yubiley", OTHER: "Boshqa marosim",
};
const COUPLE = new Set(["WEDDING", "ENGAGEMENT"]);
const ATTENDANCE = { YES: ["Keladi", "success"], NO: ["Kelmaydi", "danger"], MAYBE: ["Aniq emas", "warning"] };
const MAX_COVER = 6 * 1024 * 1024;

let designsCache = null;
async function designs() {
  designsCache ??= await invitationCards.designs();
  return designsCache;
}

const swatch = (d, cls = "") => {
  const [bg, accent, third] = d?.colors || ["#f3eadc", "#6e2c32", "#c4a15a"];
  return html`<div class="relative overflow-hidden ${cls}" style="background:radial-gradient(circle at 80% 20%, ${third}55, transparent 45%), ${bg}">
    <div class="absolute inset-2 rounded-md border" style="border-color:${accent}66"></div>
    <div class="absolute inset-x-0 bottom-0 h-1.5" style="background:${accent}"></div>
  </div>`;
};

/** Tashqi havolani tizim brauzerida ochadi (Capacitor WebView _blank ni brauzerga beradi). */
const openExternal = (url) => window.open(url, "_blank");

async function shareLink(card) {
  const text = `${card.display_names}: taklifnoma`;
  if (navigator.share) {
    try { await navigator.share({ title: text, text, url: card.public_url }); return; } catch { /* bekor qilindi */ }
  }
  const s = sheet("Havolani ulashish", html`<div class="flex flex-col gap-gutter-md">
    <p class="font-mono text-mono-sm break-all p-gutter-sm rounded-md bg-light-surface-container-low border border-light-outline-variant">${card.public_url}</p>
    <div class="grid grid-cols-2 gap-gutter-sm">
      <button data-share="tg" class="pressable py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("send", "text-title-sm")} Telegram</button>
      <button data-share="wa" class="pressable py-gutter-md rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg">WhatsApp</button>
    </div>
    <button data-share="copy" class="pressable py-gutter-md rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("content_copy", "text-title-sm")} Nusxalash</button>
  </div>`);
  const u = encodeURIComponent(card.public_url);
  s.el.querySelector('[data-share="tg"]').onclick = () => openExternal(`https://t.me/share/url?url=${u}&text=${encodeURIComponent(text)}`);
  s.el.querySelector('[data-share="wa"]').onclick = () => openExternal(`https://wa.me/?text=${encodeURIComponent(`${text} ${card.public_url}`)}`);
  s.el.querySelector('[data-share="copy"]').onclick = async () => {
    try { await navigator.clipboard.writeText(card.public_url); toast("Havola nusxalandi", "success"); } catch { toast("Nusxalab bo'lmadi — havolani bosib turib nusxalang", "error"); }
  };
}

// ------------------------------------------------------------------- list
export async function render(ctx) {
  const { view, nav } = ctx;
  view.innerHTML = String(html`
    <section class="anim-fade-up flex items-center justify-between gap-gutter-sm">
      <div>
        <h1 class="font-headline text-headline-lg text-light-on-surface">Taklifnomalar</h1>
        <p class="font-body text-body-sm text-light-outline">Raqamli taklifnoma va mehmon javoblari</p>
      </div>
      <button id="new" class="pressable inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded-md grad text-light-on-primary font-label shrink-0">
        ${icon("add", "text-title-sm")}<span class="text-label-lg">Yangi</span>
      </button>
    </section>
    <section id="list" class="flex flex-col gap-gutter-md">${skeletonCards(2, "h-56")}</section>
  `);
  view.querySelector("#new").onclick = () => nav("invite/new");
  const list = view.querySelector("#list");

  try {
    const [cards, ds] = await Promise.all([invitationCards.list(), designs().catch(() => [])]);
    if (!ctx.isActive()) return;
    const byCode = new Map(ds.map((d) => [d.code, d]));
    list.innerHTML = cards.length
      ? String(html`${cards.map((c) => tile(c, byCode.get(c.design)))}`)
      : String(emptyState("drafts", "Hali taklifnoma yo'q", "Dizayn tanlang, ism va sanani yozing — mehmonlar havola orqali ochib, kelish-kelmasligini bildiradi.",
        html`<button id="first" class="pressable mt-gutter-sm px-gutter-lg py-gutter-sm rounded-md grad text-light-on-primary font-label text-label-lg">Taklifnoma yaratish</button>`));
    list.querySelector("#first")?.addEventListener("click", () => nav("invite/new"));
    list.querySelectorAll("[data-edit]").forEach((b) => (b.onclick = () => nav(`invite/${b.dataset.edit}`)));
    list.querySelectorAll("[data-answers]").forEach((b) => (b.onclick = () => nav(`invite/${b.dataset.answers}/answers`)));
    list.querySelectorAll("[data-share]").forEach((b) => (b.onclick = () => shareLink(cards.find((c) => c.id === b.dataset.share))));
    stagger(list);
  } catch (err) {
    if (err.status === 404) {
      list.innerHTML = String(emptyState("cloud_off", "Serverda hali yo'q", "Bu server taklifnomalar bo'limini hali qo'llamaydi. Server yangilangach shu yerda ochiladi."));
      return;
    }
    list.innerHTML = String(errorState(err));
    list.querySelector("#retry-btn").onclick = () => render(ctx);
  }
}

function tile(c, design) {
  const published = c.status === "PUBLISHED";
  const s = c.rsvp_summary || {};
  const cover = mediaUrl(c.cover_url);
  return html`<article class="card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden flex flex-col">
    <div class="relative h-32">
      ${cover ? html`<img src="${cover}" alt="" class="w-full h-full object-cover" loading="lazy">` : swatch(design, "w-full h-full")}
      <div class="absolute left-gutter-sm top-gutter-sm">${badge(published ? "E'lon qilingan" : "Qoralama", published ? "success" : "neutral")}</div>
    </div>
    <div class="p-gutter-lg flex flex-col gap-gutter-md">
      <div class="min-w-0">
        <h2 class="font-title text-title-md text-light-on-surface truncate">${c.display_names}</h2>
        <p class="font-body text-body-sm text-light-outline">${c.event_type_label} • ${formatDate(c.event_date)}${c.event_time ? ` • ${c.event_time.slice(0, 5)}` : ""}</p>
      </div>
      <div class="grid grid-cols-3 gap-gutter-xs text-center">
        ${[[s.yes || 0, "Keladi"], [s.guests || 0, "Mehmon"], [c.view_count || 0, "Ko'rildi"]].map(([n, l]) => html`
          <div class="py-gutter-xs rounded-md bg-light-surface-container-low"><p class="font-title text-title-md tabular-nums">${n}</p><p class="font-label text-label-sm text-light-outline">${l}</p></div>`)}
      </div>
      <div class="grid ${published ? "grid-cols-3" : "grid-cols-2"} gap-gutter-xs">
        <button data-edit="${c.id}" class="pressable py-gutter-sm rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg">Tahrirlash</button>
        <button data-answers="${c.id}" class="pressable py-gutter-sm rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg">Javoblar</button>
        ${published ? html`<button data-share="${c.id}" class="pressable py-gutter-sm rounded-md grad text-light-on-primary font-label text-label-lg">Ulashish</button>` : ""}
      </div>
    </div>
  </article>`;
}

// ----------------------------------------------------------------- editor
const inputCls = "w-full px-gutter-md py-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md outline-none focus:border-brand-pink focus:ring-2 focus:ring-brand-pink/30";

export async function editor(ctx, id) {
  const { view, nav } = ctx;
  const isNew = id === "new";
  view.innerHTML = String(html`<div class="flex flex-col gap-gutter-md">${skeletonCards(1, "h-40")}${skeletonRows(4)}</div>`);
  let card = null;
  let ds = [];
  try {
    [card, ds] = await Promise.all([isNew ? null : invitationCards.detail(id), designs()]);
  } catch (err) {
    if (!ctx.isActive()) return;
    view.innerHTML = String(errorState(err));
    view.querySelector("#retry-btn").onclick = () => editor(ctx, id);
    return;
  }
  if (!ctx.isActive()) return;

  const f = card || {
    design: "uzbek", event_type: "WEDDING", groom_name: "", bride_name: "", celebrant_name: "", event_date: "",
    event_time: "18:00", venue_name: "", venue_address: "", map_url: "", message: "", hosts: "",
    show_countdown: true, rsvp_enabled: true,
  };
  let design = f.design;
  let cover = null;
  let removeCover = false;
  const published = card?.status === "PUBLISHED";

  view.innerHTML = String(html`
    <section class="anim-fade-up flex flex-col gap-gutter-xs">
      <h1 class="font-headline text-headline-lg text-light-on-surface">${isNew ? "Yangi taklifnoma" : card.display_names}</h1>
      <p class="font-body text-body-sm text-light-outline">${isNew ? "Dizayn va ma'lumotlarni kiriting" : published ? "E'lon qilingan — mehmonlar havola orqali ochadi" : "Qoralama — faqat siz ko'rasiz"}</p>
    </section>

    <section class="flex flex-col gap-gutter-sm">
      <span class="font-label text-label-sm text-light-outline">DIZAYN</span>
      <div id="designs" class="grid grid-cols-2 gap-gutter-sm">
        ${ds.map((d) => html`<button type="button" data-design="${d.code}" class="pressable rounded-lg overflow-hidden border-2 text-left bg-light-surface-container-lowest">
          ${swatch(d, "h-14")}
          <span class="flex items-center justify-between gap-gutter-xs p-gutter-sm"><span class="font-label text-label-lg">${d.name}</span><span data-check>${icon("check_circle", "text-title-sm text-brand-pink", true)}</span></span>
        </button>`)}
      </div>
    </section>

    <form id="form" class="flex flex-col gap-gutter-md" novalidate>
      <label class="flex flex-col gap-gutter-xs">
        <span class="font-label text-label-sm text-light-outline">Marosim turi</span>
        <select id="event_type" class="${inputCls}">
          ${Object.entries(CARD_EVENTS).map(([v, l]) => html`<option value="${v}" ${raw(v === f.event_type ? "selected" : "")}>${l}</option>`)}
        </select>
      </label>
      <div id="couple" class="grid grid-cols-2 gap-gutter-sm">
        ${field("groom_name", "Kuyov ismi", 'maxlength="60"', f.groom_name)}
        ${field("bride_name", "Kelin ismi", 'maxlength="60"', f.bride_name)}
      </div>
      <div id="single">${field("celebrant_name", "Kimning tantanasi", 'maxlength="60" placeholder="Muhammadali"', f.celebrant_name)}</div>
      <div class="grid grid-cols-2 gap-gutter-sm">
        ${field("event_date", "Sana", 'type="date"', f.event_date)}
        ${field("event_time", "Vaqt", 'type="time"', (f.event_time || "").slice(0, 5))}
      </div>
      ${field("venue_name", "To'yxona / joy nomi", 'maxlength="160" placeholder="Navro\'z to\'yxonasi"', f.venue_name)}
      ${field("venue_address", "Manzil", 'maxlength="255" placeholder="Toshkent, Chilonzor"', f.venue_address)}
      ${field("map_url", "Xarita havolasi (ixtiyoriy)", 'type="url" inputmode="url" placeholder="https://maps.app.goo.gl/..."', f.map_url)}
      <label class="flex flex-col gap-gutter-xs">
        <span class="font-label text-label-sm text-light-outline">Taklif matni (ixtiyoriy — bo'sh qolsa standart matn)</span>
        <textarea id="message" rows="4" maxlength="1500" class="${inputCls}">${f.message}</textarea>
        <span data-err="message" class="font-body text-body-sm text-light-error hidden"></span>
      </label>
      ${field("hosts", "Imzo (ixtiyoriy)", 'maxlength="160" placeholder="Hurmat bilan, Karimovlar oilasi"', f.hosts)}

      <div class="flex flex-col gap-gutter-xs">
        <span class="font-label text-label-sm text-light-outline">Muqova surati (ixtiyoriy)</span>
        <div class="flex items-center gap-gutter-md">
          <div id="cover-box" class="w-28 h-20 rounded-md overflow-hidden bg-light-surface-container flex items-center justify-center shrink-0"></div>
          <div class="flex flex-col gap-gutter-xs">
            <label class="pressable px-gutter-md py-gutter-xs rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg text-center">
              <span id="cover-label">Surat tanlash</span>
              <input id="cover" type="file" accept="image/jpeg,image/png,image/webp" class="hidden">
            </label>
            <button type="button" id="cover-remove" class="pressable px-gutter-md py-gutter-xs rounded-md font-label text-label-lg text-light-error hidden">Olib tashlash</button>
          </div>
        </div>
        <span data-err="cover_image" class="font-body text-body-sm text-light-error hidden"></span>
      </div>

      <div class="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg divide-y divide-light-outline-variant">
        ${toggle("show_countdown", "Tantanagacha qolgan vaqt", f.show_countdown)}
        ${toggle("rsvp_enabled", "Mehmonlar javob yuborsin", f.rsvp_enabled)}
      </div>
      <span data-err="non_field_errors" class="font-body text-body-sm text-light-error hidden"></span>

      <button id="save" type="submit" class="pressable py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg">${isNew ? "Yaratish" : "Saqlash"}</button>
    </form>

    ${isNew ? "" : html`<section class="flex flex-col gap-gutter-sm pb-gutter-lg">
      <div class="grid grid-cols-2 gap-gutter-sm">
        <button id="preview" class="pressable py-gutter-md rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("visibility", "text-title-sm")} Ko'rish</button>
        <button id="publish" class="pressable py-gutter-md rounded-md ${published ? "bg-light-surface-container-high border border-light-outline-variant" : "grad text-light-on-primary"} font-label text-label-lg">${published ? "E'londan olish" : "E'lon qilish"}</button>
      </div>
      ${published ? html`<button id="share" class="pressable py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("share", "text-title-sm")} Mehmonlarga yuborish</button>` : ""}
      <button id="answers" class="pressable py-gutter-md rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg">Javoblar (${card.rsvp_summary?.yes || 0} keladi)</button>
      <button id="delete" class="pressable py-gutter-md rounded-md border border-light-error text-light-error font-label text-label-lg">O'chirish</button>
    </section>`}
  `);

  const form = view.querySelector("#form");
  const $ = (sel) => view.querySelector(sel);

  const paintDesigns = () => view.querySelectorAll("[data-design]").forEach((b) => {
    const on = b.dataset.design === design;
    b.classList.toggle("border-brand-pink", on);
    b.classList.toggle("border-transparent", !on);
    b.querySelector("[data-check]").classList.toggle("invisible", !on);
  });
  view.querySelectorAll("[data-design]").forEach((b) => (b.onclick = () => { design = b.dataset.design; paintDesigns(); }));
  paintDesigns();

  const paintNames = () => {
    const couple = COUPLE.has($("#event_type").value);
    $("#couple").classList.toggle("hidden", !couple);
    $("#single").classList.toggle("hidden", couple);
  };
  $("#event_type").onchange = paintNames;
  paintNames();

  const paintCover = () => {
    const src = cover ? URL.createObjectURL(cover) : !removeCover && card?.cover_url ? mediaUrl(card.cover_url) : null;
    $("#cover-box").innerHTML = src ? String(html`<img src="${src}" alt="" class="w-full h-full object-cover">`) : String(icon("add_photo_alternate", "text-headline-md text-light-outline"));
    $("#cover-label").textContent = src ? "Almashtirish" : "Surat tanlash";
    $("#cover-remove").classList.toggle("hidden", !src);
  };
  $("#cover").onchange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_COVER) { toast("Rasm hajmi 6 MB dan oshmasin", "error"); e.target.value = ""; return; }
    cover = file;
    removeCover = false;
    paintCover();
  };
  $("#cover-remove").onclick = () => { cover = null; removeCover = Boolean(card?.cover_url); $("#cover").value = ""; paintCover(); };
  paintCover();

  form.onsubmit = async (e) => {
    e.preventDefault();
    const couple = COUPLE.has($("#event_type").value);
    const val = (k) => $(`#${k}`).value.trim();
    const local = {};
    if (couple) {
      if (!val("groom_name")) local.groom_name = "Kuyov ismini kiriting";
      if (!val("bride_name")) local.bride_name = "Kelin ismini kiriting";
    } else if (!val("celebrant_name")) local.celebrant_name = "Ismni kiriting";
    if (!val("event_date")) local.event_date = "Sanani tanlang";
    if (Object.keys(local).length) { showFieldErrors(form, { fieldErrors: local }); return; }

    const data = new FormData();
    data.append("design", design);
    data.append("event_type", $("#event_type").value);
    for (const k of ["groom_name", "bride_name", "celebrant_name", "event_date", "event_time", "venue_name", "venue_address", "map_url", "message", "hosts"]) {
      data.append(k, val(k));
    }
    for (const k of ["show_countdown", "rsvp_enabled"]) data.append(k, String($(`#${k}`).checked));
    if (cover) data.append("cover_image", cover, cover.name || "cover.jpg");
    if (removeCover) data.append("remove_cover", "true");

    const done = busy($("#save"));
    try {
      const saved = isNew ? await invitationCards.create(data) : await invitationCards.update(id, data);
      toast(isNew ? "Taklifnoma yaratildi" : "Saqlandi", "success");
      if (isNew) nav(`invite/${saved.id}`, { replace: true });
      else editor(ctx, id);
    } catch (err) {
      done();
      if (!showFieldErrors(form, err)) toast(err.message, "error");
    }
  };

  if (isNew) return;
  $("#preview").onclick = () => openExternal(card.preview_url);
  $("#answers").onclick = () => nav(`invite/${id}/answers`);
  $("#share")?.addEventListener("click", () => shareLink(card));
  $("#publish").onclick = async (e) => {
    const done = busy(e.currentTarget);
    try {
      card = await invitationCards.publish(id, !published);
      toast(published ? "Qoralamaga qaytarildi" : "E'lon qilindi — endi mehmonlarga yuboring", "success");
      editor(ctx, id);
    } catch (err) { done(); toast(err.message, "error"); }
  };
  $("#delete").onclick = async (e) => {
    if (!(await confirmSheet("O'chirilsinmi?", "Taklifnoma va unga kelgan barcha javoblar o'chiriladi.", "O'chirish", true))) return;
    const done = busy(e.target.closest("button"));
    try {
      await invitationCards.remove(id);
      toast("O'chirildi", "success");
      nav("invites", { replace: true });
    } catch (err) { done(); toast(err.message, "error"); }
  };
}

const toggle = (id, label, on) => html`<label class="flex items-center justify-between gap-gutter-md p-gutter-lg">
  <span class="font-title text-title-sm">${label}</span>
  <input id="${id}" type="checkbox" class="w-5 h-5 accent-[var(--brand-pink)]" ${raw(on ? "checked" : "")}>
</label>`;

// ---------------------------------------------------------------- answers
export async function answers(ctx, id) {
  const { view } = ctx;
  view.innerHTML = String(skeletonRows(4));
  try {
    const [card, rows] = await Promise.all([invitationCards.detail(id), invitationCards.rsvps(id)]);
    if (!ctx.isActive()) return;
    const s = card.rsvp_summary || {};
    view.innerHTML = String(html`
      <section class="anim-fade-up flex flex-col gap-gutter-xs">
        <h1 class="font-headline text-headline-lg text-light-on-surface">${card.display_names}</h1>
        <p class="font-body text-body-sm text-light-outline">${formatDate(card.event_date)} • mehmon javoblari</p>
      </section>
      <section class="grid grid-cols-4 gap-gutter-xs text-center">
        ${[[s.yes || 0, "Keladi"], [s.maybe || 0, "Aniq emas"], [s.no || 0, "Kelmaydi"], [s.guests || 0, "Mehmon"]].map(([n, l]) => html`
          <div class="py-gutter-sm rounded-md bg-light-surface-container-lowest border border-light-outline-variant"><p class="font-title text-title-md tabular-nums">${n}</p><p class="font-label text-label-sm text-light-outline">${l}</p></div>`)}
      </section>
      <section id="rows" class="flex flex-col gap-gutter-sm">
        ${rows.length ? rows.map(row) : emptyState("mark_email_unread", "Hali javob yo'q",
          card.status === "PUBLISHED" ? "Havolani mehmonlarga yuboring — ular taklifnomani ochib javob berishadi." : "Avval taklifnomani e'lon qiling, keyin havolani yuboring.")}
      </section>
    `);
    stagger(view.querySelector("#rows"));
  } catch (err) {
    view.innerHTML = String(errorState(err));
    view.querySelector("#retry-btn").onclick = () => answers(ctx, id);
  }
}

function row(r) {
  const [label, tone] = ATTENDANCE[r.attendance] || [r.attendance, "neutral"];
  return html`<article class="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-xs">
    <header class="flex items-center justify-between gap-gutter-sm">
      <h2 class="font-title text-title-sm truncate">${r.guest_name}</h2>
      ${badge(r.attendance !== "NO" && r.guests_count > 1 ? `${label} • ${r.guests_count}` : label, tone)}
    </header>
    ${r.phone_number ? html`<a href="tel:${r.phone_number}" class="font-body text-body-sm text-light-outline">${formatPhone(r.phone_number)}</a>` : ""}
    ${r.note ? html`<p class="font-body text-body-md text-light-on-surface-variant">“${r.note}”</p>` : ""}
    <p class="font-body text-body-sm text-light-outline">${formatDateTime(r.created_at)}</p>
  </article>`;
}
