/** Kortejda — mashinalar (imkoniyatlari bilan) va paketlar; dekoratsiyada — paketlar (tur bo'yicha). */
import { carPath, packagePath, provider as api, uploadTo } from "../api.js";
import {
  badge, busy, confirmSheet, emptyState, errorState, field, formatMoney, html, icon, img, raw, sheet, showFieldErrors,
  skeletonCards, stagger, toast,
} from "../ui.js";
import { CATEGORIES, FEATURES, can, currentProvider, isKortej } from "../provider.js";
import { featureChips } from "./orders.js";

let tab = null; // "cars" | "packages"
let kindFilter = "";
const inputCls = "w-full px-gutter-md py-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md outline-none focus:border-brand-pink focus:ring-2 focus:ring-brand-pink/30";

const fileField = (label, current) => html`<label class="flex items-center gap-gutter-md p-gutter-sm rounded-md border border-dashed border-light-outline-variant bg-light-surface-container-low pressable">
  <div class="w-16 h-16 rounded-md overflow-hidden bg-light-surface-container shrink-0">${current ? img(current, "", "w-full h-full object-cover") : html`<div class="w-full h-full flex items-center justify-center">${icon("add_photo_alternate", "text-light-outline")}</div>`}</div>
  <span class="flex-1 min-w-0"><span class="block font-title text-title-sm">${label}</span><span id="file-name" class="block font-body text-body-sm text-light-outline truncate">${current ? "Almashtirish uchun bosing" : "Galereyadan tanlang"}</span></span>
  <input id="f-image" type="file" accept="image/*" class="hidden" />
</label>`;

export async function render(ctx) {
  const { view } = ctx;
  view.innerHTML = String(skeletonCards(3, "h-40"));
  let p;
  try { p = await currentProvider(); } catch (err) {
    view.innerHTML = String(errorState(err));
    view.querySelector("#retry-btn").onclick = () => render(ctx);
    return;
  }
  const kortej = isKortej(p);
  if (!kortej) tab = "packages";
  else tab = tab || "cars";
  const manage = can(p, "MANAGE_PACKAGES");
  // Kortejda har bir a'zo o'z mashinasini qo'shadi; paketlarni faqat boshliq boshqaradi.
  const canAdd = () => (tab === "cars" ? can(p, "VIEW") && p.is_active !== false : manage);

  const draw = async () => {
    let rows;
    try {
      rows = tab === "cars" ? await api.cars(p.id) : await api.packages(p.id);
    } catch (err) {
      if (!ctx.isActive()) return;
      view.innerHTML = String(errorState(err));
      view.querySelector("#retry-btn").onclick = draw;
      return;
    }
    if (!ctx.isActive()) return;
    const two = (p.categories || []).length > 1;
    const shown = tab === "packages" && kindFilter ? rows.filter((x) => !x.category || x.category === kindFilter) : rows;
    view.innerHTML = String(html`
      <div class="flex items-end justify-between gap-gutter-sm">
        <div class="flex flex-col gap-gutter-xs">
          <h1 class="font-headline text-headline-lg">${tab === "cars" ? "Mashinalar" : "Paketlar"}</h1>
          <p class="font-body text-body-sm text-light-outline">${tab === "cars" ? "Har bir a'zo o'z mashinasini qo'shadi: rusumi, rasmi va imkoniyatlari (sirena, migalka…)" : "Mijozlar tanlaydigan tayyor to'plamlar"}</p>
        </div>
        ${canAdd() ? html`<button id="add" class="pressable w-11 h-11 rounded-full grad text-light-on-primary inline-flex items-center justify-center shadow-lg" aria-label="Qo'shish">${icon("add", "text-title-lg")}</button>` : ""}
      </div>
      ${kortej ? html`<div class="grid grid-cols-2 gap-gutter-xs p-1 rounded-lg bg-light-surface-container">
        ${[["cars", "Mashinalar", "directions_car"], ["packages", "Paketlar", "redeem"]].map(([k, l, ic]) => html`<button data-tab="${k}" class="pressable py-gutter-sm rounded-md font-label text-label-lg flex items-center justify-center gap-1 ${k === tab ? "bg-light-surface-container-lowest shadow" : "text-light-outline"}">${icon(ic, "text-title-sm", k === tab)} ${l}</button>`)}
      </div>` : ""}
      ${tab === "packages" && two ? html`<div class="flex gap-gutter-sm overflow-x-auto no-scrollbar -mx-page-margin px-page-margin">
        ${[["", "Hammasi"], ...p.categories.map((c) => [c, CATEGORIES[c].label])].map(([k, l]) => html`<button data-kind="${k}" class="pressable shrink-0 px-gutter-md py-gutter-xs rounded-full border font-label text-label-lg ${k === kindFilter ? "bg-light-on-surface text-light-surface border-light-on-surface" : "bg-light-surface-container-lowest border-light-outline-variant"}">${l}</button>`)}
      </div>` : ""}
      <div id="list">${shown.length
        ? html`<div class="flex flex-col gap-gutter-md">${shown.map((x) => (tab === "cars" ? carCard(x) : packageCard(x, p, manage)))}</div>`
        : emptyState(tab === "cars" ? "directions_car" : "redeem", tab === "cars" ? "Mashina qo'shilmagan" : "Paket yo'q",
          tab === "cars" ? "O'z mashinangizni qo'shing: mijoz nechta mashina va qanday imkoniyatlar kerakligini belgilaydi, guruh esa qaysi mashinalar chiqishini hal qiladi." : "Paket qo'shing: nomi, narxi va ichiga nimalar kirishi.")}</div>`);
    stagger(view.querySelector("#list > div"));
    view.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => { tab = b.dataset.tab; draw(); }));
    view.querySelectorAll("[data-kind]").forEach((b) => (b.onclick = () => { kindFilter = b.dataset.kind; draw(); }));
    view.querySelector("#add")?.addEventListener("click", () => (tab === "cars" ? editCar(p, null, draw) : editPackage(p, null, draw)));
    view.querySelectorAll("[data-edit]").forEach((b) => (b.onclick = () => {
      const x = rows.find((r) => r.id === b.dataset.edit);
      if (tab === "cars") editCar(p, x, draw); else editPackage(p, x, draw);
    }));
  };
  draw();
}

function carCard(c) {
  const manage = c.can_edit;
  return html`<article class="card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden ${c.is_active ? "" : "opacity-60"}">
    <div class="relative h-40 bg-light-surface-container">${img(c.image, `${c.brand} ${c.model}`, "w-full h-full object-cover img-zoom")}
      <span class="absolute top-gutter-sm left-gutter-sm px-gutter-sm py-[2px] rounded-full bg-black/55 text-white font-label text-label-sm">${formatMoney(c.hourly_price)} / soat</span>
      ${c.is_active ? "" : html`<span class="absolute top-gutter-sm right-gutter-sm">${badge("Yashirin", "neutral")}</span>`}
    </div>
    <div class="p-gutter-md flex flex-col gap-gutter-xs">
      <div class="flex items-start justify-between gap-gutter-sm">
        <div class="min-w-0"><p class="font-title text-title-md truncate">${c.brand} ${c.model}</p>
          <p class="font-body text-body-sm text-light-outline">${[c.color, c.year, c.seats ? `${c.seats} o'rin` : "", `kamida ${c.min_hours} soat`, c.with_driver ? "haydovchi bilan" : ""].filter(Boolean).join(" · ")}</p>
          ${c.owner_name ? html`<p class="font-label text-[12px] text-light-on-surface-variant flex items-center gap-1">${icon("person", "text-[14px]")} ${c.owner_name}</p>` : ""}</div>
        ${manage ? html`<button data-edit="${c.id}" aria-label="Tahrirlash" class="pressable w-9 h-9 rounded-full bg-light-surface-container border border-light-outline-variant flex items-center justify-center shrink-0">${icon("edit", "text-title-sm")}</button>` : ""}
      </div>
      ${featureChips(c.features, false)}
      ${c.decoration_included ? html`<p class="font-body text-[12px] text-light-tertiary flex items-center gap-1">${icon("local_florist", "text-[16px]")} Bezak narxga kiradi</p>` : ""}
    </div>
  </article>`;
}

function packageCard(x, p, manage) {
  return html`<article class="card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden flex ${x.is_active ? "" : "opacity-60"}">
    <div class="w-28 shrink-0 bg-light-surface-container">${img(x.image, x.name, "w-full h-full object-cover min-h-[112px]")}</div>
    <div class="p-gutter-md flex-1 min-w-0 flex flex-col gap-gutter-xs">
      <div class="flex items-start justify-between gap-gutter-xs">
        <p class="font-title text-title-sm">${x.name}</p>
        ${manage ? html`<button data-edit="${x.id}" aria-label="Tahrirlash" class="pressable w-8 h-8 rounded-full bg-light-surface-container border border-light-outline-variant flex items-center justify-center shrink-0">${icon("edit", "text-[18px]")}</button>` : ""}
      </div>
      <p class="font-mono text-mono-sm text-brand-pink">${formatMoney(x.price)}${x.price_unit === "HOURLY" ? " / soat" : ""}</p>
      ${x.includes?.length ? html`<p class="font-body text-[12px] text-light-outline">${x.includes.join(" · ")}</p>` : ""}
      <div class="flex flex-wrap gap-1">
        ${(p.categories || []).length > 1 ? badge(x.category ? CATEGORIES[x.category].label : "Ikkalasiga", "brand") : ""}
        ${x.is_active ? "" : badge("Yashirin", "neutral")}
      </div>
    </div>
  </article>`;
}

function bindFile(s) {
  let file = null;
  const input = s.el.querySelector("#f-image");
  input?.addEventListener("change", () => {
    file = input.files?.[0] || null;
    const n = s.el.querySelector("#file-name");
    if (n && file) n.textContent = file.name;
  });
  return () => file;
}

const check = (id, label, on) => html`<label class="flex items-center gap-gutter-sm py-gutter-xs">
  <input id="${id}" type="checkbox" ${raw(on ? "checked" : "")} class="w-5 h-5" /><span class="font-body text-body-md">${label}</span></label>`;

/* ------------------------------------------------------------------ cars */
function editCar(p, c, done) {
  const feats = new Set(c?.features || []);
  const s = sheet(c ? "Mashinani tahrirlash" : "Mashina qo'shish", html`<form id="car" class="flex flex-col gap-gutter-md" novalidate>
    ${fileField("Mashina rasmi", c?.image)}
    <div class="grid grid-cols-2 gap-gutter-sm">
      ${field("brand", "Marka", 'placeholder="Chevrolet"', c?.brand || "")}
      ${field("model", "Rusum (model)", 'placeholder="Malibu 2"', c?.model || "")}
      ${field("color", "Rangi", 'placeholder="Oq"', c?.color || "")}
      ${field("year", "Yili", 'type="number" inputmode="numeric" placeholder="2023"', c?.year || "")}
      ${field("seats", "O'rinlar", 'type="number" inputmode="numeric"', c?.seats || 4)}
      ${field("min_hours", "Kamida (soat)", 'type="number" inputmode="numeric"', c?.min_hours || 3)}
    </div>
    ${field("hourly_price", "Soatlik narx (so'm)", 'inputmode="numeric" placeholder="250000"', c ? Math.round(c.hourly_price) : "")}
    <div class="flex flex-col gap-gutter-xs">
      <span class="font-label text-label-sm text-light-outline">Imkoniyatlar</span>
      <div class="flex flex-wrap gap-gutter-xs">${Object.entries(FEATURES).map(([k, [label, ic]]) => html`<button type="button" data-feat="${k}" class="pressable px-gutter-md py-gutter-xs rounded-full border font-label text-label-lg flex items-center gap-1 ${feats.has(k) ? "border-brand-pink bg-light-surface-container-low text-brand-pink" : "border-light-outline-variant bg-light-surface-container-lowest"}">${icon(ic, "text-[18px]")}${label}</button>`)}</div>
    </div>
    <div>
      ${check("with_driver", "Haydovchi bilan", c ? c.with_driver : true)}
      ${check("decoration_included", "Gul / lenta bezagi narxga kiradi", c?.decoration_included)}
      ${check("is_active", "Mijozlarga ko'rinadi", c ? c.is_active : true)}
    </div>
    <button id="save" class="pressable w-full py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("check", "text-title-sm")} Saqlash</button>
    ${c ? html`<button type="button" id="del" class="pressable w-full py-gutter-sm rounded-md text-light-error font-label text-label-lg">Mashinani o'chirish</button>` : ""}
  </form>`);
  const file = bindFile(s);
  s.el.querySelectorAll("[data-feat]").forEach((b) => (b.onclick = () => {
    const k = b.dataset.feat;
    if (feats.has(k)) feats.delete(k); else feats.add(k);
    const on = feats.has(k);
    b.classList.toggle("border-brand-pink", on); b.classList.toggle("text-brand-pink", on);
    b.classList.toggle("bg-light-surface-container-low", on); b.classList.toggle("border-light-outline-variant", !on);
  }));
  s.el.querySelector("#car").onsubmit = async (e) => {
    e.preventDefault();
    const val = (id) => s.el.querySelector(`#${id}`).value.trim();
    const num = (id) => (val(id) ? Number(val(id).replace(/\D/g, "")) : null);
    const body = {
      brand: val("brand"), model: val("model"), color: val("color"), year: num("year"), seats: num("seats") || 4,
      min_hours: num("min_hours") || 1, hourly_price: String(num("hourly_price") || 0), features: [...feats],
      with_driver: s.el.querySelector("#with_driver").checked, decoration_included: s.el.querySelector("#decoration_included").checked,
      is_active: s.el.querySelector("#is_active").checked,
    };
    if (!body.brand || !body.model) { showFieldErrors(s.el, { fieldErrors: { brand: body.brand ? "" : "Markani kiriting.", model: body.model ? "" : "Modelni kiriting." } }); return; }
    const stop = busy(s.el.querySelector("#save"));
    try {
      const saved = c ? await api.updateCar(p.id, c.id, body) : await api.addCar(p.id, body);
      if (file()) await uploadTo(carPath(p.id, saved.id), "image", file());
      toast("Saqlandi", "success");
      s.close();
      done();
    } catch (err) { stop(); if (!showFieldErrors(s.el, err)) toast(err.message, "error"); }
  };
  s.el.querySelector("#del")?.addEventListener("click", async (e) => {
    if (!(await confirmSheet("Mashinani o'chirasizmi?", `${c.brand} ${c.model} ro'yxatdan olib tashlanadi. Oldingi buyurtmalar saqlanib qoladi.`, "O'chirish", true))) return;
    const stop = busy(e.currentTarget);
    try { await api.deleteCar(p.id, c.id); toast("O'chirildi"); s.close(); done(); } catch (err) { stop(); toast(err.message, "error"); }
  });
}

/* -------------------------------------------------------------- packages */
function editPackage(p, x, done) {
  const cats = p.categories || [p.category];
  const s = sheet(x ? "Paketni tahrirlash" : "Paket qo'shish", html`<form id="pkg" class="flex flex-col gap-gutter-md" novalidate>
    ${fileField("Paket rasmi", x?.image)}
    ${field("name", "Nomi", 'placeholder="«Jannatim onam» tug\'ilgan kun"', x?.name || "")}
    ${field("description", "Qisqacha tavsif", 'placeholder="Ism yozuvi, shar arka va tort stoli"', x?.description || "")}
    <div class="grid grid-cols-2 gap-gutter-sm">
      ${field("price", "Narx (so'm)", 'inputmode="numeric" placeholder="900000"', x ? Math.round(x.price) : "")}
      <label class="flex flex-col gap-gutter-xs">
        <span class="font-label text-label-sm text-light-outline">Narx turi</span>
        <select id="price_unit" class="${inputCls}">
          <option value="FIXED" ${raw(x?.price_unit !== "HOURLY" ? "selected" : "")}>Paket narxi</option>
          <option value="HOURLY" ${raw(x?.price_unit === "HOURLY" ? "selected" : "")}>Soatbay</option>
        </select>
      </label>
    </div>
    ${cats.length > 1 ? html`<label class="flex flex-col gap-gutter-xs">
      <span class="font-label text-label-sm text-light-outline">Qaysi marosim uchun</span>
      <select id="category" class="${inputCls}">
        <option value="">Ikkalasiga ham</option>
        ${cats.map((k) => html`<option value="${k}" ${raw(x?.category === k ? "selected" : "")}>${CATEGORIES[k].long}</option>`)}
      </select>
    </label>` : ""}
    <label class="flex flex-col gap-gutter-xs">
      <span class="font-label text-label-sm text-light-outline">Ichiga kiradi (har biri yangi qatorda)</span>
      <textarea id="includes" rows="4" placeholder="Shar arka&#10;Ism yozuvi&#10;Tort stoli bezagi" class="${inputCls}">${(x?.includes || []).join("\n")}</textarea>
    </label>
    ${check("is_active", "Mijozlarga ko'rinadi", x ? x.is_active : true)}
    <button id="save" class="pressable w-full py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("check", "text-title-sm")} Saqlash</button>
    ${x ? html`<button type="button" id="del" class="pressable w-full py-gutter-sm rounded-md text-light-error font-label text-label-lg">Paketni o'chirish</button>` : ""}
  </form>`);
  const file = bindFile(s);
  s.el.querySelector("#pkg").onsubmit = async (e) => {
    e.preventDefault();
    const val = (id) => s.el.querySelector(`#${id}`)?.value.trim() ?? "";
    const body = {
      name: val("name"),
      description: val("description"),
      price: String(Number(val("price").replace(/\D/g, "")) || 0),
      price_unit: val("price_unit"),
      includes: val("includes").split("\n").map((t) => t.trim()).filter(Boolean).slice(0, 30),
      is_active: s.el.querySelector("#is_active").checked,
    };
    if (cats.length > 1) body.category = val("category");
    if (!body.name) { showFieldErrors(s.el, { fieldErrors: { name: "Nomini kiriting." } }); return; }
    const stop = busy(s.el.querySelector("#save"));
    try {
      const saved = x ? await api.updatePackage(p.id, x.id, body) : await api.addPackage(p.id, body);
      if (file()) await uploadTo(packagePath(p.id, saved.id), "image", file());
      toast("Saqlandi", "success");
      s.close();
      done();
    } catch (err) { stop(); if (!showFieldErrors(s.el, err)) toast(err.message, "error"); }
  };
  s.el.querySelector("#del")?.addEventListener("click", async (e) => {
    if (!(await confirmSheet("Paketni o'chirasizmi?", `"${x.name}" katalogdan olib tashlanadi.`, "O'chirish", true))) return;
    const stop = busy(e.currentTarget);
    try { await api.deletePackage(p.id, x.id); toast("O'chirildi"); s.close(); done(); } catch (err) { stop(); toast(err.message, "error"); }
  });
}
