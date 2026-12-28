/**
 * AI kiyib ko'rish (ilova ichida).
 *
 * Oqim: kiyim tanlash -> surat (kamera yoki galereya) -> rozilik -> backend `virtual-tryon/ai/render/`
 * -> AI natija (oldin / keyin). Natija serverda "Obrazlarim" ga avtomatik saqlanadi.
 * Foydalanuvchi surati serverda saqlanmaydi, faqat AI xizmatiga yuboriladi (backend shuni kafolatlaydi).
 */
import { tryon } from "../api.js";
import {
  busy, confirmSheet, emptyState, errorState, formatDate, formatMoney, html, icon, img, sheet, skeletonCards, stagger,
  toast,
} from "../ui.js";
import { openGuide } from "./guide.js";

const MAX_SIDE = 1280; // backend baribir 1024 px gacha kichraytiradi; trafikni tejash uchun telefonda siqamiz
const CONSENT_KEY = "mg_tryon_consent";

let aiEnabled = true; // status kelguncha bloklamaymiz; server baribir aniq xato qaytaradi
const listOf = (data) => (Array.isArray(data) ? data : data?.results || []);

// ------------------------------------------------------------------ katalog
// Tanlangan bo'lim va qidiruv "Obrazlarim" dan qaytganda ham saqlanadi.
const state = { category: "", q: "" };
let cache = null; // { at, garments, order }
const CACHE_MS = 5 * 60 * 1000;

/** Qidiruv uchun: katta-kichik harf va har xil tutuq belgilari (o' oʻ o‘) farq qilmasin. */
const fold = (v) => String(v || "").toLowerCase().replace(/['‘’ʻʼ`]/g, "");
const haystack = (g) => fold([g.name, g.category?.name, g.material, g.brand, ...(g.colors || []).map((c) => c.name)].join(" "));

async function loadCatalog() {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache;
  // Bo'limlar ro'yxati faqat tartib uchun kerak: kelmasa ham liboslar ko'rinaveradi.
  const [garments, cats] = await Promise.all([tryon.garments(), tryon.categories().catch(() => [])]);
  cache = { at: Date.now(), garments, order: listOf(cats).map((c) => c.slug) };
  return cache;
}

/** Faqat ichida libosi bor bo'limlar, server tartibida; soni ro'yxatdagi haqiqiy liboslar soni. */
function groupCategories({ garments, order }) {
  const map = new Map();
  for (const g of garments) {
    const c = g.category;
    if (!c) continue;
    if (!map.has(c.slug)) map.set(c.slug, { slug: c.slug, name: c.name, count: 0, cover: g.cover_image || g.ai_reference_image });
    map.get(c.slug).count += 1;
  }
  const rank = (c) => { const i = order.indexOf(c.slug); return i < 0 ? order.length : i; };
  return [...map.values()].sort((a, b) => rank(a) - rank(b));
}

const garmentCard = (g, showCategory) => html`<button type="button" data-g="${g.id}" class="card pressable text-left bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden flex flex-col">
  <span class="relative block w-full aspect-[3/4] bg-white"><span class="absolute inset-2">${img(g.cover_image || g.ai_reference_image, g.name, "w-full h-full object-contain", 180)}</span></span>
  <span class="flex-1 w-full p-gutter-md flex flex-col gap-0.5 border-t border-light-outline-variant">
    ${showCategory && g.category ? html`<span class="font-body text-body-sm text-light-outline truncate">${g.category.name}</span>` : ""}
    <span class="font-title text-title-sm line-clamp-2">${g.name}</span>
    <span class="mt-auto pt-gutter-xs font-label text-label-lg text-light-secondary tabular-nums">${g.price ? formatMoney(g.price) : g.studio_name || ""}</span>
  </span>
</button>`;

export async function render(ctx) {
  const { view, nav } = ctx;
  const topBtn = "pressable flex items-center justify-center gap-gutter-xs px-gutter-sm h-12 rounded-md bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-lg";

  view.innerHTML = String(html`
    <section class="anim-fade-up flex flex-col gap-gutter-md">
      <div class="grid grid-cols-2 gap-gutter-sm">
        <button id="guide" class="${topBtn}">${icon("play_circle", "text-title-md text-brand-orange", true)} Qanday ishlaydi?</button>
        <button id="looks" class="${topBtn}">${icon("photo_library", "text-title-md text-brand-orange")} Obrazlarim</button>
      </div>
      <div id="status" class="empty:hidden"></div>
      <div class="relative flex items-center">
        ${icon("search", "text-light-outline absolute left-3 pointer-events-none")}
        <input id="q" type="search" enterkeyhint="search" aria-label="Libos qidirish" placeholder="Libos nomi, rangi yoki matosi" value="${state.q}" class="w-full pl-10 pr-gutter-lg py-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface placeholder-light-outline font-body text-body-md outline-none focus:border-brand-pink focus:ring-2 focus:ring-brand-pink/30" />
      </div>
    </section>
    <div id="cats" class="hidden sticky z-20 -mx-page-margin bg-light-surface flex items-center"></div>
    <section id="list" class="flex flex-col gap-gutter-md">
      <p id="count" class="flex items-center justify-between font-body text-body-sm text-light-outline empty:hidden" aria-live="polite"></p>
      <div id="grid" class="grid grid-cols-2 gap-gutter-md"></div>
    </section>
  `);
  const $ = (sel) => view.querySelector(sel);
  $("#looks").onclick = () => nav("looks");
  $("#guide").onclick = () => openGuide();

  const bar = $("#cats");
  const grid = $("#grid");
  const header = document.querySelector("#app header");
  bar.style.top = `${(header?.offsetHeight || 0) - 1}px`;
  let quota = "";
  let data = null;
  let cats = [];

  tryon.status().then((st) => {
    aiEnabled = st.enabled;
    if (!ctx.isActive()) return;
    const q = st.quota || {};
    if (!st.enabled) {
      $("#status").innerHTML = String(html`<p class="flex items-center gap-gutter-sm p-gutter-md rounded-md bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm text-light-error">${icon("info", "text-title-md")} AI kiyib ko'rish hozircha yoqilmagan</p>`);
    } else if (q.photo_limit) {
      quota = `AI limiti: ${q.photo_left}/${q.photo_limit}`;
      if (data) draw();
    }
  }).catch(() => {});

  function drawCategories() {
    bar.classList.toggle("hidden", cats.length < 2);
    const chip = (slug, name, count) => html`<button type="button" data-cat="${slug}" class="pressable shrink-0 h-11 px-gutter-lg rounded-full border font-label text-label-lg flex items-center gap-gutter-xs">${name}<span class="opacity-70 tabular-nums">${count}</span></button>`;
    bar.innerHTML = String(html`
      <button type="button" id="all-cats" aria-label="Barcha bo'limlar" class="pressable shrink-0 w-11 h-11 ml-page-margin my-gutter-sm rounded-full bg-light-surface-container-high border border-light-outline-variant flex items-center justify-center">${icon("grid_view", "text-title-md")}</button>
      <div id="chips" class="flex-1 min-w-0 flex gap-gutter-sm overflow-x-auto no-scrollbar px-gutter-md py-gutter-sm" style="-webkit-mask-image:linear-gradient(90deg,transparent,#000 12px);mask-image:linear-gradient(90deg,transparent,#000 12px)">
        ${chip("", "Barchasi", data.garments.length)}${cats.map((c) => chip(c.slug, c.name, c.count))}
      </div>`);
    bar.querySelectorAll("[data-cat]").forEach((b) => (b.onclick = () => pick(b.dataset.cat)));
    bar.querySelector("#all-cats").onclick = categorySheet;
    paintCategories(false);
  }

  /** Tugmalar qayta chizilmaydi (qator boshiga sakramasin), tanlangani qator o'rtasiga suriladi. */
  function paintCategories(smooth = true) {
    const chips = bar.querySelector("#chips");
    chips?.querySelectorAll("[data-cat]").forEach((b) => {
      const on = b.dataset.cat === state.category;
      b.setAttribute("aria-pressed", String(on));
      for (const c of ["grad", "text-light-on-primary", "border-transparent"]) b.classList.toggle(c, on);
      for (const c of ["bg-light-surface-container-lowest", "border-light-outline-variant"]) b.classList.toggle(c, !on);
      if (on) chips.scrollTo({ left: b.offsetLeft - chips.offsetLeft - (chips.clientWidth - b.offsetWidth) / 2, behavior: smooth ? "smooth" : "auto" });
    });
  }

  function pick(slug) {
    state.category = slug;
    paintCategories();
    draw();
    // Pastga tushib turib bo'lim almashtirilsa, yangi ro'yxat boshidan ko'rinsin.
    const top = $("#list").getBoundingClientRect().top + window.scrollY - (header?.offsetHeight || 0) - bar.offsetHeight;
    if (window.scrollY > top) window.scrollTo(0, top);
  }

  function categorySheet() {
    const tile = (slug, name, count, cover) => {
      const on = slug === state.category;
      return html`<button type="button" data-pick="${slug}" aria-pressed="${String(on)}" class="pressable flex items-center gap-gutter-sm p-gutter-sm rounded-lg border-2 text-left ${on ? "border-light-secondary bg-light-surface-container-low" : "border-light-outline-variant bg-light-surface-container-lowest"}">
        <span class="shrink-0 w-14 h-[72px] rounded-md overflow-hidden bg-white flex items-center justify-center">${cover ? img(cover, "", "w-full h-full object-contain", 56) : icon("apps", "text-[#640023]")}</span>
        <span class="min-w-0 flex flex-col"><span class="font-title text-label-lg break-words">${name}</span><span class="font-body text-body-sm text-light-outline">${count} ta</span></span>
      </button>`;
    };
    const s = sheet("Bo'limlar", html`<div class="grid gap-gutter-sm" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr))">${tile("", "Barchasi", data.garments.length)}${cats.map((c) => tile(c.slug, c.name, c.count, c.cover))}</div>`);
    s.el.querySelectorAll("[data-pick]").forEach((b) => (b.onclick = () => { s.close(); pick(b.dataset.pick); }));
  }

  function draw() {
    const words = fold(state.q).split(/\s+/).filter(Boolean);
    const found = data.garments.filter((g) => (!state.category || g.category?.slug === state.category) && words.every((w) => haystack(g).includes(w)));
    $("#count").innerHTML = String(html`<span>${found.length} ta libos</span><span class="tabular-nums">${quota}</span>`);
    grid.className = found.length ? "grid grid-cols-2 gap-gutter-md" : "";
    if (!found.length) {
      const none = !data.garments.length;
      grid.innerHTML = String(none
        ? emptyState("checkroom", "Liboslar hali yo'q", "Tez orada AI bilan kiyib ko'rish mumkin bo'lgan liboslar qo'shiladi.")
        : emptyState("search_off", "Libos topilmadi", "Boshqa so'z yozing yoki hamma liboslarni ko'ring.",
          html`<button id="reset" class="pressable mt-gutter-sm px-gutter-lg py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg">Hammasini ko'rsatish</button>`));
      const reset = grid.querySelector("#reset");
      if (reset) reset.onclick = () => { state.q = ""; $("#q").value = ""; pick(""); };
      return;
    }
    grid.innerHTML = String(html`${found.map((g) => garmentCard(g, !state.category))}`);
    const byId = new Map(found.map((g) => [String(g.id), g]));
    grid.querySelectorAll("[data-g]").forEach((el) => (el.onclick = () => tryOnSheet(byId.get(el.dataset.g), nav)));
  }

  $("#q").oninput = (e) => { state.q = e.target.value.trim(); if (data) draw(); };
  $("#q").onkeydown = (e) => { if (e.key === "Enter") e.target.blur(); }; // klaviatura yopilsin

  async function load() {
    grid.className = "grid grid-cols-2 gap-gutter-md";
    grid.innerHTML = String(html`${[0, 1, 2, 3].map(() => html`<div class="skeleton h-72 w-full"></div>`)}`);
    try {
      const loaded = await loadCatalog();
      if (!ctx.isActive()) return;
      data = loaded;
      cats = groupCategories(data);
      if (!cats.some((c) => c.slug === state.category)) state.category = "";
      drawCategories();
      draw();
      stagger(grid);
      setTimeout(() => grid.classList.remove("stagger"), 1200); // keyingi filtrlar kutmasdan chiqsin
    } catch (err) {
      if (!ctx.isActive()) return;
      grid.className = "";
      grid.innerHTML = String(errorState(err));
      grid.querySelector("#retry-btn").onclick = load;
    }
  }
  load();
}

// --------------------------------------------------------- kiyib ko'rish oynasi
function tryOnSheet(garment, nav) {
  let photo = null;
  let photoUrl = null;
  const consented = () => localStorage.getItem(CONSENT_KEY) === "1";

  const s = sheet(garment.name, html`<div class="flex flex-col gap-gutter-md">
    <div class="grid grid-cols-2 gap-gutter-sm">
      <figure class="flex flex-col gap-gutter-xs">
        <div class="aspect-[3/4] rounded-lg overflow-hidden bg-light-surface-container border border-light-outline-variant">${img(garment.ai_reference_image || garment.cover_image, garment.name, "w-full h-full object-contain bg-white")}</div>
        <figcaption class="font-label text-label-sm text-light-outline text-center">Libos</figcaption>
      </figure>
      <figure class="flex flex-col gap-gutter-xs">
        <div id="photo-box" class="aspect-[3/4] rounded-lg overflow-hidden bg-light-surface-container border border-dashed border-light-outline-variant flex flex-col items-center justify-center gap-gutter-xs text-light-outline">
          ${icon("person", "text-headline-lg")}<span class="font-body text-body-sm px-gutter-sm text-center">Bo'yingiz to'liq ko'rinadigan surat</span>
        </div>
        <figcaption class="font-label text-label-sm text-light-outline text-center">Sizning suratingiz</figcaption>
      </figure>
    </div>
    <div class="grid grid-cols-2 gap-gutter-sm">
      <label class="pressable py-gutter-sm rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg flex items-center justify-center gap-gutter-xs">
        ${icon("photo_camera", "text-title-sm")} Kamera<input id="cam" type="file" accept="image/*" capture="user" class="hidden" />
      </label>
      <label class="pressable py-gutter-sm rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg flex items-center justify-center gap-gutter-xs">
        ${icon("image", "text-title-sm")} Galereya<input id="gal" type="file" accept="image/jpeg,image/png,image/webp" class="hidden" />
      </label>
    </div>
    <ul class="font-body text-body-sm text-light-on-surface-variant flex flex-col gap-1">
      <li class="flex gap-gutter-xs">${icon("check", "text-light-tertiary text-title-sm")} Yorug' joyda, oldindan, to'liq bo'y bilan</li>
      <li class="flex gap-gutter-xs">${icon("check", "text-light-tertiary text-title-sm")} Suratda faqat bitta odam bo'lsin</li>
    </ul>
    <label class="flex items-start gap-gutter-sm font-body text-body-sm text-light-on-surface-variant ${consented() ? "hidden" : ""}">
      <input id="consent" type="checkbox" class="mt-1 accent-[#9B4500]" ${consented() ? "checked" : ""} />
      <span>Suratim AI xizmatiga faqat shu natija uchun yuborilishiga roziman. MarosimGo suratimni saqlamaydi.</span>
    </label>
    <button id="go" disabled class="pressable w-full py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg flex items-center justify-center gap-gutter-xs opacity-50">${icon("auto_awesome", "text-title-sm", true)} AI bilan kiyib ko'rish</button>
    ${aiEnabled ? "" : html`<p class="font-body text-body-sm text-light-error text-center">AI kiyib ko'rish hozircha yoqilmagan. Keyinroq urinib ko'ring.</p>`}
    <div id="result"></div>
  </div>`, { onClose: () => photoUrl && URL.revokeObjectURL(photoUrl) });

  const root = s.el;
  const goBtn = root.querySelector("#go");
  const consentBox = root.querySelector("#consent");
  const refresh = () => {
    const ok = aiEnabled && Boolean(photo) && consentBox.checked;
    goBtn.disabled = !ok;
    goBtn.classList.toggle("opacity-50", !ok);
  };
  consentBox.onchange = refresh;

  const onPick = async (input) => {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    try {
      photo = await compress(file);
    } catch {
      toast("Rasmni o'qib bo'lmadi. Boshqa surat tanlang.", "error");
      return;
    }
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    photoUrl = URL.createObjectURL(photo);
    const box = root.querySelector("#photo-box");
    box.className = "aspect-[3/4] rounded-lg overflow-hidden bg-light-surface-container border border-light-outline-variant anim-scale-in";
    box.innerHTML = `<img src="${photoUrl}" alt="" class="w-full h-full object-cover" />`;
    root.querySelector("#result").innerHTML = "";
    refresh();
  };
  root.querySelector("#cam").onchange = (e) => onPick(e.target);
  root.querySelector("#gal").onchange = (e) => onPick(e.target);

  goBtn.onclick = async () => {
    localStorage.setItem(CONSENT_KEY, "1");
    const done = busy(goBtn);
    const result = root.querySelector("#result");
    result.innerHTML = String(html`<div class="anim-fade-up flex flex-col items-center gap-gutter-sm p-gutter-lg rounded-lg bg-light-surface-container-low border border-light-outline-variant text-center">
      <div class="w-14 h-14 rounded-full grad-br flex items-center justify-center anim-float">${icon("auto_awesome", "text-white", true)}</div>
      <p class="font-title text-title-sm">AI libosni kiydirmoqda…</p>
      <p class="font-body text-body-sm text-light-outline">Odatda 20–60 soniya. Oynani yopmang.</p>
    </div>`);
    result.scrollIntoView({ behavior: "smooth", block: "nearest" });
    try {
      const r = await tryon.render(garment.id, photo);
      result.innerHTML = String(html`<div class="anim-scale-in flex flex-col gap-gutter-sm">
        <div class="rounded-lg overflow-hidden border border-light-outline-variant bg-light-surface-container"><img src="${r.image}" alt="AI natija" class="w-full h-auto" /></div>
        <p class="font-body text-body-sm text-light-outline text-center">${icon("cloud_done", "text-light-tertiary text-title-sm")} "Obrazlarim" bo'limiga saqlandi</p>
        ${lookActions()}
        <button id="to-looks" class="pressable w-full py-gutter-sm rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg">Obrazlarimni ko'rish</button>
      </div>`);
      bindLookActions(result, r.look_id);
      result.querySelector("#to-looks").onclick = () => { s.close(); nav("looks"); };
      // Rasm yuklanmaguncha balandligi 0: kutmasak, natija ekran pastida qolib ketadi.
      await result.querySelector("img").decode().catch(() => {});
      result.scrollIntoView({ behavior: "smooth", block: "start" });
      toast("Tayyor!", "success");
    } catch (err) {
      result.innerHTML = "";
      toast(errorText(err), "error");
    } finally {
      done();
      refresh();
    }
  };
}

function errorText(err) {
  if (err?.status === 429) return err.message || "Bugungi AI limiti tugadi. Ertaga yoki Premium obuna bilan urinib ko'ring.";
  if (err?.code === "network_error") return "Internet aloqasini tekshiring va qayta urinib ko'ring.";
  if (err?.code === "validation_error") {
    const first = Object.values(err.fieldErrors)[0];
    if (first) return first;
  }
  return err?.message || "AI xizmati vaqtincha ishlamayapti.";
}

/** Telefondagi katta suratni MAX_SIDE gacha kichraytirib JPEG File qaytaradi (EXIF burilishi hisobga olinadi). */
async function compress(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    const k = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.naturalWidth * k);
    canvas.height = Math.round(image.naturalHeight * k);
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
    if (!blob) throw new Error("encode");
    return new File([blob], "photo.jpg", { type: "image/jpeg" });
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ------------------------------------------------------- galereya / ulashish
const lookActions = () => html`<div class="grid grid-cols-2 gap-gutter-sm">
  <button data-act="save" class="pressable py-gutter-sm rounded-md grad text-light-on-primary font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("download", "text-title-sm")} Galereyaga</button>
  <button data-act="share" class="pressable py-gutter-sm rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("share", "text-title-sm")} Ulashish</button>
</div>`;

function bindLookActions(root, lookId) {
  root.querySelectorAll("[data-act]").forEach((btn) => {
    btn.onclick = async () => {
      if (!lookId) return toast("Obraz topilmadi", "error");
      const done = busy(btn);
      try {
        await exportLook(lookId, btn.dataset.act);
      } catch (err) {
        toast(err?.message || "Saqlab bo'lmadi", "error");
      } finally {
        done();
      }
    };
  });
}

/** Obrazni telefon galereyasiga saqlaydi ("save") yoki ulashish oynasini ochadi ("share"). */
async function exportLook(lookId, action) {
  const blob = await tryon.lookDownload(lookId);
  const mime = blob.type && blob.type.startsWith("image/") ? blob.type : "image/jpeg";
  const name = `marosimgo-${lookId.slice(0, 8)}-${Date.now()}.${mime === "image/webp" ? "webp" : "jpg"}`;
  const native = window.MGNative;

  if (native?.saveImage) {
    const b64 = await toBase64(blob);
    const res = action === "share" ? native.shareImage(b64, mime, name) : native.saveImage(b64, mime, name);
    if (res === "ok") {
      if (action === "save") toast("Galereyaga saqlandi (MarosimGo albomi)", "success");
      return;
    }
    if (res === "permission") throw new Error("Xotiraga ruxsat bering va qayta bosing.");
    throw new Error("Saqlab bo'lmadi. Telefon xotirasini tekshiring.");
  }

  // Brauzer (dasturchi rejimi): oddiy yuklab olish
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function toBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] || "");
    r.onerror = () => reject(new Error("Rasmni o'qib bo'lmadi"));
    r.readAsDataURL(blob);
  });
}

// ---------------------------------------------------------------- obrazlarim
export async function looks(ctx) {
  const { view, nav } = ctx;
  view.innerHTML = String(skeletonCards(2, "h-56"));
  let items;
  try {
    items = listOf(await tryon.looks());
  } catch (err) {
    view.innerHTML = String(errorState(err));
    view.querySelector("#retry-btn").onclick = () => looks(ctx);
    return;
  }
  if (!ctx.isActive()) return;
  if (!items.length) {
    view.innerHTML = String(emptyState("photo_library", "Obrazlar yo'q", "AI bilan kiyib ko'rgan liboslaringiz shu yerda saqlanadi.",
      html`<button id="start" class="pressable mt-gutter-sm px-gutter-lg py-gutter-sm rounded-md grad text-light-on-primary font-label text-label-lg">Kiyib ko'rish</button>`));
    view.querySelector("#start").onclick = () => nav("tryon");
    return;
  }
  view.innerHTML = String(html`<div id="g" class="grid grid-cols-2 gap-gutter-md">${items.map((l) => html`
    <article data-look="${l.id}" class="card pressable bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden">
      <div class="aspect-[3/4] bg-light-surface-container flex items-center justify-center" data-img>${icon("progress_activity", "anim-spin text-light-outline")}</div>
      <div class="p-gutter-sm">
        <p class="font-title text-title-sm truncate">${l.garment?.name || "Obraz"}</p>
        <p class="font-body text-body-sm text-light-outline">${formatDate(l.created_at)}</p>
      </div>
    </article>`)}</div>`);
  stagger(view.querySelector("#g"));

  const blobs = {};
  for (const el of view.querySelectorAll("[data-look]")) {
    const id = el.dataset.look;
    tryon.lookImage(id).then((src) => {
      if (!ctx.isActive()) return URL.revokeObjectURL(src);
      blobs[id] = src;
      el.querySelector("[data-img]").innerHTML = `<img src="${src}" alt="" class="w-full h-full object-cover anim-fade-up" />`;
    }).catch(() => { el.querySelector("[data-img]").innerHTML = String(icon("broken_image", "text-light-outline")); });
    el.onclick = () => lookSheet(id, blobs, el, ctx);
  }
}

function lookSheet(id, blobs, card, ctx) {
  const src = blobs[id];
  const s = sheet("Obraz", html`<div class="flex flex-col gap-gutter-md">
    ${src ? html`<img src="${src}" alt="" class="w-full rounded-lg border border-light-outline-variant" />` : ""}
    ${lookActions()}
    <button id="del" class="pressable w-full py-gutter-sm rounded-md bg-light-surface-container-high border border-light-outline-variant text-light-error font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("delete", "text-title-sm")} O'chirish</button>
  </div>`);
  bindLookActions(s.el, id);
  s.el.querySelector("#del").onclick = async () => {
    if (!(await confirmSheet("O'chirilsinmi?", "Bu obraz ro'yxatdan olib tashlanadi.", "O'chirish", true))) return;
    try {
      await tryon.deleteLook(id);
      s.close();
      card.remove();
      if (!document.querySelector("[data-look]")) looks(ctx);
      toast("O'chirildi", "success");
    } catch (err) {
      toast(err.message, "error");
    }
  };
}

