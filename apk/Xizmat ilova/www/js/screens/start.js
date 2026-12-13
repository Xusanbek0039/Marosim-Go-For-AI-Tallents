/** Hisobda biznes ham, guruh ham yo'q: biznes (guruh) ochish yoki 6 xonali ID bilan guruhga qo'shilish. */
import { auth, joins, provider as api } from "../api.js";
import { restart } from "../app.js";
import { CATEGORIES, REGIONS, direction, invalidateProviders, loadProviders, selectProvider } from "../provider.js";
import { badge, busy, confirmSheet, emptyState, errorState, field, formatDateTime, html, icon, normalizePhone, shake, showFieldErrors, skeletonRows, stagger, toast } from "../ui.js";

const JOIN_STATUS = {
  PENDING: ["Kutilmoqda", "warning"],
  APPROVED: ["Qabul qilindi", "success"],
  REJECTED: ["Rad etildi", "danger"],
  CANCELLED: ["Bekor qilingan", "neutral"],
};
const inputCls = "w-full px-gutter-md py-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md outline-none focus:border-brand-pink focus:ring-2 focus:ring-brand-pink/30";

/** So'rovlarim ro'yxati (start va profil ekranlarida). */
export function joinRequestsHtml(rows) {
  return html`<div class="flex flex-col gap-gutter-sm">${rows.map((r) => {
    const [label, tone] = JOIN_STATUS[r.status] || [r.status, "neutral"];
    return html`<div class="card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-md flex items-center gap-gutter-md">
      <div class="w-10 h-10 rounded-full bg-light-surface-container flex items-center justify-center shrink-0">${icon(CATEGORIES[r.provider.category]?.icon || "group", "text-brand-orange", true)}</div>
      <div class="min-w-0 flex-1"><p class="font-title text-title-sm truncate">${r.provider.name}</p><p class="font-body text-[12px] text-light-outline">${formatDateTime(r.created_at)}</p></div>
      ${badge(label, tone)}
      ${r.status === "PENDING" ? html`<button data-cancel="${r.id}" aria-label="Bekor qilish" class="pressable w-9 h-9 rounded-full bg-light-surface-container border border-light-outline-variant flex items-center justify-center">${icon("close", "text-title-sm text-light-error")}</button>` : ""}
    </div>`;
  })}</div>`;
}
export function bindJoinCancels(root, reload) {
  root.querySelectorAll("[data-cancel]").forEach((b) => (b.onclick = async () => {
    if (!(await confirmSheet("So'rovni bekor qilasizmi?", "Boshliq endi bu so'rovni ko'rmaydi. Keyin qayta yuborishingiz mumkin.", "Bekor qilish", true))) return;
    const stop = busy(b);
    try { await joins.cancel(b.dataset.cancel); toast("So'rov bekor qilindi"); reload(); } catch (err) { stop(); toast(err.message, "error"); }
  }));
}

export async function render(ctx) {
  const { view, nav } = ctx;
  const me = auth.cachedMe();
  const kind = direction.get();
  const kortej = !kind || kind === "KORTEJ";
  view.innerHTML = String(html`
    <section class="anim-scale-in hero-grad relative overflow-hidden rounded-xl p-gutter-lg text-light-on-primary flex flex-col gap-gutter-xs">
      <span class="material-symbols-outlined fill-icon sparkle" style="top:18px;right:24px;font-size:20px;color:#fff">auto_awesome</span>
      <p class="font-body text-body-sm opacity-90">Salom${me?.first_name ? `, ${me.first_name}` : ""}!</p>
      <p class="font-headline text-headline-lg leading-tight">Boshlash uchun bittasini tanlang</p>
      <p class="font-body text-body-sm opacity-90">${kind ? CATEGORIES[kind].long : "Kortej yoki dekoratsiya"}</p>
    </section>
    <section class="grid gap-gutter-sm">
      <button data-go="join" class="card pressable anim-fade-up text-left bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-md flex items-center gap-gutter-md ${kortej ? "" : "order-2"}">
        <div class="w-12 h-12 rounded-lg grad-br text-light-on-primary flex items-center justify-center shrink-0">${icon("group_add", "text-title-lg", true)}</div>
        <div class="min-w-0 flex-1"><p class="font-title text-title-sm">Guruhga qo'shilish</p><p class="font-body text-body-sm text-light-outline">Boshliqdan olgan 6 xonali guruh ID raqamini kiriting</p></div>
        ${icon("chevron_right", "text-light-outline")}
      </button>
      <button data-go="setup" class="card pressable anim-fade-up text-left bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-md flex items-center gap-gutter-md" style="animation-delay:.05s">
        <div class="w-12 h-12 rounded-lg bg-light-surface-container-high border border-light-outline-variant flex items-center justify-center shrink-0">${icon("add_business", "text-title-lg text-brand-pink", true)}</div>
        <div class="min-w-0 flex-1"><p class="font-title text-title-sm">${kortej ? "Yangi guruh ochish" : "Biznesimni qo'shish"}</p><p class="font-body text-body-sm text-light-outline">Siz boshliq bo'lasiz: buyurtmalar va jamoani boshqarasiz</p></div>
        ${icon("chevron_right", "text-light-outline")}
      </button>
    </section>
    <section class="flex flex-col gap-gutter-sm">
      <div class="flex items-center justify-between">
        <span class="font-label text-label-sm text-light-outline">SO'ROVLARIM</span>
        <button id="refresh" class="pressable flex items-center gap-1 font-label text-label-sm text-brand-pink">${icon("refresh", "text-[18px]")} Yangilash</button>
      </div>
      <div id="mine">${skeletonRows(2)}</div>
    </section>`);
  view.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => nav(b.dataset.go)));
  const box = view.querySelector("#mine");
  const load = async () => {
    box.innerHTML = String(skeletonRows(2));
    try {
      // So'rov qabul qilingan bo'lsa — endi a'zomiz: to'g'ridan-to'g'ri asosiy ekranga.
      invalidateProviders();
      if ((await loadProviders(true)).length) { toast("Siz guruhga qo'shildingiz!", "success"); restart("home"); return; }
      const rows = await joins.mine();
      if (!ctx.isActive()) return;
      box.innerHTML = rows.length
        ? String(joinRequestsHtml(rows))
        : String(emptyState("outgoing_mail", "Hali so'rov yo'q", "Guruhga qo'shilish so'rovi yuborsangiz, holati shu yerda ko'rinadi."));
      stagger(box.firstElementChild);
      bindJoinCancels(box, load);
    } catch (err) {
      if (!ctx.isActive()) return;
      box.innerHTML = String(errorState(err));
      box.querySelector("#retry-btn").onclick = load;
    }
  };
  view.querySelector("#refresh").onclick = load;
  load();
}

/* ------------------------------------------------------------------ join */
export async function join(ctx) {
  const { view, back } = ctx;
  // Bir vaqtda bitta guruh: guruhdagi odam bu ekranni ko'rmaydi (faqat guruhdan chiqqach).
  try { if ((await loadProviders(true)).length) { restart("home"); return; } } catch { /* tarmoq: server javobi hal qiladi */ }
  view.innerHTML = String(html`
    <div class="anim-fade-up bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-md items-center text-center">
      <div class="w-16 h-16 rounded-full grad-br text-light-on-primary flex items-center justify-center anim-float">${icon("group_add", "text-[32px]", true)}</div>
      <p class="font-headline text-headline-md">Guruh ID raqami</p>
      <p class="font-body text-body-sm text-light-outline">Boshliq uni Profil → Jamoa bo'limida ko'radi. 6 ta raqam.</p>
      <div id="code-boxes" class="grid grid-cols-6 gap-gutter-xs w-full max-w-[320px]">
        ${Array.from({ length: 6 }, (_, i) => html`<input data-i="${i}" inputmode="numeric" maxlength="1" autocomplete="off" class="w-full aspect-[3/4] text-center rounded-md bg-light-surface-container-low border border-light-outline-variant font-mono text-headline-md outline-none focus:border-brand-pink focus:ring-2 focus:ring-brand-pink/30" />`)}
      </div>
      <span data-err="code" class="font-body text-body-sm text-light-error hidden"></span>
      <button id="send" class="pressable w-full py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("send", "text-title-sm")} So'rov yuborish</button>
    </div>
    <p class="font-body text-body-sm text-light-outline text-center px-gutter-md">Boshliq so'rovni qabul qilgach, guruhning barcha buyurtmalari haqida xabar olasiz.</p>`);
  const boxes = [...view.querySelectorAll("[data-i]")];
  boxes.forEach((b, i) => {
    b.addEventListener("input", () => {
      const digits = b.value.replace(/\D/g, "");
      if (digits.length > 1) { // nusxa qo'yilganda
        digits.slice(0, 6 - i).split("").forEach((d, k) => { boxes[i + k].value = d; });
        boxes[Math.min(5, i + digits.length - 1)].focus();
        return;
      }
      b.value = digits;
      if (digits && i < 5) boxes[i + 1].focus();
    });
    b.addEventListener("keydown", (e) => { if (e.key === "Backspace" && !b.value && i > 0) boxes[i - 1].focus(); });
  });
  setTimeout(() => boxes[0].focus(), 300);
  const card = view.querySelector("#code-boxes");
  view.querySelector("#send").onclick = async (e) => {
    const code = boxes.map((b) => b.value).join("");
    if (!/^\d{6}$/.test(code)) { showFieldErrors(view, { fieldErrors: { code: "6 ta raqamni kiriting." } }); shake(card); return; }
    const stop = busy(e.currentTarget);
    try {
      const r = await joins.send(code);
      toast(`"${r.provider.name}" boshlig'iga so'rov yuborildi`, "success");
      back();
    } catch (err) {
      stop();
      if (!showFieldErrors(view, err)) toast(err.message, "error");
      shake(card);
    }
  };
}

/* ----------------------------------------------------------------- setup */
export async function setup(ctx) {
  const { view } = ctx;
  let kind = direction.get() || "KORTEJ";
  const me = auth.cachedMe();
  const draw = () => {
    const kortej = kind === "KORTEJ";
    const otherDecor = kind === "HOME_DECOR" ? "BIRTHDAY_DECOR" : "HOME_DECOR";
    view.innerHTML = String(html`
      <div class="grid grid-cols-3 gap-gutter-xs">${Object.entries(CATEGORIES).map(([k, c]) => html`
        <button data-kind="${k}" class="pressable p-gutter-sm rounded-lg border flex flex-col items-center gap-1 text-center ${k === kind ? "border-brand-pink bg-light-surface-container-low" : "border-light-outline-variant bg-light-surface-container-lowest"}">
          ${icon(c.icon, `text-title-lg ${k === kind ? "text-brand-pink" : "text-light-outline"}`, k === kind)}
          <span class="font-label text-[12px] leading-4">${c.label}</span>
        </button>`)}</div>
      <form id="setup-form" class="anim-fade-up bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-md" novalidate>
        ${field("name", kortej ? "Guruh (kortej) nomi" : "Biznes nomi", `placeholder="${kortej ? "Oq Limuzin Kortej" : "Gulzor Dekor"}"`)}
        <label class="flex flex-col gap-gutter-xs">
          <span class="font-label text-label-sm text-light-outline">Viloyat</span>
          <select id="region" class="${inputCls}">${Object.entries(REGIONS).map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select>
        </label>
        ${field("district", "Tuman / shahar", 'placeholder="Yunusobod"')}
        ${field("address", "Manzil", 'placeholder="Ko\'cha, uy"')}
        ${field("phone_number", "Buyurtma uchun telefon", 'type="tel" inputmode="tel"', me?.phone_number || "+998 ")}
        ${field("base_price", kortej ? "Boshlang'ich narx (1 soat, so'm)" : "Boshlang'ich narx (so'm)", 'inputmode="numeric" placeholder="500000"')}
        ${kortej ? "" : html`<label class="flex items-start gap-gutter-sm p-gutter-md rounded-md bg-light-surface-container-low">
          <input id="both" type="checkbox" class="mt-1 w-5 h-5" />
          <span class="font-body text-body-sm"><b class="font-title">${CATEGORIES[otherDecor].long}</b> ham qilaman</span>
        </label>`}
        <button id="save" class="pressable w-full py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("check", "text-title-sm")} ${kortej ? "Guruhni ochish" : "Biznesni qo'shish"}</button>
      </form>`);
    view.querySelectorAll("[data-kind]").forEach((b) => (b.onclick = () => { kind = b.dataset.kind; direction.set(kind); draw(); }));
    const form = view.querySelector("#setup-form");
    form.onsubmit = async (e) => {
      e.preventDefault();
      const val = (id) => view.querySelector(`#${id}`)?.value.trim() || "";
      const body = {
        name: val("name"),
        category: kind,
        region: val("region"),
        district: val("district"),
        address: val("address"),
        phone_number: normalizePhone(val("phone_number")),
        base_price: val("base_price").replace(/\D/g, "") || "0",
      };
      if (view.querySelector("#both")?.checked) body.extra_category = otherDecor;
      if (!body.name) { showFieldErrors(view, { fieldErrors: { name: "Nomini kiriting." } }); shake(form); return; }
      const stop = busy(view.querySelector("#save"));
      try {
        const p = await api.create(body);
        toast(`"${p.name}" ochildi! Guruh ID: ${p.join_code}`, "success");
        selectProvider(p.id);
        invalidateProviders();
        restart("home");
      } catch (err) {
        stop();
        if (!showFieldErrors(view, err)) toast(err.message, "error");
        shake(form);
      }
    };
  };
  draw();
}
