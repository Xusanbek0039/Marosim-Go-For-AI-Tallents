/** Jamoa: guruh ID raqami, qo'shilish so'rovlari, a'zolar, boshqaruvni o'tkazish va guruhdan chiqish. */
import { auth, provider as api } from "../api.js";
import { restart } from "../app.js";
import { ROLES, currentProvider, invalidateProviders, isOwner, rememberProvider } from "../provider.js";
import { badge, busy, confirmSheet, emptyState, errorState, formatDateTime, formatPhone, html, icon, initials, sheet, skeletonRows, stagger, toast } from "../ui.js";

const roleBadge = (role) => badge(ROLES[role]?.[0] || role, role === "OWNER" ? "brand" : role === "MANAGER" ? "success" : "neutral");

function pickRole(title, text, roles, okLabel) {
  return new Promise((resolve) => {
    let answered = false;
    const s = sheet(title, html`<div class="flex flex-col gap-gutter-sm">
      <p class="font-body text-body-md text-light-on-surface-variant">${text}</p>
      ${roles.map((r) => html`<button data-role="${r}" class="pressable text-left p-gutter-md rounded-lg border border-light-outline-variant bg-light-surface-container-lowest flex items-center gap-gutter-md">
        ${icon(r === "MANAGER" ? "manage_accounts" : "person", "text-brand-pink")}
        <span class="min-w-0 flex-1"><span class="block font-title text-title-sm">${okLabel} — ${ROLES[r][0]}</span><span class="block font-body text-body-sm text-light-outline">${ROLES[r][1]}</span></span>
      </button>`)}
    </div>`, { onClose: () => { if (!answered) resolve(null); } });
    s.el.querySelectorAll("[data-role]").forEach((b) => (b.onclick = () => { answered = true; resolve(b.dataset.role); s.close(); }));
  });
}

export async function render(ctx) {
  const { view } = ctx;
  view.innerHTML = String(skeletonRows(5));
  const me = auth.cachedMe();
  const load = async () => {
    try {
      const p = await currentProvider(true);
      const owner = isOwner(p);
      const [members, requests] = await Promise.all([api.members(p.id), owner ? api.joinRequests(p.id) : []]);
      if (!ctx.isActive()) return;
      const active = members.filter((m) => m.is_active);
      const others = active.filter((m) => m.user.id !== me?.id);
      view.innerHTML = String(html`
        <section class="anim-scale-in hero-grad relative overflow-hidden rounded-xl p-gutter-lg text-light-on-primary flex flex-col items-center gap-gutter-xs text-center">
          <span class="material-symbols-outlined fill-icon sparkle" style="top:18px;right:24px;font-size:20px;color:#fff">auto_awesome</span>
          <p class="font-body text-body-sm opacity-90">${p.name} · guruh ID raqami</p>
          <p id="code" class="font-mono text-[40px] leading-[48px] tracking-[10px] pl-[10px]">${p.join_code || "——————"}</p>
          <p class="font-body text-body-sm opacity-90">A'zolar Profil → "Guruhga qo'shilish" bo'limida shu raqamni kiritadi</p>
          <div class="flex gap-gutter-sm mt-gutter-xs">
            <button id="copy" class="pressable px-gutter-md py-gutter-xs rounded-full bg-white/20 font-label text-label-lg flex items-center gap-1">${icon("content_copy", "text-[18px]")} Nusxa</button>
            ${owner ? html`<button id="regen" class="pressable px-gutter-md py-gutter-xs rounded-full bg-white/20 font-label text-label-lg flex items-center gap-1">${icon("autorenew", "text-[18px]")} Yangilash</button>` : ""}
          </div>
        </section>

        ${owner ? html`<section class="flex flex-col gap-gutter-sm">
          <span class="font-label text-label-sm text-light-outline">QO'SHILISH SO'ROVLARI${requests.length ? ` · ${requests.length}` : ""}</span>
          <div id="reqs">${requests.length ? html`<div class="flex flex-col gap-gutter-sm">${requests.map((r) => html`
            <div class="card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-sm">
              <div class="flex items-center gap-gutter-md">
                <div class="w-11 h-11 rounded-full grad-br text-light-on-primary flex items-center justify-center shrink-0 font-title text-title-sm">${initials(...(r.user.full_name || "").split(" "))}</div>
                <div class="min-w-0 flex-1"><p class="font-title text-title-sm truncate">${r.user.full_name}</p><p class="font-body text-body-sm text-light-outline">${formatPhone(r.user.phone_number)} · ${formatDateTime(r.created_at)}</p></div>
                <a href="tel:${r.user.phone_number}" class="pressable w-10 h-10 rounded-full bg-light-surface-container border border-light-outline-variant flex items-center justify-center">${icon("call", "text-title-sm text-light-tertiary", true)}</a>
              </div>
              <div class="grid grid-cols-2 gap-gutter-sm">
                <button data-reject="${r.id}" class="pressable py-gutter-sm rounded-md bg-light-surface-container-high border border-light-outline-variant text-light-error font-label text-label-lg">Rad etish</button>
                <button data-approve="${r.id}" class="pressable py-gutter-sm rounded-md bg-light-tertiary text-white font-label text-label-lg flex items-center justify-center gap-1">${icon("check", "text-title-sm")} Qabul qilish</button>
              </div>
            </div>`)}</div>` : emptyState("how_to_reg", "Yangi so'rov yo'q", "Guruh ID raqamini sheriklaringizga yuboring.")}</div>
        </section>` : ""}

        <section class="flex flex-col gap-gutter-sm">
          <span class="font-label text-label-sm text-light-outline">A'ZOLAR · ${active.length}</span>
          <div id="members" class="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg divide-y divide-light-outline-variant overflow-hidden">
            ${active.map((m) => html`<div class="p-gutter-md flex items-center gap-gutter-md">
              <div class="w-10 h-10 rounded-full bg-light-surface-container flex items-center justify-center shrink-0 font-title text-title-sm">${initials(...(m.user.full_name || "").split(" "))}</div>
              <div class="min-w-0 flex-1"><p class="font-title text-title-sm truncate">${m.user.full_name}${m.user.id === me?.id ? " (siz)" : ""}</p><p class="font-body text-body-sm text-light-outline">${formatPhone(m.user.phone_number)}</p></div>
              ${roleBadge(m.role)}
              ${owner && m.role !== "OWNER" ? html`<button data-member="${m.id}" aria-label="Boshqarish" class="pressable w-9 h-9 rounded-full flex items-center justify-center">${icon("more_vert", "text-title-md text-light-outline")}</button>` : ""}
            </div>`)}
          </div>
        </section>

        <section class="flex flex-col gap-gutter-sm">
          ${owner ? html`<button id="transfer" ${others.length ? "" : "disabled"} class="pressable w-full py-gutter-md rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg flex items-center justify-center gap-gutter-xs ${others.length ? "" : "opacity-50"}">${icon("swap_horiz", "text-title-sm")} Boshqaruvni boshqaga o'tkazish</button>` : ""}
          <button id="leave" class="pressable w-full py-gutter-md rounded-md text-light-error font-label text-label-lg flex items-center justify-center gap-gutter-xs">${icon("logout", "text-title-sm")} Guruhdan chiqish</button>
          ${owner ? html`<p class="font-body text-[12px] text-light-outline text-center">Boshliq guruhdan chiqishidan oldin boshqaruvni boshqa a'zoga o'tkazadi.</p>` : ""}
        </section>`);
      stagger(view.querySelector("#reqs > div"));

      view.querySelector("#copy").onclick = async () => {
        try { await navigator.clipboard.writeText(p.join_code); toast("Guruh ID nusxalandi", "success"); } catch { toast(p.join_code); }
      };
      view.querySelector("#regen")?.addEventListener("click", async (e) => {
        if (!(await confirmSheet("ID raqamni yangilaysizmi?", "Eski raqam bilan endi so'rov yuborib bo'lmaydi. Hozirgi a'zolar guruhda qoladi.", "Yangilash"))) return;
        const stop = busy(e.currentTarget);
        try {
          const { join_code } = await api.regenerateCode(p.id);
          rememberProvider({ id: p.id, join_code });
          toast(`Yangi ID: ${join_code}`, "success");
          load();
        } catch (err) { stop(); toast(err.message, "error"); }
      });
      view.querySelectorAll("[data-approve]").forEach((b) => (b.onclick = async () => {
        const r = requests.find((x) => x.id === b.dataset.approve);
        const role = await pickRole("So'rovni qabul qilish", `${r.user.full_name} guruhga qaysi huquq bilan qo'shilsin?`, ["VIEWER", "MANAGER"], "Qabul qilish");
        if (!role) return;
        const stop = busy(b);
        try { await api.approveJoin(p.id, r.id, role); toast(`${r.user.full_name} guruhga qo'shildi`, "success"); load(); } catch (err) { stop(); toast(err.message, "error"); }
      }));
      view.querySelectorAll("[data-reject]").forEach((b) => (b.onclick = async () => {
        if (!(await confirmSheet("So'rovni rad etasizmi?", "Foydalanuvchiga rad etilgani haqida xabar boradi.", "Rad etish", true))) return;
        const stop = busy(b);
        try { await api.rejectJoin(p.id, b.dataset.reject); toast("Rad etildi"); load(); } catch (err) { stop(); toast(err.message, "error"); }
      }));
      view.querySelectorAll("[data-member]").forEach((b) => (b.onclick = () => manageMember(p, active.find((m) => m.id === b.dataset.member), load)));
      view.querySelector("#transfer")?.addEventListener("click", () => transfer(p, others, me));
      view.querySelector("#leave").onclick = async (e) => {
        if (owner && others.length) { toast("Avval boshqaruvni boshqa a'zoga o'tkazing.", "error"); return; }
        const last = owner && !others.length;
        if (!(await confirmSheet("Guruhdan chiqasizmi?", last ? "Siz yagona a'zosiz — chiqsangiz guruhni hech kim boshqarmaydi." : "Buyurtmalar haqida xabar olmay qolasiz. Qayta qo'shilish uchun yangi so'rov kerak.", "Chiqish", true))) return;
        const stop = busy(e.currentTarget);
        try { await api.leave(p.id); invalidateProviders(); toast("Guruhdan chiqdingiz"); restart("home"); } catch (err) { stop(); toast(err.message, "error"); }
      };
    } catch (err) {
      if (!ctx.isActive()) return;
      view.innerHTML = String(errorState(err));
      view.querySelector("#retry-btn").onclick = load;
    }
  };
  load();
}

function manageMember(p, m, done) {
  const s = sheet(m.user.full_name, html`<div class="flex flex-col gap-gutter-sm">
    ${["MANAGER", "VIEWER"].map((r) => html`<button data-role="${r}" class="pressable text-left p-gutter-md rounded-lg border ${m.role === r ? "border-brand-pink bg-light-surface-container-low" : "border-light-outline-variant bg-light-surface-container-lowest"} flex items-center gap-gutter-md">
      <span class="min-w-0 flex-1"><span class="block font-title text-title-sm">${ROLES[r][0]}</span><span class="block font-body text-body-sm text-light-outline">${ROLES[r][1]}</span></span>
      ${m.role === r ? icon("check_circle", "text-brand-pink", true) : ""}
    </button>`)}
    <button id="remove" class="pressable w-full py-gutter-md rounded-md text-light-error font-label text-label-lg">Guruhdan chiqarish</button>
  </div>`);
  s.el.querySelectorAll("[data-role]").forEach((b) => (b.onclick = async () => {
    if (b.dataset.role === m.role) { s.close(); return; }
    try { await api.updateMember(p.id, m.id, { role: b.dataset.role }); toast("Huquq o'zgartirildi", "success"); s.close(); done(); } catch (err) { toast(err.message, "error"); }
  }));
  s.el.querySelector("#remove").onclick = async (e) => {
    if (!(await confirmSheet("Guruhdan chiqarasizmi?", `${m.user.full_name} endi buyurtmalarni ko'rmaydi va xabar olmaydi.`, "Chiqarish", true))) return;
    const stop = busy(e.currentTarget);
    try { await api.updateMember(p.id, m.id, { is_active: false }); toast("Chiqarildi"); s.close(); done(); } catch (err) { stop(); toast(err.message, "error"); }
  };
}

function transfer(p, others) {
  const s = sheet("Boshqaruvni o'tkazish", html`<div class="flex flex-col gap-gutter-sm">
    <p class="font-body text-body-md text-light-on-surface-variant">Yangi boshliqni tanlang. U jamoa, buyurtmalar va guruh ID'ni boshqaradi.</p>
    ${others.map((m) => html`<button data-to="${m.id}" class="pressable text-left p-gutter-md rounded-lg border border-light-outline-variant bg-light-surface-container-lowest flex items-center gap-gutter-md">
      <div class="w-10 h-10 rounded-full bg-light-surface-container flex items-center justify-center shrink-0 font-title text-title-sm">${initials(...(m.user.full_name || "").split(" "))}</div>
      <span class="min-w-0 flex-1"><span class="block font-title text-title-sm truncate">${m.user.full_name}</span><span class="block font-body text-body-sm text-light-outline">${formatPhone(m.user.phone_number)}</span></span>
      ${roleBadge(m.role)}
    </button>`)}
  </div>`);
  s.el.querySelectorAll("[data-to]").forEach((b) => (b.onclick = async () => {
    const m = others.find((x) => x.id === b.dataset.to);
    s.close();
    const mine = await new Promise((resolve) => {
      let answered = false;
      const s2 = sheet("Siz kim bo'lib qolasiz?", html`<div class="flex flex-col gap-gutter-sm">
        <p class="font-body text-body-md text-light-on-surface-variant">${m.user.full_name} boshliq bo'ladi. Sizning yangi huquqingiz:</p>
        ${["MANAGER", "VIEWER"].map((r) => html`<button data-mine="${r}" class="pressable text-left p-gutter-md rounded-lg border border-light-outline-variant bg-light-surface-container-lowest">
          <span class="block font-title text-title-sm">${ROLES[r][0]}</span><span class="block font-body text-body-sm text-light-outline">${ROLES[r][1]}</span></button>`)}
      </div>`, { onClose: () => { if (!answered) resolve(null); } });
      s2.el.querySelectorAll("[data-mine]").forEach((x) => (x.onclick = () => { answered = true; resolve(x.dataset.mine); s2.close(); }));
    });
    if (!mine) return;
    if (!(await confirmSheet("Tasdiqlaysizmi?", `Boshqaruv ${m.user.full_name}ga o'tadi, siz ${ROLES[mine][0].toLowerCase()} bo'lasiz. Buni faqat yangi boshliq qaytara oladi.`, "O'tkazish", true))) return;
    try {
      await api.transfer(p.id, m.id, mine);
      invalidateProviders();
      toast(`${m.user.full_name} endi boshliq`, "success");
      restart("team");
    } catch (err) { toast(err.message, "error"); }
  }));
}
