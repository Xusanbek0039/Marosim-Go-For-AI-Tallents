import { auth, getServer, joins, provider as api } from "../api.js";
import { applyTheme, logout } from "../app.js";
import { CATEGORIES, DECOR, PUBLICATION, REGIONS, ROLES, can, categoryLabel, currentProvider, invalidateProviders, rememberProvider } from "../provider.js";
import {
  badge, busy, confirmSheet, emptyState, errorState, field, formatMoney, formatPhone, html, icon, img, initials, normalizePhone, raw,
  showFieldErrors, skeletonCards, stagger, toast,
} from "../ui.js";
import { bindJoinCancels, joinRequestsHtml } from "./start.js";

const inputCls = "w-full px-gutter-md py-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md outline-none focus:border-brand-pink focus:ring-2 focus:ring-brand-pink/30";

const item = (go, ic, title, sub, extra = "") => html`<button data-go="${go}" class="pressable w-full text-left p-gutter-md flex items-center gap-gutter-md">
  <div class="w-10 h-10 rounded-full bg-light-surface-container flex items-center justify-center shrink-0">${icon(ic, "text-brand-pink")}</div>
  <span class="min-w-0 flex-1"><span class="block font-title text-title-sm">${title}</span><span class="block font-body text-body-sm text-light-outline truncate">${sub}</span></span>
  ${extra}${icon("chevron_right", "text-light-outline")}
</button>`;

export async function render(ctx) {
  const { view, nav } = ctx;
  view.innerHTML = String(skeletonCards(3, "h-28"));
  try {
    const [p, me, mine] = await Promise.all([currentProvider(), auth.me().catch(() => auth.cachedMe()), joins.mine().catch(() => [])]);
    if (!ctx.isActive()) return;
    const [pubLabel, pubTone] = PUBLICATION[p.publication_status] || ["", "neutral"];
    const dark = document.documentElement.classList.contains("dark");
    const pendingMine = mine.filter((r) => r.status === "PENDING");
    view.innerHTML = String(html`
      <section class="anim-scale-in bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-gutter-lg flex items-center gap-gutter-md">
        <div class="w-14 h-14 rounded-full grad-br text-light-on-primary flex items-center justify-center font-headline text-headline-md shrink-0">${initials(me?.first_name, me?.last_name)}</div>
        <div class="min-w-0 flex-1">
          <p class="font-headline text-headline-md truncate">${me?.full_name || "—"}</p>
          <p class="font-body text-body-sm text-light-outline">${formatPhone(me?.phone_number)}</p>
        </div>
        ${badge(ROLES[p.membership_role]?.[0] || p.membership_role, p.membership_role === "OWNER" ? "brand" : "neutral")}
      </section>

      <section class="anim-fade-up rounded-xl overflow-hidden border border-light-outline-variant bg-light-surface-container-lowest">
        <div class="relative h-32 bg-light-surface-container">${img(p.cover_image, p.name, "w-full h-full object-cover")}
          <div class="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent"></div>
          <div class="absolute bottom-gutter-sm left-gutter-md right-gutter-md text-white flex items-end justify-between gap-gutter-sm">
            <div class="min-w-0"><p class="font-headline text-headline-md truncate">${p.name}</p><p class="font-body text-body-sm opacity-90 truncate">${categoryLabel(p)} · ${REGIONS[p.region] || ""}</p></div>
            ${badge(pubLabel, pubTone)}
          </div>
        </div>
        <div class="divide-y divide-light-outline-variant">
          ${item("business", "storefront", "Biznes ma'lumotlari", `${formatMoney(p.base_price)} dan · kuniga ${p.daily_capacity} ta buyurtma`)}
          ${item("gallery", "photo_library", "Rasmlar", `${(p.images || []).length} ta rasm — mijozlar katalogda ko'radi`)}
          ${item("team", "groups", "Jamoa", `Guruh ID: ${p.join_code || "—"}`)}
        </div>
      </section>

      <section class="flex flex-col gap-gutter-sm">
        <span class="font-label text-label-sm text-light-outline">GURUHGA QO'SHILISH</span>
        <div class="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden">
          ${item("join", "group_add", "Guruhga qo'shilish", "Boshqa kortej / jamoaning 6 xonali ID raqami bilan", pendingMine.length ? badge(`${pendingMine.length} kutilmoqda`, "warning") : "")}
        </div>
        <div id="mine">${mine.length ? joinRequestsHtml(mine.slice(0, 5)) : ""}</div>
      </section>

      <section class="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg divide-y divide-light-outline-variant overflow-hidden">
        ${item("notifications", "notifications", "Bildirishnomalar", "Yangi buyurtmalar va jamoa xabarlari")}
        <button id="theme" class="pressable w-full text-left p-gutter-md flex items-center gap-gutter-md">
          <div class="w-10 h-10 rounded-full bg-light-surface-container flex items-center justify-center shrink-0">${icon(dark ? "light_mode" : "dark_mode", "text-brand-pink")}</div>
          <span class="flex-1 font-title text-title-sm">${dark ? "Kunduzgi mavzu" : "Tungi mavzu"}</span>
        </button>
        ${item("server", "dns", "Server", getServer().replace(/^https?:\/\//, ""))}
      </section>
      <button id="logout" class="pressable w-full py-gutter-md rounded-md bg-light-surface-container-high border border-light-outline-variant text-light-error font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("logout", "text-title-sm")} Hisobdan chiqish</button>
      <p class="text-center font-body text-[12px] text-light-outline">MarosimGo Xizmat · 1.0</p>`);
    view.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => nav(b.dataset.go)));
    bindJoinCancels(view.querySelector("#mine"), () => render(ctx));
    view.querySelector("#theme").onclick = () => { applyTheme(!dark); render(ctx); };
    view.querySelector("#logout").onclick = async () => { if (await confirmSheet("Hisobdan chiqasizmi?", "Qayta kirish uchun telefon raqam va parol kerak bo'ladi.", "Chiqish", true)) logout(); };
  } catch (err) {
    if (!ctx.isActive()) return;
    view.innerHTML = String(errorState(err));
    view.querySelector("#retry-btn").onclick = () => render(ctx);
  }
}

/* -------------------------------------------------------------- business */
export async function business(ctx) {
  const { view, back } = ctx;
  view.innerHTML = String(skeletonCards(2, "h-40"));
  const p = await currentProvider(true);
  if (!ctx.isActive()) return;
  const edit = can(p, "EDIT_PROFILE");
  const decor = DECOR.includes(p.category);
  const other = p.category === "HOME_DECOR" ? "BIRTHDAY_DECOR" : "HOME_DECOR";
  const dis = edit ? "" : " disabled";
  view.innerHTML = String(html`
    <label class="relative block h-40 rounded-xl overflow-hidden bg-light-surface-container ${edit ? "pressable" : ""}">
      ${img(p.cover_image, p.name, "w-full h-full object-cover")}
      ${edit ? html`<span class="absolute bottom-gutter-sm right-gutter-sm px-gutter-md py-gutter-xs rounded-full bg-black/55 text-white font-label text-label-sm flex items-center gap-1">${icon("photo_camera", "text-[18px]")} Muqova rasmi</span>
      <input id="cover" type="file" accept="image/*" class="hidden" />` : ""}
    </label>
    <form id="biz" class="anim-fade-up bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-md" novalidate>
      ${field("name", "Nomi", dis, p.name)}
      <div class="flex items-center gap-gutter-sm p-gutter-md rounded-md bg-light-surface-container-low">${icon(CATEGORIES[p.category]?.icon || "storefront", "text-brand-pink", true)}<span class="font-title text-title-sm">${CATEGORIES[p.category]?.long}</span></div>
      ${decor ? html`<label class="flex items-start gap-gutter-sm p-gutter-md rounded-md bg-light-surface-container-low">
        <input id="both" type="checkbox" ${raw(p.extra_category ? "checked" : "")}${raw(dis)} class="mt-1 w-5 h-5" />
        <span class="font-body text-body-sm"><b class="font-title">${CATEGORIES[other].long}</b> ham qilaman</span>
      </label>` : ""}
      <label class="flex flex-col gap-gutter-xs">
        <span class="font-label text-label-sm text-light-outline">Tavsif</span>
        <textarea id="description" rows="4"${raw(dis)} class="${inputCls}" placeholder="Mijozlarga o'zingiz haqingizda">${p.description || ""}</textarea>
      </label>
      <label class="flex flex-col gap-gutter-xs">
        <span class="font-label text-label-sm text-light-outline">Viloyat</span>
        <select id="region"${raw(dis)} class="${inputCls}">${Object.entries(REGIONS).map(([k, v]) => html`<option value="${k}" ${raw(k === p.region ? "selected" : "")}>${v}</option>`)}</select>
      </label>
      ${field("district", "Tuman / shahar", dis, p.district || "")}
      ${field("address", "Manzil", dis, p.address || "")}
      ${field("phone_number", "Buyurtma uchun telefon", `type="tel" inputmode="tel"${dis}`, p.phone_number || "")}
      <div class="grid grid-cols-2 gap-gutter-sm">
        ${field("base_price", "Boshlang'ich narx", `inputmode="numeric"${dis}`, Math.round(p.base_price || 0))}
        ${field("daily_capacity", "Kuniga nechta buyurtma", `type="number" inputmode="numeric" min="1"${dis}`, p.daily_capacity || 1)}
      </div>
      ${edit ? html`<button id="save" class="pressable w-full py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("check", "text-title-sm")} Saqlash</button>`
        : html`<p class="font-body text-body-sm text-light-outline text-center">Faqat boshliq yoki menejer o'zgartira oladi.</p>`}
    </form>`);
  view.querySelector("#cover")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try { const saved = await api.uploadCover(p.id, file); rememberProvider(saved); toast("Muqova yangilandi", "success"); business(ctx); } catch (err) { toast(err.message, "error"); }
  });
  const form = view.querySelector("#biz");
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!edit) return;
    const val = (id) => view.querySelector(`#${id}`)?.value.trim() ?? "";
    const body = {
      name: val("name"), description: val("description"), region: val("region"), district: val("district"), address: val("address"),
      phone_number: normalizePhone(val("phone_number")), base_price: val("base_price").replace(/\D/g, "") || "0",
      daily_capacity: Number(val("daily_capacity")) || 1,
    };
    if (decor) body.extra_category = view.querySelector("#both").checked ? other : "";
    const stop = busy(view.querySelector("#save"));
    try {
      const saved = await api.update(p.id, body);
      rememberProvider(saved);
      invalidateProviders();
      toast("Saqlandi", "success");
      back();
    } catch (err) { stop(); if (!showFieldErrors(view, err)) toast(err.message, "error"); }
  };
}

/* --------------------------------------------------------------- gallery */
export async function gallery(ctx) {
  const { view } = ctx;
  view.innerHTML = String(skeletonCards(2, "h-40"));
  const p = await currentProvider(true);
  if (!ctx.isActive()) return;
  const edit = can(p, "EDIT_PROFILE");
  const images = p.images || [];
  view.innerHTML = String(html`
    <p class="font-body text-body-sm text-light-outline">Ishlaringizdan rasmlar: mijozlar katalogda shularni ko'rib tanlaydi.</p>
    ${edit ? html`<label class="pressable w-full py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("add_photo_alternate", "text-title-sm")} Rasm qo'shish<input id="add" type="file" accept="image/*" multiple class="hidden" /></label>` : ""}
    <div id="grid">${images.length
      ? html`<div class="grid grid-cols-2 gap-gutter-sm">${images.map((im) => html`<div class="relative aspect-square rounded-lg overflow-hidden bg-light-surface-container">
          ${img(im.image, "", "w-full h-full object-cover")}
          ${edit ? html`<button data-del="${im.id}" aria-label="O'chirish" class="pressable absolute top-1 right-1 w-8 h-8 rounded-full bg-black/55 text-white flex items-center justify-center">${icon("delete", "text-[18px]")}</button>` : ""}
        </div>`)}</div>`
      : emptyState("photo_library", "Rasm yo'q", "Birinchi rasmlaringizni qo'shing.")}</div>`);
  stagger(view.querySelector("#grid > div"));
  const reload = () => { invalidateProviders(); gallery(ctx); };
  view.querySelector("#add")?.addEventListener("change", async (e) => {
    const files = [...(e.target.files || [])];
    if (!files.length) return;
    toast("Yuklanmoqda…");
    try { for (const f of files) await api.uploadImage(p.id, f); toast("Rasmlar qo'shildi", "success"); reload(); } catch (err) { toast(err.message, "error"); reload(); }
  });
  view.querySelectorAll("[data-del]").forEach((b) => (b.onclick = async () => {
    if (!(await confirmSheet("Rasmni o'chirasizmi?", "Katalogdan ham olib tashlanadi.", "O'chirish", true))) return;
    try { await api.deleteImage(p.id, b.dataset.del); toast("O'chirildi"); reload(); } catch (err) { toast(err.message, "error"); }
  }));
}

