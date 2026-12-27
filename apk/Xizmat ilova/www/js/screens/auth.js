import { auth, DEFAULT_SERVER, getServer, request, setServer } from "../api.js";
import { CATEGORIES, REGIONS, direction } from "../provider.js";
import { authFrame, bindAuth, bindPhone, failFields, passwordField, PHONE_SHORT, phoneField, textField } from "../authui.js";
import { busy, field, html, icon, shake, showFieldErrors, toast } from "../ui.js";

export async function login({ view, nav }) {
  view.innerHTML = String(authFrame("Xush kelibsiz", "Buyurtmalar, kalendar va jamoangiz — bir ilovada", html`
    <form id="login-form" novalidate>
      ${phoneField()}
      ${passwordField("password", "Parol", "current-password", "Parolingiz")}
      <p id="form-error" class="au-err hidden" role="alert"></p>
      <button id="submit" class="au-go pressable"><span>Kirish</span>${icon("arrow_forward", "text-title-md")}</button>
    </form>
    <button id="to-register" class="au-alt pressable">Hisobingiz yo'qmi? <b>Ro'yxatdan o'tish</b></button>
  `, { tag: "Kortej va dekoratsiya xizmatlari" }));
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

/* ------------------------------------------------------------- register */
/** Ro'yxatdan o'tish: 1) yo'nalish, 2) hisob + (ixtiyoriy) biznes. SMS backendda o'chiq bo'lsa kod so'ralmaydi;
 *  yoqilgan bo'lsa server "code" xatosini qaytaradi va kod maydoni shu zahoti ochiladi. */
export async function register(ctx) {
  const { view, nav } = ctx;
  let kind = direction.get() || "";
  let mode = "own"; // own — biznes/guruh ochaman; join — guruhga ID bilan qo'shilaman / keyinroq

  const step1 = () => {
    view.innerHTML = String(authFrame("Ro'yxatdan o'tish", "Qaysi xizmatni ko'rsatasiz?", html`
      <div id="kinds" class="flex flex-col gap-gutter-sm">
        ${Object.entries(CATEGORIES).map(([key, c]) => html`<button data-kind="${key}" class="pressable card text-left p-gutter-md rounded-lg border ${key === kind ? "border-brand-pink bg-light-surface-container-low" : "border-light-outline-variant bg-light-surface-container-lowest"} flex items-center gap-gutter-md">
          <div class="w-12 h-12 rounded-lg grad-br text-light-on-primary flex items-center justify-center shrink-0">${icon(c.icon, "text-title-lg", true)}</div>
          <div class="min-w-0 flex-1"><p class="font-title text-title-sm">${c.long}</p><p class="font-body text-body-sm text-light-outline">${c.hint}</p></div>
          ${icon("chevron_right", "text-light-outline")}
        </button>`)}
      </div>
      <button id="to-login" class="au-alt pressable">Hisobingiz bormi? <b>Kirish</b></button>
    `, { cls: "au-reg au-long" }));
    bindAuth(view, nav);
    view.querySelector("#to-login").onclick = () => nav("login", { replace: true });
    view.querySelectorAll("[data-kind]").forEach((b) => (b.onclick = () => { kind = b.dataset.kind; direction.set(kind); step2(); }));
  };

  const step2 = () => {
    const c = CATEGORIES[kind];
    const kortej = kind === "KORTEJ";
    const otherDecor = kind === "HOME_DECOR" ? "BIRTHDAY_DECOR" : "HOME_DECOR";
    view.innerHTML = String(authFrame(c.label, kortej ? "Guruh boshlig'i guruh ochadi, a'zolar guruh ID raqami bilan qo'shiladi" : "Hisob oching va biznesingizni qo'shing", html`
      <button id="change-kind" class="au-kind pressable self-start flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-surface-container border border-light-outline-variant font-label text-label-sm">${icon(c.icon, "text-title-sm text-brand-pink", true)} ${c.long} ${icon("edit", "text-[16px] text-light-outline")}</button>
      <form id="reg-form" novalidate>
        <div class="grid grid-cols-2 gap-gutter-sm">
          ${textField("first_name", "Ism", 'autocomplete="given-name" placeholder="Jasur"')}
          ${textField("last_name", "Familiya", 'autocomplete="family-name" placeholder="Karimov"')}
        </div>
        ${phoneField()}
        <div id="code-row" class="hidden flex-col gap-gutter-xs">
          <div class="flex gap-gutter-sm items-end">
            <div class="flex-1">${textField("code", "SMS kod", 'inputmode="numeric" maxlength="6" placeholder="••••••"')}</div>
            <button type="button" id="send-code" class="pressable mb-[2px] px-gutter-md py-gutter-md rounded-md bg-light-surface-container-high border border-light-outline-variant font-label text-label-lg">Kod olish</button>
          </div>
        </div>
        ${passwordField("password", "Parol", "new-password", "Kamida 8 belgi")}
        ${passwordField("password_confirm", "Parolni takrorlang", "new-password", "Parolni qayta kiriting")}

        <div class="grid grid-cols-2 gap-gutter-xs p-1 rounded-lg bg-light-surface-container">
          <button type="button" data-mode="own" class="mode-btn pressable py-gutter-sm rounded-md font-label text-label-lg">${kortej ? "Guruh ochaman" : "Biznes qo'shaman"}</button>
          <button type="button" data-mode="join" class="mode-btn pressable py-gutter-sm rounded-md font-label text-label-lg">${kortej ? "Guruhga qo'shilaman" : "Keyinroq"}</button>
        </div>
        <div id="biz" class="flex flex-col gap-gutter-md">
          ${textField("business_name", kortej ? "Guruh (kortej) nomi" : "Biznes nomi", `placeholder="${kortej ? "Oq Limuzin Kortej" : "Gulzor Dekor"}"`)}
          <div class="au-field">
            <label class="au-label" for="region">Viloyat</label>
            <div class="au-box"><select id="region">${Object.entries(REGIONS).map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select></div>
            <span data-err="region" class="au-err hidden"></span>
          </div>
          ${textField("district", "Tuman / shahar", 'placeholder="Yunusobod"')}
          ${kortej ? "" : html`<label class="flex items-start gap-gutter-sm p-gutter-md rounded-md bg-light-surface-container-low">
            <input id="both" type="checkbox" class="mt-1 w-5 h-5 accent-[var(--brand-pink)]" />
            <span class="font-body text-body-sm"><b class="font-title">${CATEGORIES[otherDecor].long}</b> ham qilaman — mijozlar ikkala bo'limda ham topadi</span>
          </label>`}
        </div>
        <p id="join-hint" class="hidden font-body text-body-sm text-light-on-surface-variant bg-light-surface-container-low rounded-md p-gutter-md">
          ${kortej ? "Hisob ochilgach Profil → \"Guruhga qo'shilish\" bo'limida boshliqdan olgan 6 xonali guruh ID raqamini kiritasiz. Boshliq so'rovni qabul qilgach, buyurtmalar haqidagi xabarlar sizga ham keladi." : "Hisob ochilgach biznesingizni ilovaning o'zida qo'shasiz yoki mavjud jamoaga ID raqami orqali qo'shilasiz."}
        </p>
        <p id="form-error" class="au-err hidden" role="alert"></p>
        <button id="submit" class="au-go pressable">
          <span>Ro'yxatdan o'tish</span>${icon("check", "text-title-sm")}
        </button>
      </form>
      <p class="font-body text-[12px] text-light-outline text-center">Biznes administrator tasdiqlagach mijozlar katalogida ko'rinadi.</p>
    `, { cls: "au-reg au-long" }));
    bindAuth(view, nav);
    view.querySelector("#change-kind").onclick = step1;
    const drawMode = () => {
      view.querySelectorAll(".mode-btn").forEach((b) => {
        const on = b.dataset.mode === mode;
        b.classList.toggle("bg-light-surface-container-lowest", on);
        b.classList.toggle("shadow", on);
        b.classList.toggle("text-light-outline", !on);
      });
      view.querySelector("#biz").classList.toggle("hidden", mode !== "own");
      view.querySelector("#join-hint").classList.toggle("hidden", mode === "own");
    };
    view.querySelectorAll(".mode-btn").forEach((b) => (b.onclick = () => { mode = b.dataset.mode; drawMode(); }));
    drawMode();

    const codeRow = view.querySelector("#code-row");
    const showCode = () => { codeRow.classList.remove("hidden"); codeRow.classList.add("flex"); };
    const phoneInput = bindPhone(view.querySelector("#phone_number"));
    view.querySelector("#send-code").onclick = async (e) => {
      const phone = phoneInput.full();
      const stop = busy(e.currentTarget);
      try {
        await request("/auth/phone/otp/", { method: "POST", auth: false, body: { phone_number: phone, purpose: "REGISTER_PROVIDER" } });
        toast("Kod SMS orqali yuborildi", "success");
      } catch (err) {
        if (!showFieldErrors(view, err)) toast(err.message, "error");
      } finally { stop(); }
    };

    const form = view.querySelector("#reg-form");
  form.onsubmit = async (e) => {
      e.preventDefault();
      const val = (id) => view.querySelector(`#${id}`)?.value.trim() || "";
      const errBox = view.querySelector("#form-error");
      errBox.classList.add("hidden");
      const body = {
        first_name: val("first_name"),
        last_name: val("last_name"),
        phone_number: phoneInput.full(),
        password: view.querySelector("#password").value,
        password_confirm: view.querySelector("#password_confirm").value,
      };
      if (val("code")) body.code = val("code");
      if (mode === "own") {
        Object.assign(body, { business_name: val("business_name"), category: kind, region: val("region"), district: val("district") });
        if (view.querySelector("#both")?.checked) body.extra_category = otherDecor;
      }
      const local = {};
      if (!body.first_name) local.first_name = "Ismingizni kiriting.";
      if (!phoneInput.complete()) local.phone_number = PHONE_SHORT;
      if (body.password.length < 8) local.password = "Parol kamida 8 belgi bo'lsin.";
      if (body.password !== body.password_confirm) local.password_confirm = "Parollar mos kelmadi.";
      if (mode === "own" && !body.business_name) local.business_name = kortej ? "Guruh nomini kiriting." : "Biznes nomini kiriting.";
      if (Object.keys(local).length) {
        failFields(view, form, local);
        return;
      }
      const done = busy(view.querySelector("#submit"));
      try {
        const res = await auth.register(body);
        toast(res.provider ? `"${res.provider.name}" ochildi!` : "Hisob ochildi!", "success");
        nav(res.provider ? "home" : "start", { replace: true });
      } catch (err) {
        done();
        if (err.fieldErrors?.code) showCode();
        if (!showFieldErrors(view, err)) {
          errBox.textContent = err.message;
          errBox.classList.remove("hidden");
        }
        shake(form);
      }
    };
  };

  if (kind) step2(); else step1();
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
