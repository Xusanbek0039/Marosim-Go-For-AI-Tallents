import { auth, getServer, owner, subscriptions, support as supportApi } from "../api.js";
import { applyTheme, logout } from "../app.js";
import {
  badge, busy, confirmSheet, emptyState, errorState, field, formatDate, formatDateTime, formatMoney, formatPhone, html, icon,
  img, initials, normalizePhone, raw, sheet, showFieldErrors, skeletonCards, skeletonRows, stagger, toast,
} from "../ui.js";
import {
  PUBLICATION, REGIONS, ROLES, VENUE_TYPES, can, currentVenue, invalidateVenues, loadVenues, rememberVenue, selectVenue,
} from "../venue.js";

const MAX_GALLERY = 20;
const MAX_BYTES = 5 * 1024 * 1024;
const inputCls = "w-full px-gutter-md py-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md outline-none focus:border-brand-pink";

const row = (go, ic, label, extra = "") => html`<button data-go="${go}" class="pressable w-full p-gutter-lg flex items-center justify-between gap-gutter-md text-left">
  <span class="flex items-center gap-gutter-md">${icon(ic, "text-title-md text-light-outline")}<span class="font-title text-title-sm">${label}</span></span>
  <span class="flex items-center gap-gutter-sm">${extra}${icon("chevron_right", "text-light-outline")}</span>
</button>`;

/** Rasm tanlash oynasini ochadi va tanlangan faylni qaytaradi. */
function pickImage() {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/jpeg,image/png,image/webp";
    input.onchange = () => resolve(input.files?.[0] || null);
    input.click();
  });
}
function checkFile(file) {
  if (!file) return false;
  if (file.size > MAX_BYTES) { toast("Rasm 5 MB dan oshmasligi kerak", "error"); return false; }
  return true;
}

// ---------------------------------------------------------------- profile
export async function render(ctx) {
  const { view, nav } = ctx;
  view.innerHTML = String(skeletonCards(2, "h-52"));
  let venue, sub = null;
  try {
    venue = await currentVenue(true);
    sub = await subscriptions.status(venue.id).catch(() => null);
  } catch (err) {
    if (!ctx.isActive()) return;
    view.innerHTML = String(errorState(err));
    view.querySelector("#retry-btn").onclick = () => render(ctx);
    return;
  }
  if (!ctx.isActive()) return;
  const me = auth.cachedMe();
  const [pubLabel, pubTone, pubHint] = PUBLICATION[venue.publication_status] || [venue.publication_status, "neutral", ""];
  const edit = can(venue, "EDIT_PROFILE");
  const dark = document.documentElement.classList.contains("dark");

  view.innerHTML = String(html`
    <div class="flex flex-col gap-gutter-xs">
      <h1 class="font-headline text-headline-lg">Biznes profili</h1>
      <p class="font-body text-body-sm text-light-outline">Mijozlar katalogda shuni ko'radi</p>
    </div>

    <section class="anim-scale-in bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden">
      <div class="relative h-36">
        ${venue.cover_image ? img(venue.cover_image, venue.name, "w-full h-full object-cover") : raw('<div class="w-full h-full bg-gradient-to-br from-[#B8892B] to-[#7A4E12]"></div>')}
        <div class="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent"></div>
        ${edit ? html`<button id="cover" class="pressable absolute top-gutter-sm left-gutter-sm px-gutter-sm py-gutter-xs rounded-full bg-white/90 text-[#1d1b1a] font-label text-label-sm flex items-center gap-1">${icon("photo_camera", "text-[16px]")} Muqova</button>` : ""}
        <h2 class="absolute bottom-gutter-sm left-gutter-md right-gutter-md font-headline text-headline-md text-white truncate">${venue.name}</h2>
      </div>
      <div class="p-gutter-md flex flex-col gap-gutter-sm">
        <div class="flex flex-wrap gap-gutter-xs">${badge(pubLabel, pubTone)}${sub?.is_verified ? badge(raw(`${icon("verified", "text-[14px] align-[-2px]", true)} Galichka`), "brand") : ""}${!venue.is_active ? badge("Admin bloklagan", "danger") : ""}</div>
        <p class="font-body text-body-sm text-light-outline">${pubHint}</p>
        <p class="font-body text-body-sm flex items-start gap-1">${icon("location_on", "text-[18px] text-light-outline")}<span>${[REGIONS[venue.region], venue.district, venue.address].filter(Boolean).join(", ") || "Manzil kiritilmagan"}</span></p>
        <p class="font-body text-body-sm flex items-center gap-1">${icon("call", "text-[18px] text-light-outline")}${formatPhone(venue.phone_number)}</p>
      </div>
    </section>

    <section class="flex flex-col gap-gutter-sm">
      <div class="flex items-center justify-between">
        <span class="font-label text-label-sm text-light-outline">GALEREYA · ${venue.images.length} / ${MAX_GALLERY}</span>
        ${edit && venue.images.length < MAX_GALLERY ? html`<button id="add-img" class="font-label text-label-sm text-brand-pink">+ Rasm</button>` : ""}
      </div>
      ${venue.images.length || edit ? html`<div id="gallery" class="grid grid-cols-3 gap-gutter-sm">
        ${venue.images.map((im) => html`<div class="relative aspect-square rounded-md overflow-hidden bg-light-surface-container">
          ${img(im.image, "", "w-full h-full object-cover")}
          ${edit ? html`<button data-del="${im.id}" aria-label="O'chirish" class="pressable absolute top-1 right-1 w-7 h-7 rounded-full bg-black/55 text-white flex items-center justify-center">${icon("close", "text-[16px]")}</button>` : ""}
        </div>`)}
        ${edit && venue.images.length < MAX_GALLERY ? html`<button id="add-img2" class="pressable aspect-square rounded-md border border-dashed border-light-outline-variant flex items-center justify-center text-light-outline">${icon("add_photo_alternate", "text-headline-md")}</button>` : ""}
      </div>` : html`<p class="font-body text-body-sm text-light-outline">Rasmlar yo'q.</p>`}
    </section>

    <section id="menu" class="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg divide-y divide-light-outline-variant overflow-hidden">
      ${edit ? row("edit", "edit_note", "Ma'lumotlarni tahrirlash") : ""}
      ${row("team", "group", "Jamoa", venue.membership_role ? badge(ROLES[venue.membership_role]?.[0] || venue.membership_role, "neutral") : "")}
      ${row("galichka", "verified", "Galichka va to'lovlar", sub?.is_verified ? badge("Faol", "success") : sub?.pending ? badge("Kutilmoqda", "warning") : "")}
      ${row("support", "help_outline", "Yordam va qo'llab-quvvatlash")}
      ${row("new-venue", "add_business", "Yana to'yxona qo'shish")}
    </section>

    <section class="flex flex-col gap-gutter-sm">
      <span class="font-label text-label-sm text-light-outline">HISOB</span>
      <div class="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg divide-y divide-light-outline-variant overflow-hidden">
        <button data-go="me" class="pressable w-full p-gutter-lg flex items-center gap-gutter-md text-left">
          <span class="w-10 h-10 rounded-full grad-br text-light-on-primary flex items-center justify-center font-title text-title-sm shrink-0">${initials(me?.first_name, me?.last_name)}</span>
          <span class="min-w-0 flex-1"><span class="block font-title text-title-sm truncate">${me?.full_name?.trim() || "Ismingizni kiriting"}</span><span class="block font-body text-body-sm text-light-outline">${formatPhone(me?.phone_number)}</span></span>
          ${icon("edit", "text-light-outline")}
        </button>
        <button id="theme" class="pressable w-full p-gutter-lg flex items-center justify-between gap-gutter-md text-left">
          <span class="flex items-center gap-gutter-md">${icon(dark ? "dark_mode" : "light_mode", "text-title-md text-light-outline")}<span class="font-title text-title-sm">Mavzu: ${dark ? "Tungi" : "Oq Marvarid"}</span></span>
          <span class="relative w-11 h-6 rounded-full transition-colors duration-300 ${dark ? "grad" : "bg-light-surface-container-highest"}"><span class="absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-300 ${dark ? "translate-x-5" : ""}"></span></span>
        </button>
        ${row("server", "dns", "Server", html`<span class="font-mono text-mono-sm text-light-outline truncate max-w-[140px]">${getServer().replace(/^https?:\/\//, "")}</span>`)}
      </div>
      <button id="logout" class="pressable w-full p-gutter-md rounded-lg bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-center gap-gutter-sm text-light-error">
        ${icon("logout", "text-title-md")}<span class="font-label text-label-lg">Hisobdan chiqish</span>
      </button>
      <p class="text-center font-body text-body-sm text-light-outline">MarosimGo To'yxona • v1.0.0</p>
    </section>`);
  stagger(view.querySelector("#menu"));

  const refresh = () => render(ctx);
  view.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => {
    const go = b.dataset.go;
    if (go === "edit") editVenueSheet(venue, refresh);
    else if (go === "me") editMeSheet(refresh);
    else if (go === "new-venue") nav("setup");
    else nav(go);
  }));
  view.querySelector("#theme").onclick = () => { applyTheme(!document.documentElement.classList.contains("dark")); refresh(); };
  view.querySelector("#logout").onclick = async () => {
    if (await confirmSheet("Hisobdan chiqasizmi?", "Qayta kirish uchun telefon raqam va parol kerak bo'ladi.", "Chiqish", true)) logout();
  };
  view.querySelector("#cover")?.addEventListener("click", async () => {
    const file = await pickImage();
    if (!checkFile(file)) return;
    toast("Muqova yuklanmoqda…");
    try { rememberVenue(await owner.uploadCover(venue.id, file)); toast("Muqova yangilandi", "success"); refresh(); }
    catch (err) { toast(err.message, "error"); }
  });
  const addImg = async () => {
    const file = await pickImage();
    if (!checkFile(file)) return;
    toast("Rasm yuklanmoqda…");
    try { await owner.uploadImage(venue.id, file); toast("Rasm qo'shildi", "success"); refresh(); }
    catch (err) { toast(err.message, "error"); }
  };
  view.querySelector("#add-img")?.addEventListener("click", addImg);
  view.querySelector("#add-img2")?.addEventListener("click", addImg);
  view.querySelectorAll("[data-del]").forEach((b) => (b.onclick = async () => {
    if (!(await confirmSheet("Rasmni o'chirasizmi?", "Rasm galereyadan olib tashlanadi.", "O'chirish", true))) return;
    try { await owner.deleteImage(venue.id, b.dataset.del); toast("Rasm o'chirildi", "success"); refresh(); }
    catch (err) { toast(err.message, "error"); }
  }));
}

function venueForm(v = {}) {
  return html`
    ${field("name", "To'yxona nomi", 'placeholder="Oqsaroy to\'yxonasi"', v.name || "")}
    <label class="flex flex-col gap-gutter-xs"><span class="font-label text-label-sm text-light-outline">Turi</span>
      <select id="venue_type" class="${inputCls}">${Object.entries(VENUE_TYPES).map(([k, l]) => html`<option value="${k}" ${raw(k === (v.venue_type || "BANQUET_HALL") ? "selected" : "")}>${l}</option>`)}</select></label>
    <label class="flex flex-col gap-gutter-xs"><span class="font-label text-label-sm text-light-outline">Viloyat</span>
      <select id="region" class="${inputCls}">${Object.entries(REGIONS).map(([k, l]) => html`<option value="${k}" ${raw(k === (v.region || "TASHKENT_CITY") ? "selected" : "")}>${l}</option>`)}</select>
      <span data-err="region" class="hidden font-body text-body-sm text-light-error"></span></label>
    ${field("district", "Tuman", 'placeholder="Yunusobod"', v.district || "")}
    ${field("address", "Manzil", 'placeholder="Amir Temur ko\'chasi, 108"', v.address || "")}
    ${field("phone_number", "Telefon", 'type="tel" inputmode="tel"', v.phone_number || "+998 ")}
    <div class="grid grid-cols-2 gap-gutter-sm">
      ${field("capacity_min", "Sig'im (min)", 'type="number" inputmode="numeric" min="1"', v.capacity_min ?? "")}
      ${field("capacity_max", "Sig'im (max)", 'type="number" inputmode="numeric" min="1"', v.capacity_max ?? "")}
    </div>
    ${field("base_price", "Asosiy narx, so'm", 'type="number" inputmode="numeric" min="0"', v.base_price ? Math.round(Number(v.base_price)) : "")}
    <label class="flex flex-col gap-gutter-xs"><span class="font-label text-label-sm text-light-outline">Tavsif</span>
      <textarea id="description" rows="4" class="${inputCls}" placeholder="Zal, xizmatlar, menyu haqida qisqacha">${v.description || ""}</textarea>
      <span data-err="description" class="hidden font-body text-body-sm text-light-error"></span></label>`;
}

function readVenueForm(root) {
  const v = (id) => root.querySelector(`#${id}`).value.trim();
  const num = (id) => (v(id) === "" ? undefined : Number(v(id)));
  const body = {
    name: v("name"), venue_type: v("venue_type"), region: v("region"), district: v("district"), address: v("address"),
    description: v("description"), capacity_min: num("capacity_min"), capacity_max: num("capacity_max"),
    base_price: v("base_price") === "" ? undefined : v("base_price"),
  };
  const phone = v("phone_number").replace(/\D/g, "");
  body.phone_number = phone.length > 3 ? normalizePhone(v("phone_number")) : "";
  for (const k of Object.keys(body)) if (body[k] === undefined) delete body[k];
  return body;
}

function editVenueSheet(venue, done) {
  const s = sheet("Ma'lumotlarni tahrirlash", html`<form id="f" class="flex flex-col gap-gutter-md" novalidate>
    ${venueForm(venue)}
    <p id="form-error" class="hidden font-body text-body-sm text-light-error"></p>
    <button id="save" class="pressable w-full py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg">Saqlash</button>
  </form>`);
  s.el.querySelector("#f").onsubmit = async (e) => {
    e.preventDefault();
    const stop = busy(s.el.querySelector("#save"));
    try {
      rememberVenue(await owner.update(venue.id, readVenueForm(s.el)));
      s.close();
      toast("Ma'lumotlar saqlandi", "success");
      done();
    } catch (err) {
      stop();
      if (!showFieldErrors(s.el, err)) { const box = s.el.querySelector("#form-error"); box.textContent = err.message; box.classList.remove("hidden"); }
    }
  };
}

function editMeSheet(done) {
  const me = auth.cachedMe();
  const s = sheet("Shaxsiy ma'lumotlar", html`<form id="f" class="flex flex-col gap-gutter-md" novalidate>
    ${field("first_name", "Ism", 'autocomplete="given-name"', me?.first_name || "")}
    ${field("last_name", "Familiya", 'autocomplete="family-name"', me?.last_name || "")}
    <button id="save" class="pressable w-full py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg">Saqlash</button>
  </form>`);
  s.el.querySelector("#f").onsubmit = async (e) => {
    e.preventDefault();
    const v = (id) => s.el.querySelector(`#${id}`).value.trim();
    const stop = busy(s.el.querySelector("#save"));
    try {
      await auth.updateMe({ first_name: v("first_name"), last_name: v("last_name") });
      s.close();
      toast("Saqlandi", "success");
      done();
    } catch (err) { stop(); if (!showFieldErrors(s.el, err)) toast(err.message, "error"); }
  };
}

// ------------------------------------------------------------------ setup
/** Yangi to'yxona qo'shish (birinchi kirishda to'yxonasi yo'q hisob shu yerga tushadi). */
export async function setup(ctx) {
  const { view, nav } = ctx;
  let first = true;
  try { first = !(await loadVenues(true)).length; } catch { /* */ }
  if (!ctx.isActive()) return;
  view.innerHTML = String(html`
    ${first ? html`<section class="anim-fade-up hero-grad rounded-lg p-gutter-lg text-light-on-primary flex items-center gap-gutter-md">
      <div class="w-12 h-12 rounded-full bg-white/20 flex items-center justify-center anim-float">${icon("storefront", "text-white", true)}</div>
      <div class="flex-1"><p class="font-title text-title-md">Xush kelibsiz!</p><p class="font-body text-body-sm opacity-90">Boshlash uchun to'yxonangiz ma'lumotlarini kiriting. Unga "Asosiy zal" va standart smenalar avtomatik ochiladi.</p></div>
    </section>` : ""}
    <form id="f" class="flex flex-col gap-gutter-md" novalidate>
      ${venueForm()}
      <p id="form-error" class="hidden font-body text-body-sm text-light-error bg-light-surface-container-low rounded-md p-gutter-sm"></p>
      <button id="save" class="pressable w-full py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg">To'yxonani yaratish</button>
    </form>
    ${first ? html`<button id="logout" class="pressable mx-auto text-light-outline font-label text-label-sm">Hisobdan chiqish</button>` : ""}`);
  view.querySelector("#logout")?.addEventListener("click", logout);
  view.querySelector("#f").onsubmit = async (e) => {
    e.preventDefault();
    const stop = busy(view.querySelector("#save"));
    try {
      const v = await owner.create(readVenueForm(view));
      invalidateVenues();
      selectVenue(v.id);
      toast("To'yxona yaratildi! Endi zallar va smenalarni sozlang.", "success");
      nav("halls", { replace: true });
    } catch (err) {
      stop();
      if (!showFieldErrors(view, err)) { const box = view.querySelector("#form-error"); box.textContent = err.message; box.classList.remove("hidden"); }
    }
  };
}

// ------------------------------------------------------------------- team
export async function team(ctx) {
  const { view } = ctx;
  view.innerHTML = String(skeletonRows(4));
  let venue, members;
  try {
    venue = await currentVenue();
    members = can(venue, "MANAGE_MEMBERS") ? await owner.members(venue.id) : null;
  } catch (err) {
    if (!ctx.isActive()) return;
    view.innerHTML = String(errorState(err));
    view.querySelector("#retry-btn").onclick = () => team(ctx);
    return;
  }
  if (!ctx.isActive()) return;
  if (!members) {
    view.innerHTML = String(emptyState("lock", "Ruxsat yo'q", `Jamoani faqat egasi boshqaradi. Sizning rolingiz: ${ROLES[venue.membership_role]?.[0] || "—"}.`));
    return;
  }
  const me = auth.cachedMe();
  let role = "MANAGER";
  const draw = () => {
    view.innerHTML = String(html`
      <p class="font-body text-body-sm text-light-outline">Menejer va jadval yurituvchilarni telefon raqami orqali qo'shing. Har bir rolning huquqlari alohida.</p>
      <div id="list" class="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg divide-y divide-light-outline-variant overflow-hidden">
        ${members.map((m) => html`<button data-m="${m.id}" class="pressable w-full p-gutter-md flex items-center gap-gutter-md text-left ${m.is_active ? "" : "opacity-60"}">
          <span class="w-10 h-10 rounded-full ${m.is_active ? "grad-br text-light-on-primary" : "bg-light-surface-container-highest text-light-outline"} flex items-center justify-center font-title text-title-sm shrink-0">${initials(...(m.user.full_name || "?").split(" ").slice(0, 2))}</span>
          <span class="min-w-0 flex-1"><span class="block font-title text-title-sm truncate">${m.user.full_name || formatPhone(m.user.phone_number)}</span>
          <span class="block font-body text-body-sm text-light-outline truncate">${formatPhone(m.user.phone_number)}${m.user.id === me?.id ? " · Siz" : ""}${m.is_active ? "" : " · nofaol"}</span></span>
          ${badge(ROLES[m.role]?.[0] || m.role, m.role === "OWNER" ? "brand" : "neutral")}
        </button>`)}
      </div>
      <section class="flex flex-col gap-gutter-sm">
        <span class="font-label text-label-sm text-light-outline">YANGI A'ZO</span>
        <form id="f" class="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-md" novalidate>
          ${field("phone_number", "Telefon raqam", 'type="tel" inputmode="tel"', "+998 ")}
          <div class="flex flex-wrap gap-gutter-sm">${Object.entries(ROLES).filter(([k]) => k !== "OWNER").map(([k, [l]]) => html`<button type="button" data-role="${k}" class="pressable px-gutter-md py-gutter-xs rounded-full border font-label text-label-lg ${k === role ? "bg-light-on-surface text-light-surface border-light-on-surface" : "border-light-outline-variant"}">${l}</button>`)}</div>
          <p class="font-body text-body-sm text-light-outline">${ROLES[role][1]}</p>
          <button id="add" class="pressable w-full py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg">Jamoaga qo'shish</button>
        </form>
        <p class="font-body text-body-sm text-light-outline">Faqat MarosimGo'da to'yxona hisobi ochilgan raqamni qo'shish mumkin.</p>
      </section>`);
    stagger(view.querySelector("#list"));
    view.querySelectorAll("[data-role]").forEach((b) => (b.onclick = () => {
      const phone = view.querySelector("#phone_number").value;
      role = b.dataset.role; draw();
      view.querySelector("#phone_number").value = phone;
    }));
    view.querySelector("#f").onsubmit = async (e) => {
      e.preventDefault();
      const stop = busy(view.querySelector("#add"));
      try {
        await owner.addMember(venue.id, normalizePhone(view.querySelector("#phone_number").value), role);
        toast("A'zo qo'shildi", "success");
        members = await owner.members(venue.id);
        draw();
      } catch (err) { stop(); if (!showFieldErrors(view, err)) toast(err.message, "error"); }
    };
    view.querySelectorAll("[data-m]").forEach((b) => (b.onclick = () => memberSheet(venue, members.find((m) => m.id === b.dataset.m), async () => {
      members = await owner.members(venue.id);
      draw();
    })));
  };
  draw();
}

function memberSheet(venue, m, done) {
  let role = m.role;
  const s = sheet(m.user.full_name || formatPhone(m.user.phone_number), html`<div class="flex flex-col gap-gutter-md">
    <div class="flex flex-col gap-gutter-sm">${Object.entries(ROLES).map(([k, [l, hint]]) => html`<button data-role="${k}" class="pressable text-left p-gutter-md rounded-md border ${k === role ? "border-brand-pink bg-light-surface-container-low" : "border-light-outline-variant"}">
      <span class="block font-title text-title-sm">${l}</span><span class="block font-body text-body-sm text-light-outline">${hint}</span></button>`)}</div>
    <button id="save" class="pressable w-full py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg">Rolni saqlash</button>
    <button id="toggle" class="pressable w-full py-gutter-md rounded-md bg-light-surface-container-high border border-light-outline-variant ${m.is_active ? "text-light-error" : ""} font-label text-label-lg">${m.is_active ? "Jamoadan chiqarish" : "Qayta faollashtirish"}</button>
  </div>`);
  s.el.querySelectorAll("[data-role]").forEach((b) => (b.onclick = () => {
    role = b.dataset.role;
    s.el.querySelectorAll("[data-role]").forEach((x) => {
      const on = x.dataset.role === role;
      x.classList.toggle("border-brand-pink", on); x.classList.toggle("bg-light-surface-container-low", on); x.classList.toggle("border-light-outline-variant", !on);
    });
  }));
  const save = async (btn, body, msg) => {
    const stop = busy(btn);
    try { await owner.updateMember(venue.id, m.id, body); toast(msg, "success"); s.close(); await done(); }
    catch (err) { stop(); toast(err.message, "error"); }
  };
  s.el.querySelector("#save").onclick = (e) => save(e.currentTarget, { role }, "Rol yangilandi");
  s.el.querySelector("#toggle").onclick = (e) => save(e.currentTarget, { is_active: !m.is_active }, m.is_active ? "A'zo chiqarildi" : "A'zo faollashtirildi");
}

// --------------------------------------------------------------- galichka
const SUB_STATE = {
  PENDING: ["To'lov kutilmoqda", "warning"], ACTIVE: ["Faol", "success"], SCHEDULED: ["Navbatda", "brand"],
  EXPIRED: ["Muddati tugagan", "neutral"], REJECTED: ["Rad etilgan", "danger"], CANCELLED: ["Bekor qilingan", "neutral"],
};

export async function galichka(ctx) {
  const { view } = ctx;
  view.innerHTML = String(skeletonCards(2, "h-40"));
  let venue, st, history;
  try {
    venue = await currentVenue();
    [st, history] = await Promise.all([subscriptions.status(venue.id), subscriptions.history().catch(() => [])]);
  } catch (err) {
    if (!ctx.isActive()) return;
    view.innerHTML = String(errorState(err));
    view.querySelector("#retry-btn").onclick = () => galichka(ctx);
    return;
  }
  if (!ctx.isActive()) return;
  const mine = (Array.isArray(history) ? history : history.results || []).filter((p) => p.venue === venue.id);
  const daysLeft = st.paid_until ? Math.max(0, Math.round((new Date(st.paid_until) - new Date()) / 86400000)) : null;
  let plan = st.plans[0]?.id;

  const draw = () => {
    view.innerHTML = String(html`
      <section class="anim-scale-in hero-grad rounded-xl p-gutter-lg text-light-on-primary flex flex-col gap-gutter-sm">
        <div class="flex items-center gap-gutter-md">
          <div class="w-12 h-12 rounded-lg bg-white flex items-center justify-center">${icon("verified", "text-[30px] text-brand-verified", true)}</div>
          <div><p class="font-headline text-headline-md">${st.is_verified ? "Galichka faol" : "Galichka yo'q"}</p>
          <p class="font-body text-body-sm opacity-90">${st.is_verified && st.paid_until ? `${formatDate(st.paid_until)}gacha · ${daysLeft} kun qoldi` : "Oylik obuna bilan yoqiladi"}</p></div>
        </div>
        <p class="font-body text-body-sm opacity-90">Katalogda yuqorida ko'rinasiz, "Top tanlov" belgisi va mijozlar ishonchi.</p>
      </section>
      ${st.pending ? html`<div class="bg-light-surface-container-low border border-light-outline-variant rounded-lg p-gutter-md flex items-center justify-between gap-gutter-sm">
        <span class="font-body text-body-sm">So'rov: <b>${st.pending.plan.name}</b> — ${formatMoney(st.pending.price)}</span>${badge("To'lov kutilmoqda", "warning")}</div>` : ""}
      ${st.payment_instructions ? html`<div class="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-md">
        <p class="font-label text-label-sm text-light-outline mb-1">TO'LOV TARTIBI</p><p class="font-body text-body-sm whitespace-pre-wrap">${st.payment_instructions}</p></div>` : ""}
      ${st.plans.length && st.purchase_enabled !== false && !st.pending ? html`<section class="flex flex-col gap-gutter-sm">
        <span class="font-label text-label-sm text-light-outline">TARIFLAR</span>
        ${st.plans.map((p) => html`<button data-plan="${p.id}" class="pressable text-left p-gutter-md rounded-lg border-2 ${p.id === plan ? "border-brand-pink bg-light-surface-container-low" : "border-light-outline-variant bg-light-surface-container-lowest"} flex items-center justify-between gap-gutter-md">
          <span><span class="block font-title text-title-md">${p.name}</span><span class="block font-body text-body-sm text-light-outline">${p.duration_months} oy${p.perks?.length ? ` · ${p.perks.slice(0, 2).join(", ")}` : ""}</span></span>
          <span class="font-mono text-mono-sm text-right">${formatMoney(p.price)}</span>
        </button>`)}
        <label class="flex flex-col gap-gutter-xs"><span class="font-label text-label-sm text-light-outline">Izoh (ixtiyoriy, masalan to'lov cheki raqami)</span>
          <input id="note" class="${inputCls}" /></label>
        <button id="buy" class="pressable w-full py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg flex items-center justify-center gap-1">${icon("bolt", "text-title-sm", true)} ${st.is_verified ? "Uzaytirish" : "Galichka olish"}</button>
      </section>` : ""}
      ${mine.length ? html`<section class="flex flex-col gap-gutter-sm"><span class="font-label text-label-sm text-light-outline">TARIX</span>
        <div class="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg divide-y divide-light-outline-variant overflow-hidden">${mine.map((p) => {
          const [l, tone] = SUB_STATE[p.state] || [p.state, "neutral"];
          return html`<div class="p-gutter-md flex items-center justify-between gap-gutter-sm">
            <span class="min-w-0"><span class="block font-title text-title-sm">${p.plan.name}</span><span class="block font-body text-body-sm text-light-outline">${formatMoney(p.price)}${p.ends_at ? ` · ${formatDate(p.ends_at)}gacha` : ""}</span>${p.admin_note ? html`<span class="block font-body text-body-sm">${p.admin_note}</span>` : ""}</span>
            ${badge(l, tone)}</div>`;
        })}</div></section>` : ""}`);
    view.querySelectorAll("[data-plan]").forEach((b) => (b.onclick = () => { plan = b.dataset.plan; draw(); }));
    view.querySelector("#buy")?.addEventListener("click", async (e) => {
      const stop = busy(e.currentTarget);
      try {
        await subscriptions.request(plan, venue.id, view.querySelector("#note").value.trim());
        toast("So'rov yuborildi. To'lov tasdiqlangach galichka yoqiladi.", "success");
        galichka(ctx);
      } catch (err) { stop(); toast(err.message, "error"); }
    });
  };
  draw();
}

// ---------------------------------------------------------------- support
const TICKET = { OPEN: ["Javob kutilmoqda", "warning"], ANSWERED: ["Javob keldi", "success"], CLOSED: ["Yopilgan", "neutral"] };

export async function support(ctx) {
  const { view, nav } = ctx;
  view.innerHTML = String(html`
    <section class="anim-fade-up hero-grad rounded-lg p-gutter-lg text-light-on-primary flex items-center gap-gutter-md">
      <div class="w-12 h-12 rounded-full bg-white/20 flex items-center justify-center anim-float">${icon("support_agent", "text-white", true)}</div>
      <div class="flex-1"><p class="font-title text-title-md">Savolingiz bormi?</p><p class="font-body text-body-sm opacity-90">Qo'llab-quvvatlash jamoasi tez orada javob beradi.</p></div>
    </section>
    <button id="new" class="pressable w-full py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("add", "text-title-sm")} Yangi murojaat</button>
    <div id="list">${skeletonRows(3)}</div>`);
  view.querySelector("#new").onclick = () => {
    const s = sheet("Yangi murojaat", html`<form id="f" class="flex flex-col gap-gutter-md" novalidate>
      ${field("subject", "Mavzu", 'placeholder="Qisqacha mavzu"')}
      <label class="flex flex-col gap-gutter-xs"><span class="font-label text-label-sm text-light-outline">Xabar</span>
        <textarea id="body" rows="5" class="${inputCls}" placeholder="Muammoni batafsil yozing..."></textarea>
        <span data-err="body" class="hidden font-body text-body-sm text-light-error"></span></label>
      <button id="send" class="pressable w-full py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg">Yuborish</button>
    </form>`);
    s.el.querySelector("#f").onsubmit = async (e) => {
      e.preventDefault();
      const stop = busy(s.el.querySelector("#send"));
      try {
        const t = await supportApi.create(s.el.querySelector("#subject").value.trim(), s.el.querySelector("#body").value.trim());
        s.close();
        toast("Murojaat yuborildi", "success");
        nav(`ticket/${t.id}`);
      } catch (err) { stop(); if (!showFieldErrors(s.el, err)) toast(err.message, "error"); }
    };
  };
  const list = view.querySelector("#list");
  try {
    const data = await supportApi.tickets();
    if (!ctx.isActive()) return;
    const items = data.results || [];
    list.innerHTML = items.length ? String(html`<div class="flex flex-col gap-gutter-sm">${items.map((t) => {
      const [l, tone] = TICKET[t.status] || [t.status, "neutral"];
      return html`<button data-t="${t.id}" class="card pressable w-full text-left bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-xs">
        <div class="flex items-start justify-between gap-gutter-sm"><p class="font-title text-title-sm">${t.subject}</p>${badge(l, tone)}</div>
        <p class="font-body text-body-sm text-light-outline truncate">${t.last_message}</p>
        <p class="font-mono text-mono-sm text-light-outline">${formatDateTime(t.last_message_at)}</p>
      </button>`;
    })}</div>`) : String(emptyState("help_outline", "Murojaatlar yo'q", "Savol yoki muammo bo'lsa, yangi murojaat yarating."));
    stagger(list.firstElementChild);
    list.querySelectorAll("[data-t]").forEach((b) => (b.onclick = () => nav(`ticket/${b.dataset.t}`)));
  } catch (err) {
    list.innerHTML = String(errorState(err));
    list.querySelector("#retry-btn").onclick = () => support(ctx);
  }
}

export async function ticket(ctx) {
  const { view, params, setTitle } = ctx;
  const id = params[0];
  view.innerHTML = String(skeletonRows(4));
  const draw = (t) => {
    setTitle(t.subject);
    const [l, tone] = TICKET[t.status] || [t.status, "neutral"];
    view.innerHTML = String(html`
      <div class="flex items-center justify-between">${badge(l, tone)}<span class="font-mono text-mono-sm text-light-outline">${formatDateTime(t.created_at)}</span></div>
      <div id="msgs" class="flex flex-col gap-gutter-sm">${t.messages.map((m) => html`<div class="flex ${m.is_mine ? "justify-end" : "justify-start"}">
        <div class="max-w-[85%] px-gutter-md py-gutter-sm rounded-2xl ${m.is_mine ? "grad text-white rounded-br-md" : "bg-light-surface-container-lowest border border-light-outline-variant rounded-bl-md"}">
          <p class="font-label text-label-sm ${m.is_mine ? "text-white/80" : "text-brand-pink"}">${m.is_mine ? "Siz" : m.author_name}</p>
          <p class="font-body text-body-md whitespace-pre-wrap break-words">${m.body}</p>
          <p class="font-mono text-[12px] mt-1 text-right ${m.is_mine ? "text-white/75" : "text-light-outline"}">${formatDateTime(m.created_at)}</p>
        </div></div>`)}</div>
      ${t.can_reply ? html`<form id="reply" class="flex items-end gap-gutter-sm">
        <textarea id="text" rows="2" placeholder="Javob yozing..." class="flex-1 px-gutter-md py-gutter-sm rounded-xl bg-light-surface-container-lowest border border-light-outline-variant font-body text-body-md outline-none focus:border-brand-pink"></textarea>
        <button id="send" class="pressable w-11 h-11 rounded-full grad text-white flex items-center justify-center shrink-0">${icon("send", "text-title-md", true)}</button>
      </form>` : html`<p class="text-center font-body text-body-sm text-light-outline">Murojaat yopilgan.</p>`}`);
    stagger(view.querySelector("#msgs"));
    view.querySelector("#reply")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const body = view.querySelector("#text").value.trim();
      if (!body) return;
      const stop = busy(view.querySelector("#send"));
      try { draw(await supportApi.reply(id, body)); window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" }); }
      catch (err) { stop(); toast(err.message, "error"); }
    });
  };
  try { const t = await supportApi.ticket(id); if (ctx.isActive()) draw(t); } catch (err) {
    view.innerHTML = String(errorState(err));
    view.querySelector("#retry-btn").onclick = () => ticket(ctx);
  }
}
