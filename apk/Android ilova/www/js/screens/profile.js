import { auth, getServer, studios, subscriptions, support } from "../api.js";
import { applyTheme, logout } from "../app.js";
import {
  badge, busy, confirmSheet, emptyState, errorState, field, formatDate, formatDateTime, formatMoney, formatPhone, formatTime,
  html, icon, img, initials, sheet, showFieldErrors, skeletonCards, skeletonRows, stagger, toast,
} from "../ui.js";

const SUB_STATE = {
  PENDING: ["To'lov tasdig'i kutilmoqda", "warning"], ACTIVE: ["Faol", "success"], SCHEDULED: ["Navbatda", "brand"],
  EXPIRED: ["Muddati tugagan", "neutral"], REJECTED: ["Rad etilgan", "danger"], CANCELLED: ["Bekor qilingan", "neutral"],
};
const TICKET = { OPEN: ["Javob kutilmoqda", "warning"], ANSWERED: ["Javob keldi", "success"], CLOSED: ["Yopilgan", "neutral"] };

export async function render(ctx) {
  const { view, nav } = ctx;
  const draw = (me, sub, unread) => {
    const name = me?.full_name?.trim() || me?.first_name || "Mijoz";
    const dark = document.documentElement.classList.contains("dark");
    view.innerHTML = String(html`
      <section class="anim-scale-in bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg flex items-center justify-between gap-gutter-md">
        <div class="flex items-center gap-gutter-md min-w-0">
          <div class="w-14 h-14 rounded-full grad-br flex items-center justify-center shrink-0 overflow-hidden">
            ${me?.profile_picture ? img(me.profile_picture, name, "w-full h-full object-cover", 64) : html`<span class="font-title text-title-md text-light-on-primary">${initials(me?.first_name, me?.last_name)}</span>`}
          </div>
          <div class="flex flex-col gap-gutter-xs min-w-0">
            <div class="flex items-center gap-gutter-xs">
              <h1 class="font-headline text-headline-md truncate">${name}</h1>
              ${me?.is_verified ? icon("verified", "text-title-sm text-brand-verified", true) : ""}
            </div>
            <p class="font-body text-body-sm text-light-outline">Shaxsiy kabinet • ${formatPhone(me?.phone_number)}</p>
          </div>
        </div>
        <button id="edit" aria-label="Tahrirlash" class="pressable w-10 h-10 rounded-full bg-light-surface-container border border-light-outline-variant flex items-center justify-center shrink-0">${icon("edit", "text-title-sm")}</button>
      </section>

      <section class="anim-fade-up bg-light-surface-container-low border border-light-outline-variant rounded-lg p-gutter-lg flex items-center justify-between gap-gutter-md" style="animation-delay:.05s">
        <div class="flex items-center gap-gutter-md min-w-0">
          ${icon("workspace_premium", "text-headline-md text-brand-gold anim-float", true)}
          <div class="min-w-0">
            <h2 class="font-title text-title-md">${sub?.active ? sub.active.plan.name : "MarosimGo Pro"}</h2>
            <p class="font-body text-body-sm text-light-outline">${sub?.active ? `Faol • ${formatDate(sub.paid_until || sub.active.ends_at)} gacha` : sub?.pending ? "To'lov tasdig'i kutilmoqda" : "AI Studio va cheksiz bezak generatsiyasi"}</p>
          </div>
        </div>
        <button data-go="subscription" class="pressable px-gutter-md py-gutter-xs rounded-md grad text-light-on-primary font-label text-label-lg shrink-0">${sub?.active ? "Ko'rish" : "Obuna"}</button>
      </section>

      <section class="flex flex-col gap-gutter-sm">
        <span class="font-label text-label-sm text-light-outline">SHAXSIY BO'LIMLAR</span>
        <div id="menu" class="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg divide-y divide-light-outline-variant overflow-hidden">
          ${row("chats", "chat_bubble_outline", "Xabarlar", unread ? badge(`${unread} yangi`, "brand") : "")}
          ${row("bookings", "event_available", "Bronlarim")}
          ${row("invites", "drafts", "Taklifnomalar")}
          ${row("subscription", "workspace_premium", "Obuna boshqaruvi")}
          ${row("support", "help_outline", "Yordam va qo'llab-quvvatlash")}
          <button id="theme" class="pressable w-full p-gutter-lg flex items-center justify-between gap-gutter-md text-left">
            <span class="flex items-center gap-gutter-md">${icon(dark ? "dark_mode" : "light_mode", "text-title-md text-light-outline")}<span class="font-title text-title-sm">Mavzu: ${dark ? "Tungi" : "Oq Marvarid"}</span></span>
            <span class="relative w-11 h-6 rounded-full transition-colors duration-300 ${dark ? "grad" : "bg-light-surface-container-highest"}"><span class="absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-300 ${dark ? "translate-x-5" : ""}"></span></span>
          </button>
          ${row("server", "dns", "Server", html`<span class="font-mono text-mono-sm text-light-outline truncate max-w-[140px]">${getServer().replace(/^https?:\/\//, "")}</span>`)}
        </div>
      </section>

      <section>
        <button id="logout" class="pressable w-full p-gutter-md rounded-lg bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-center gap-gutter-sm text-light-error">
          ${icon("logout", "text-title-md")}<span class="font-label text-label-lg">Hisobdan chiqish</span>
        </button>
        <p class="text-center font-body text-body-sm text-light-outline mt-gutter-md">MarosimGo • v1.2.0</p>
      </section>
    `);
    stagger(view.querySelector("#menu"));
    view.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => nav(b.dataset.go)));
    view.querySelector("#edit").onclick = () => editSheet(me, () => render(ctx));
    view.querySelector("#theme").onclick = () => { applyTheme(!document.documentElement.classList.contains("dark")); draw(me, sub, unread); };
    view.querySelector("#logout").onclick = async () => {
      if (await confirmSheet("Hisobdan chiqasizmi?", "Qayta kirish uchun telefon raqam va parol kerak bo'ladi.", "Chiqish", true)) logout();
    };
  };

  draw(auth.cachedMe(), null, 0);
  const [me, sub, chats] = await Promise.allSettled([auth.me(), subscriptions.status(), studios.chats()]);
  if (!ctx.isActive()) return;
  const unread = chats.status === "fulfilled" ? chats.value.reduce((n, c) => n + (c.unread || 0), 0) : 0;
  draw(me.status === "fulfilled" ? me.value : auth.cachedMe(), sub.status === "fulfilled" ? sub.value : null, unread);
  const dot = document.getElementById("chat-dot");
  if (dot) dot.classList.toggle("hidden", !unread);
}

const row = (go, ic, label, extra = "") => html`<button data-go="${go}" class="pressable w-full p-gutter-lg flex items-center justify-between gap-gutter-md text-left">
  <span class="flex items-center gap-gutter-md">${icon(ic, "text-title-md text-light-outline")}<span class="font-title text-title-sm">${label}</span></span>
  <span class="flex items-center gap-gutter-sm">${extra}${icon("chevron_right", "text-light-outline")}</span>
</button>`;

function editSheet(me, done) {
  const s = sheet("Profilni tahrirlash", html`<form id="f" class="flex flex-col gap-gutter-md" novalidate>
    ${field("first_name", "Ism", 'autocomplete="given-name"', me?.first_name || "")}
    ${field("last_name", "Familiya", 'autocomplete="family-name"', me?.last_name || "")}
    ${field("address", "Manzil", 'autocomplete="street-address"', me?.address || "")}
    <button id="save" class="pressable w-full py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg">Saqlash</button>
  </form>`);
  s.el.querySelector("#f").onsubmit = async (e) => {
    e.preventDefault();
    const v = (id) => s.el.querySelector(`#${id}`).value.trim();
    const stop = busy(s.el.querySelector("#save"));
    try {
      await auth.updateMe({ first_name: v("first_name"), last_name: v("last_name"), address: v("address") });
      s.close();
      toast("Profil yangilandi", "success");
      done();
    } catch (err) { stop(); if (!showFieldErrors(s.el, err)) toast(err.message, "error"); }
  };
}

// ------------------------------------------------------------------- chats
export async function chats(ctx) {
  const { view, nav } = ctx;
  view.innerHTML = String(skeletonRows(5));
  try {
    const list = await studios.chats();
    if (!ctx.isActive()) return;
    view.innerHTML = list.length
      ? String(html`<div id="list" class="flex flex-col gap-gutter-sm">${list.map((c) => html`
          <button data-chat="${c.studio.id}" class="card pressable w-full bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-md flex items-center gap-gutter-md text-left">
            <div class="w-12 h-12 rounded-full overflow-hidden shrink-0 grad-br">${img(c.studio.profile_picture, c.studio.name, "w-full h-full object-cover", 48)}</div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center justify-between gap-gutter-sm"><p class="font-title text-title-sm truncate">${c.studio.name}</p><span class="font-mono text-mono-sm text-light-outline shrink-0">${formatTime(c.last_message_at)}</span></div>
              <p class="font-body text-body-sm text-light-outline truncate">${c.last_message ? `${c.last_message.from_studio ? "" : "Siz: "}${c.last_message.body}` : "Suhbatni boshlang"}</p>
            </div>
            ${c.unread ? html`<span class="w-6 h-6 rounded-full grad text-white font-label text-label-sm flex items-center justify-center shrink-0 anim-pop">${c.unread}</span>` : ""}
          </button>`)}</div>`)
      : String(emptyState("forum", "Xabarlar yo'q", "Studiya sahifasida \"Yozish\" tugmasi orqali suhbat boshlang.",
        html`<button id="go" class="pressable mt-gutter-sm px-gutter-lg py-gutter-sm rounded-md grad text-light-on-primary font-label text-label-lg">Studiyalar</button>`));
    stagger(view.querySelector("#list"));
    view.querySelectorAll("[data-chat]").forEach((b) => (b.onclick = () => nav(`chat/${b.dataset.chat}`)));
    view.querySelector("#go")?.addEventListener("click", () => nav("catalog/studios"));
  } catch (err) {
    view.innerHTML = String(errorState(err));
    view.querySelector("#retry-btn").onclick = () => chats(ctx);
  }
}

export async function chat(ctx) {
  const { view, params, setTitle } = ctx;
  const id = params[0];
  view.classList.remove("pb-gutter-xl");
  view.innerHTML = String(html`<div id="msgs" class="flex flex-col gap-gutter-sm pb-24">${skeletonRows(4)}</div>
    <form id="composer" class="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md z-30 bg-light-surface-container-lowest border-t border-light-outline-variant px-gutter-md pt-gutter-sm safe-bottom flex items-end gap-gutter-sm">
      <textarea id="text" rows="1" placeholder="Xabar yozing..." class="flex-1 resize-none max-h-32 px-gutter-md py-gutter-sm rounded-xl bg-light-surface-container border border-light-outline-variant font-body text-body-md outline-none focus:border-brand-pink"></textarea>
      <button id="send" class="pressable w-11 h-11 rounded-full grad text-white flex items-center justify-center shrink-0">${icon("send", "text-title-md", true)}</button>
    </form>`);
  const msgs = view.querySelector("#msgs");
  const text = view.querySelector("#text");
  let known = new Set();

  const bubble = (m, animate) => html`<div class="flex ${m.from_studio ? "justify-start" : "justify-end"}">
    <div class="${animate ? (m.from_studio ? "bubble-in" : "bubble-out") : ""} max-w-[80%] px-gutter-md py-gutter-sm rounded-2xl ${m.from_studio ? "bg-light-surface-container-lowest border border-light-outline-variant rounded-bl-md" : "grad text-white rounded-br-md"}">
      <p class="font-body text-body-md whitespace-pre-wrap break-words">${m.body}</p>
      <p class="font-mono text-[12px] mt-1 ${m.from_studio ? "text-light-outline" : "text-white/75"} text-right">${formatTime(m.created_at)}</p>
    </div>
  </div>`;

  let canWrite = true;
  const load = async (first) => {
    try {
      const t = await studios.thread(id);
      if (!ctx.isActive()) return false;
      setTitle(t.studio.name);
      canWrite = t.can_write;
      view.querySelector("#composer").classList.toggle("opacity-50", !canWrite);
      if (first) {
        msgs.innerHTML = t.messages.length ? String(html`${t.messages.map((m) => bubble(m, false))}`)
          : String(emptyState("waving_hand", "Salom yozing!", "Studiyaga birinchi xabaringizni yuboring."));
        t.messages.forEach((m) => known.add(m.id));
      } else {
        const fresh = t.messages.filter((m) => !known.has(m.id));
        if (fresh.length) {
          if (!known.size) msgs.innerHTML = "";
          fresh.forEach((m) => { known.add(m.id); msgs.insertAdjacentHTML("beforeend", String(bubble(m, true))); });
        }
      }
      window.scrollTo({ top: document.body.scrollHeight, behavior: first ? "auto" : "smooth" });
      return true;
    } catch (err) {
      if (first) { msgs.innerHTML = String(errorState(err)); msgs.querySelector("#retry-btn").onclick = () => load(true); }
      return false;
    }
  };
  await load(true);
  const poll = setInterval(() => { if (!ctx.isActive()) { clearInterval(poll); return; } load(false); }, 5000);

  text.oninput = () => { text.style.height = "auto"; text.style.height = `${Math.min(128, text.scrollHeight)}px`; };
  view.querySelector("#composer").onsubmit = async (e) => {
    e.preventDefault();
    const body = text.value.trim();
    if (!body) return;
    if (!canWrite) { toast("Bu studiyaga hozircha yozib bo'lmaydi", "error"); return; }
    const btn = view.querySelector("#send");
    btn.classList.add("anim-pop");
    setTimeout(() => btn.classList.remove("anim-pop"), 400);
    text.value = ""; text.style.height = "auto";
    try {
      const m = await studios.send(id, body);
      if (!known.size) msgs.innerHTML = "";
      known.add(m.id);
      msgs.insertAdjacentHTML("beforeend", String(bubble(m, true)));
      window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
    } catch (err) { text.value = body; toast(err.message, "error"); }
  };
}

// ----------------------------------------------------------------- support
export async function support_(ctx) {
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
        <textarea id="body" rows="5" class="px-gutter-md py-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant font-body text-body-md outline-none focus:border-brand-pink" placeholder="Muammoni batafsil yozing..."></textarea>
        <span data-err="body" class="hidden font-body text-body-sm text-light-error"></span></label>
      <button id="send" class="pressable w-full py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg">Yuborish</button>
    </form>`);
    s.el.querySelector("#f").onsubmit = async (e) => {
      e.preventDefault();
      const stop = busy(s.el.querySelector("#send"));
      try {
        const t = await support.create(s.el.querySelector("#subject").value.trim(), s.el.querySelector("#body").value.trim());
        s.close();
        toast("Murojaat yuborildi", "success");
        nav(`ticket/${t.id}`);
      } catch (err) { stop(); if (!showFieldErrors(s.el, err)) toast(err.message, "error"); }
    };
  };
  const list = view.querySelector("#list");
  try {
    const data = await support.tickets();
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
    list.querySelector("#retry-btn").onclick = () => support_(ctx);
  }
}
export { support_ as support };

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
      try { draw(await support.reply(id, body)); window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" }); }
      catch (err) { stop(); toast(err.message, "error"); }
    });
  };
  try { const t = await support.ticket(id); if (ctx.isActive()) draw(t); } catch (err) {
    view.innerHTML = String(errorState(err));
    view.querySelector("#retry-btn").onclick = () => ticket(ctx);
  }
}

// ------------------------------------------------------------ subscription
export async function subscription(ctx) {
  const { view } = ctx;
  view.innerHTML = String(skeletonCards(3, "h-40"));
  let st;
  try { st = await subscriptions.status(); } catch (err) {
    view.innerHTML = String(errorState(err));
    view.querySelector("#retry-btn").onclick = () => subscription(ctx);
    return;
  }
  if (!ctx.isActive()) return;
  const current = st.active || st.pending;
  const [cl, ct] = current ? SUB_STATE[current.state] || [current.state, "neutral"] : ["", "neutral"];
  view.innerHTML = String(html`
    <section class="anim-scale-in hero-grad rounded-lg p-gutter-lg text-light-on-primary flex flex-col gap-gutter-sm">
      <div class="flex items-center gap-gutter-sm">${icon("workspace_premium", "text-white anim-float", true)}<span class="font-title text-title-md">${current ? current.plan.name : "Obuna yo'q"}</span>${current ? badge(cl, ct) : ""}</div>
      <p class="font-body text-body-sm opacity-90">${st.active ? `${formatDate(st.paid_until || st.active.ends_at)} gacha amal qiladi` : st.pending ? "To'lovingiz administrator tomonidan tekshirilmoqda." : "Pro obuna bilan suratlar logosiz, ko'proq tomoshabin va AI imkoniyatlari."}</p>
      <div class="grid grid-cols-2 gap-gutter-sm mt-gutter-xs">
        <div class="rounded-md bg-white/15 p-gutter-sm"><p class="font-label text-label-sm opacity-80">Tomoshabinlar</p><p class="font-mono text-mono-sm">${st.viewer_limit}</p></div>
        <div class="rounded-md bg-white/15 p-gutter-sm"><p class="font-label text-label-sm opacity-80">Toza (logosiz) kirish</p><p class="font-mono text-mono-sm">${st.clean_access ? "Ha" : "Yo'q"}</p></div>
      </div>
    </section>
    ${st.payment_instructions ? html`<section class="anim-fade-up p-gutter-md rounded-lg bg-light-surface-container-low border border-light-outline-variant">
      <p class="font-label text-label-sm text-light-outline mb-gutter-xs">TO'LOV YO'RIQNOMASI</p><p class="font-body text-body-sm text-light-on-surface-variant whitespace-pre-wrap">${st.payment_instructions}</p></section>` : ""}
    <section class="flex flex-col gap-gutter-sm">
      <h3 class="font-title text-title-md">Tariflar</h3>
      ${st.plans.length ? html`<div id="plans" class="flex flex-col gap-gutter-md">${st.plans.filter((p) => p.is_active).map((p) => html`
        <article class="card bg-light-surface-container-lowest border ${st.active?.plan?.id === p.id ? "border-brand-pink" : "border-light-outline-variant"} rounded-lg p-gutter-lg flex flex-col gap-gutter-sm">
          <header class="flex items-start justify-between gap-gutter-sm">
            <div><h4 class="font-title text-title-md">${p.name}</h4><p class="font-body text-body-sm text-light-outline">${p.duration_months} oy</p></div>
            <span class="font-mono text-mono-sm text-brand-gold">${formatMoney(p.price)}</span>
          </header>
          <ul class="flex flex-col gap-gutter-xs">
            ${[`${p.max_viewers} ta tomoshabin`, `${p.ai_photo_per_month} ta AI surat / oy`, `${p.ai_video_per_month} ta AI video / oy`, ...(p.perks || [])].map((x) => html`<li class="flex items-center gap-gutter-xs font-body text-body-sm text-light-on-surface-variant">${icon("check_circle", "text-body-md text-light-tertiary", true)} ${x}</li>`)}
          </ul>
          <button data-plan="${p.id}" ${st.purchase_enabled && !st.pending ? "" : "disabled"} class="pressable mt-gutter-xs py-gutter-sm rounded-md grad text-light-on-primary font-label text-label-lg ${st.purchase_enabled && !st.pending ? "" : "opacity-50"}">${st.active?.plan?.id === p.id ? "Uzaytirish" : "Tanlash"}</button>
        </article>`)}</div>` : emptyState("workspace_premium", "Tariflar yo'q", "Hozircha sotuvdagi tariflar mavjud emas.")}
      ${!st.purchase_enabled ? html`<p class="font-body text-body-sm text-light-outline text-center">Obuna sotib olish hozircha o'chirilgan${st.is_verified ? "" : " (hisobingiz tasdiqlanishi kerak)"}.</p>` : ""}
    </section>
  `);
  stagger(view.querySelector("#plans"));
  view.querySelectorAll("[data-plan]:not([disabled])").forEach((b) => (b.onclick = async () => {
    if (!(await confirmSheet("Obuna so'rovi", "So'rov yuboriladi. To'lovni yo'riqnoma bo'yicha amalga oshiring — administrator tasdiqlagach obuna faollashadi.", "Yuborish"))) return;
    const stop = busy(b);
    try { await subscriptions.request(b.dataset.plan); toast("So'rov yuborildi", "success"); subscription(ctx); }
    catch (err) { stop(); toast(err.message, "error"); }
  }));
}

