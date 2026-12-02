import { auth, DEFAULT_SERVER, getServer, request, setServer } from "../api.js";
import { busy, field, html, icon, normalizePhone, shake, showFieldErrors, toast } from "../ui.js";

function frame(title, subtitle, body) {
  return html`<div class="min-h-screen flex flex-col bg-light-surface safe-top">
    <div class="hero-grad relative overflow-hidden px-page-margin pt-section pb-[72px] text-light-on-primary">
      <span class="material-symbols-outlined fill-icon sparkle" style="top:28px;right:36px;font-size:22px;color:#fff">auto_awesome</span>
      <span class="material-symbols-outlined fill-icon sparkle" style="top:84px;right:92px;font-size:14px;color:#fff;animation-delay:1s">auto_awesome</span>
      <div class="anim-fade-up flex items-center gap-gutter-sm">
        <div class="w-12 h-12 rounded-lg bg-white/95 flex items-center justify-center anim-float"><img src="assets/logo.png" alt="" class="w-10 h-10 object-contain" /></div>
        <div class="font-headline text-headline-lg">Marosim<span class="opacity-80">Go</span></div>
      </div>
      <h1 class="anim-fade-up font-headline text-display-lg mt-gutter-xl" style="animation-delay:.08s">${title}</h1>
      <p class="anim-fade-up font-body text-body-md opacity-90 mt-gutter-xs" style="animation-delay:.14s">${subtitle}</p>
    </div>
    <div class="anim-fade-up -mt-[48px] mx-page-margin bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-gutter-lg shadow-xl flex flex-col gap-gutter-md" style="animation-delay:.18s">
      ${body}
    </div>
    <button id="server-link" class="mx-auto my-gutter-xl flex items-center gap-gutter-xs text-light-outline font-label text-label-sm pressable px-gutter-md py-gutter-xs rounded-full">
      ${icon("dns", "text-title-sm")} <span>Server: ${getServer().replace(/^https?:\/\//, "")}</span>
    </button>
  </div>`;
}

const phoneAttrs = 'type="tel" inputmode="tel" autocomplete="tel" placeholder="+998 90 123 45 67"';

export async function login({ view, nav }) {
  view.innerHTML = String(frame("Xush kelibsiz", "Marosimlaringiz, to'yxona va studiyalar bir joyda", html`
    <form id="login-form" class="flex flex-col gap-gutter-md" novalidate>
      ${field("phone_number", "Telefon raqam", phoneAttrs, "+998 ")}
      <label class="flex flex-col gap-gutter-xs">
        <span class="font-label text-label-sm text-light-outline">Parol</span>
        <div class="relative">
          <input id="password" type="password" autocomplete="current-password" placeholder="••••••••" class="w-full pl-gutter-md pr-12 py-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface placeholder-light-outline font-body text-body-md outline-none focus:border-brand-pink focus:ring-2 focus:ring-brand-pink/30" />
          <button type="button" id="toggle-pw" class="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-light-outline">${icon("visibility", "text-title-md")}</button>
        </div>
        <span data-err="password" class="font-body text-body-sm text-light-error hidden"></span>
      </label>
      <p id="form-error" class="hidden font-body text-body-sm text-light-error bg-light-surface-container-low rounded-md p-gutter-sm"></p>
      <button id="submit" class="pressable w-full py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg flex items-center justify-center gap-gutter-xs">
        <span>Kirish</span>${icon("arrow_forward", "text-title-sm")}
      </button>
    </form>
    <div class="flex items-center gap-gutter-sm text-light-outline"><div class="flex-1 h-px bg-light-outline-variant"></div><span class="font-label text-label-sm">yoki</span><div class="flex-1 h-px bg-light-outline-variant"></div></div>
    <button id="to-register" class="pressable w-full py-gutter-md rounded-md bg-light-surface-container-high border border-light-outline-variant text-light-on-surface font-label text-label-lg">Ro'yxatdan o'tish</button>
  `));

  bindCommon(view, nav);
  view.querySelector("#to-register").onclick = () => nav("register");
  const form = view.querySelector("#login-form");
  form.onsubmit = async (e) => {
    e.preventDefault();
    const phone = normalizePhone(view.querySelector("#phone_number").value);
    const password = view.querySelector("#password").value;
    const errBox = view.querySelector("#form-error");
    errBox.classList.add("hidden");
    if (phone.length < 13 || !password) {
      errBox.textContent = "Telefon raqam va parolni kiriting.";
      errBox.classList.remove("hidden");
      shake(form);
      return;
    }
    const done = busy(view.querySelector("#submit"));
    try {
      const user = await auth.login(phone, password);
      toast(`Xush kelibsiz${user.first_name ? `, ${user.first_name}` : ""}!`, "success");
      nav("home", { replace: true });
    } catch (err) {
      done();
      if (!showFieldErrors(view, err)) {
        errBox.textContent = err.message;
        errBox.classList.remove("hidden");
      }
      shake(form);
    }
  };
}

export async function register({ view, nav }) {
  view.innerHTML = String(frame("Ro'yxatdan o'tish", "Bir daqiqada hisob oching va marosimingizni rejalashtiring", html`
    <form id="reg-form" class="flex flex-col gap-gutter-md" novalidate>
      ${field("phone_number", "Telefon raqam", phoneAttrs, "+998 ")}
      ${field("password", "Parol", 'type="password" autocomplete="new-password" placeholder="Kamida 8 belgi"')}
      ${field("password_confirm", "Parolni tasdiqlang", 'type="password" autocomplete="new-password" placeholder="Parolni qayta kiriting"')}
      <p id="form-error" class="hidden font-body text-body-sm text-light-error bg-light-surface-container-low rounded-md p-gutter-sm"></p>
      <button id="submit" class="pressable w-full py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg">Hisob yaratish</button>
    </form>
    <button id="to-login" class="pressable w-full py-gutter-sm rounded-md text-light-outline font-label text-label-lg">Hisobingiz bormi? <span class="text-brand-pink">Kirish</span></button>
  `));

  bindCommon(view, nav);
  view.querySelector("#to-login").onclick = () => nav("login", { replace: true });
  const form = view.querySelector("#reg-form");
  form.onsubmit = async (e) => {
    e.preventDefault();
    const phone = normalizePhone(view.querySelector("#phone_number").value);
    const pw = view.querySelector("#password").value;
    const pw2 = view.querySelector("#password_confirm").value;
    const errBox = view.querySelector("#form-error");
    errBox.classList.add("hidden");
    if (pw !== pw2) {
      showFieldErrors(view, { fieldErrors: { password_confirm: "Parollar mos kelmadi." } });
      shake(form);
      return;
    }
    const done = busy(view.querySelector("#submit"));
    try {
      await auth.register(phone, pw, pw2);
      toast("Hisob yaratildi!", "success");
      nav("home", { replace: true });
    } catch (err) {
      done();
      if (!showFieldErrors(view, err)) {
        errBox.textContent = err.message;
        errBox.classList.remove("hidden");
      }
      shake(form);
    }
  };
}

export async function server({ view, nav, back }) {
  view.innerHTML = String(html`<div class="min-h-screen bg-light-surface safe-top px-page-margin pt-gutter-lg flex flex-col gap-gutter-lg">
    <div class="flex items-center gap-gutter-md">
      <button id="back-btn" class="pressable w-10 h-10 rounded-full bg-light-surface-container border border-light-outline-variant flex items-center justify-center">${icon("arrow_back", "text-title-md")}</button>
      <h1 class="font-headline text-headline-md">Server sozlamasi</h1>
    </div>
    <div class="anim-fade-up bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-md">
      <p class="font-body text-body-md text-light-on-surface-variant">Ilova ulanadigan MarosimGo backend manzili. API <span class="font-mono">/api/v1/</span> shu manzil ostida bo'lishi kerak.</p>
      ${field("server-url", "Server manzili", 'type="url" inputmode="url" autocapitalize="off" spellcheck="false"', getServer())}
      <div id="check-result" class="hidden font-body text-body-sm rounded-md p-gutter-sm"></div>
      <div class="grid grid-cols-2 gap-gutter-sm">
        <button id="check" class="pressable py-gutter-md rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg">Tekshirish</button>
        <button id="save" class="pressable py-gutter-md rounded-md grad text-light-on-primary font-label text-label-lg">Saqlash</button>
      </div>
      <button id="reset" class="pressable py-gutter-sm rounded-md text-light-outline font-label text-label-sm">Standart: ${DEFAULT_SERVER}</button>
    </div>
  </div>`);
  view.querySelector("#back-btn").onclick = back;
  const input = view.querySelector("#server-url");
  const result = view.querySelector("#check-result");
  const show = (ok, text) => {
    result.className = `anim-scale-in font-body text-body-sm rounded-md p-gutter-sm ${ok ? "bg-light-surface-container text-light-tertiary" : "bg-light-surface-container text-light-error"}`;
    result.textContent = text;
  };
  view.querySelector("#check").onclick = async (e) => {
    const done = busy(e.currentTarget);
    const prev = getServer();
    setServer(input.value);
    try {
      await request("/health/live/", { auth: false, timeout: 8000 });
      show(true, "Server javob berdi ✓");
    } catch (err) {
      show(false, err.message);
    } finally {
      setServer(prev);
      done();
    }
  };
  view.querySelector("#save").onclick = () => {
    if (!/^https?:\/\/.+/i.test(input.value.trim())) { show(false, "Manzil http:// yoki https:// bilan boshlanishi kerak."); return; }
    setServer(input.value);
    toast("Server saqlandi", "success");
    back();
  };
  view.querySelector("#reset").onclick = () => { input.value = DEFAULT_SERVER; };
}

function bindCommon(view, nav) {
  view.querySelector("#server-link").onclick = () => nav("server");
  const pw = view.querySelector("#toggle-pw");
  if (pw) pw.onclick = () => {
    const input = view.querySelector("#password");
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    pw.innerHTML = String(icon(show ? "visibility_off" : "visibility", "text-title-md anim-pop"));
  };
}
