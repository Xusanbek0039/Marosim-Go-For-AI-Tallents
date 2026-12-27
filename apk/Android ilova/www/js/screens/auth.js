import { auth, DEFAULT_SERVER, getServer, request, setServer } from "../api.js";
import { authFrame, bindAuth, bindPhone, failFields, passwordField, PHONE_SHORT, phoneField } from "../authui.js";
import { busy, field, html, icon, shake, showFieldErrors, toast } from "../ui.js";

export async function login({ view, nav }) {
  view.innerHTML = String(authFrame("Xush kelibsiz", "Marosimlaringiz, to'yxona va studiyalar bir joyda", html`
    <form id="login-form" novalidate>
      ${phoneField()}
      ${passwordField("password", "Parol", "current-password", "Parolingiz")}
      <p id="form-error" class="au-err hidden" role="alert"></p>
      <button id="submit" class="au-go pressable"><span>Kirish</span>${icon("arrow_forward", "text-title-md")}</button>
    </form>
    <button id="to-register" class="au-alt pressable">Hisobingiz yo'qmi? <b>Ro'yxatdan o'tish</b></button>
  `));

  bindAuth(view, nav);
  view.querySelector("#to-register").onclick = () => nav("register");
  const form = view.querySelector("#login-form");
  const phoneInput = bindPhone(view.querySelector("#phone_number"));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const phone = phoneInput.full();
    const password = view.querySelector("#password").value;
    const errBox = view.querySelector("#form-error");
    errBox.classList.add("hidden");
    if (!phoneInput.complete()) { failFields(view, form, { phone_number: PHONE_SHORT }); return; }
    if (!password) { failFields(view, form, { password: "Parolni kiriting." }); return; }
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
  view.innerHTML = String(authFrame("Ro'yxatdan o'tish", "Bir daqiqada hisob oching va marosimingizni rejalashtiring", html`
    <form id="reg-form" novalidate>
      ${phoneField()}
      ${passwordField("password", "Parol", "new-password", "Kamida 8 belgi")}
      ${passwordField("password_confirm", "Parolni tasdiqlang", "new-password", "Parolni qayta kiriting")}
      <p id="form-error" class="au-err hidden" role="alert"></p>
      <button id="submit" class="au-go pressable">Hisob yaratish</button>
    </form>
    <button id="to-login" class="au-alt pressable">Hisobingiz bormi? <b>Kirish</b></button>
  `, { cls: "au-reg" }));

  bindAuth(view, nav);
  view.querySelector("#to-login").onclick = () => nav("login", { replace: true });
  const form = view.querySelector("#reg-form");
  const phoneInput = bindPhone(view.querySelector("#phone_number"));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const phone = phoneInput.full();
    const pw = view.querySelector("#password").value;
    const pw2 = view.querySelector("#password_confirm").value;
    const errBox = view.querySelector("#form-error");
    errBox.classList.add("hidden");
    if (!phoneInput.complete()) { failFields(view, form, { phone_number: PHONE_SHORT }); return; }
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
