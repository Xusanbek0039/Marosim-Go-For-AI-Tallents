// Kirish ekranlarining umumiy qismi (uchala ilovada bir xil): sarlavha, maydonlar, telefon raqam, klaviatura.
import { html, icon, raw, shake, showFieldErrors } from "./ui.js";

// Telefon maydoni: "+998" qotirilgan, foydalanuvchi faqat 9 ta raqam yozadi (jami 12 ta).
// Ko'rinishi: +998 88 229 20 28

const LOCAL = 9;
const digitsOf = (s) => String(s || "").replace(/\D/g, "");
export function groupDigits(d) {
  return [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean).join(" ");
}
/** Butun raqam qo'yilganda (nusxa, avtoto'ldirish) davlat kodini olib tashlaydi. */
function stripCode(text) {
  const d = digitsOf(text);
  return d.startsWith("998") && (d.length >= 12 || String(text).trim().startsWith("+")) ? d.slice(3) : d;
}
/** Bitta tahrirdan keyingi raqamlar va kursordan oldingi raqamlar soni. */
export function nextPhone(prev, text, caret, inputType = "") {
  let d = digitsOf(text), before = digitsOf(text.slice(0, caret)).length;
  if (inputType === "deleteContentBackward" && d === prev && before > 0) {
    // Bo'sh joy o'chirildi: undan oldingi raqamni o'chiramiz, aks holda kursor qotib qoladi.
    d = d.slice(0, before - 1) + d.slice(before);
    before -= 1;
  } else if (d.length > LOCAL) {
    if (d.length === prev.length + 1) { d = prev; before = Math.max(0, before - 1); }  // 10-raqam yozilmaydi
    else { d = stripCode(text).slice(0, LOCAL); before = d.length; }
  } else if (String(text).trim().startsWith("+")) { d = stripCode(text); before = d.length; }
  return { digits: d, before };
}

export const phoneField = () => html`<div class="au-field">
  <label class="au-label" for="phone_number">Telefon raqam</label>
  <div class="au-box au-phone">
    <span class="au-code" id="phone-code">
      <svg viewBox="0 0 24 16" aria-hidden="true"><rect width="24" height="16" fill="#fff"/><rect width="24" height="5" fill="#0099b5"/><rect y="11" width="24" height="5" fill="#1eb53a"/><path d="M0 5.25h24M0 10.75h24" stroke="#ce1126" stroke-width=".5"/><circle cx="4" cy="2.5" r="1.7" fill="#fff"/><circle cx="4.7" cy="2.5" r="1.7" fill="#0099b5"/></svg>
      +998</span>
    <input id="phone_number" type="tel" inputmode="numeric" autocomplete="tel-national" placeholder="90 123 45 67" aria-describedby="phone-code" />
  </div>
  <span data-err="phone_number" class="au-err hidden"></span>
</div>`;

export function bindPhone(input) {
  let digits = "";
  input.addEventListener("input", (e) => {
    const r = nextPhone(digits, input.value, input.selectionStart ?? input.value.length, e.inputType);
    digits = r.digits;
    const text = groupDigits(digits);
    let pos = 0;
    for (let n = 0; n < r.before && pos < text.length; pos++) if (text[pos] !== " ") n++;
    input.value = text;
    if (document.activeElement === input) input.setSelectionRange(pos, pos);
  });
  return { full: () => `+998${digits}`, complete: () => digits.length === LOCAL };
}

export const PHONE_SHORT = "Raqamni to'liq kiriting, masalan +998 90 123 45 67.";

export const textField = (id, label, attrs = "") => html`<div class="au-field">
  <label class="au-label" for="${id}">${label}</label>
  <div class="au-box"><input id="${id}" ${raw(attrs)} /></div>
  <span data-err="${id}" class="au-err hidden"></span>
</div>`;

export const passwordField = (id, label, autocomplete, placeholder) => html`<div class="au-field">
  <label class="au-label" for="${id}">${label}</label>
  <div class="au-box">
    <input id="${id}" type="password" autocomplete="${autocomplete}" placeholder="${placeholder}" />
    <button type="button" class="au-eye" data-eye="${id}" aria-label="Parolni ko'rsatish">${icon("visibility", "text-title-md")}</button>
  </div>
  <span data-err="${id}" class="au-err hidden"></span>
</div>`;

// Klaviatura ochilganda sahifa kichrayadi (faqat kirish ekranlarida), shunda u yuqoriga-pastga siljimaydi.
const keyboardResize = () => {
  const on = /^#\/(login|register)/.test(location.hash);
  try { window.MGNative?.setKeyboardResize(on); } catch { /* brauzerda */ }
};
window.addEventListener("hashchange", keyboardResize);

export function authFrame(title, subtitle, body, { cls = "", tag = "" } = {}) {
  keyboardResize();
  return html`<div class="au ${cls}">
    <div class="au-brand">
      <img src="assets/logo.png" alt="" width="580" height="464" />
      <div class="au-word">Marosim<b>G</b><i>O</i></div>
      <svg class="au-wave" viewBox="0 0 158 10" aria-hidden="true"><path pathLength="100" d="M2 6C40 0 70 4 96 7s44 1 60-4" fill="none" stroke="#155fe0" stroke-width="2" stroke-linecap="round"/></svg>
      ${tag ? html`<div class="au-tag">${tag}</div>` : ""}
    </div>
    <h1>${title}</h1>
    <p class="au-sub">${subtitle}</p>
    ${body}
    <button id="server-link" class="au-server pressable">${icon("dns", "text-title-sm")}<span>Server sozlamasi</span></button>
  </div>`;
}

export function bindAuth(view, nav) {
  view.querySelector("#server-link").onclick = () => nav("server");
  view.querySelectorAll("[data-eye]").forEach((eye) => {
    eye.onclick = () => {
      const input = view.querySelector(`#${eye.dataset.eye}`);
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      eye.setAttribute("aria-label", show ? "Parolni yashirish" : "Parolni ko'rsatish");
      eye.innerHTML = String(icon(show ? "visibility_off" : "visibility", "text-title-md anim-pop"));
    };
  });
}

/** Xatoni maydon ostida ko'rsatib, birinchi xato maydonga o'tadi. */
export function failFields(view, form, errors) {
  showFieldErrors(view, { fieldErrors: errors });
  shake(form);
  view.querySelector(`#${Object.keys(errors)[0]}`)?.focus();
}
