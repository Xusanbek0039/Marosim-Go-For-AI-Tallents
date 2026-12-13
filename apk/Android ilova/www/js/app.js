import { auth, isLoggedIn, setSessionExpiredHandler } from "./api.js";
import { closeTopSheet, html, icon, installRipple, raw, toast } from "./ui.js";
import { bindLensDrag, consumeDragClick, moveLens } from "./glassnav.js";

import * as authScreens from "./screens/auth.js";
import * as home from "./screens/home.js";
import * as catalog from "./screens/catalog.js";
import * as serviceScreens from "./screens/services.js";
import * as aiStudio from "./screens/ai.js";
import * as tryonScreens from "./screens/tryon.js";
import * as bookings from "./screens/bookings.js";
import * as profile from "./screens/profile.js";
import * as invites from "./screens/invites.js";

/* ------------------------------------------------------------------ routes */
const TABS = [
  { path: "home", label: "Marosimlar", icon: "home" },
  { path: "catalog", label: "Katalog", icon: "storefront" },
  { path: "ai", label: "AI Studio", icon: "auto_awesome" },
  { path: "bookings", label: "Bronlarim", icon: "event_available" },
  { path: "profile", label: "Profil", icon: "person" },
];

const ROUTES = [
  { re: /^login$/, screen: authScreens.login, public: true, bare: true },
  { re: /^register$/, screen: authScreens.register, public: true, bare: true },
  { re: /^server$/, screen: authScreens.server, public: true, bare: true },
  { re: /^home$/, screen: home.render, tab: "home" },
  { re: /^ceremony\/([\w-]+)$/, screen: home.ceremony, title: "Marosim" },
  { re: /^catalog(?:\/(studios|services))?(?:\/(KORTEJ|HOME_DECOR|BIRTHDAY_DECOR))?$/, screen: catalog.render, tab: "catalog" },
  { re: /^service\/([\w-]+)(?:\/(KORTEJ|HOME_DECOR|BIRTHDAY_DECOR))?$/, screen: serviceScreens.detail, title: "Xizmat" },
  { re: /^venue\/([\w-]+)$/, screen: catalog.venue, title: "To'yxona" },
  { re: /^studio\/([\w-]+)$/, screen: catalog.studio, title: "Studiya" },
  { re: /^ai$/, screen: aiStudio.render, tab: "ai" },
  { re: /^plans$/, screen: aiStudio.plans, title: "AI reja" },
  { re: /^plan\/([\w-]+)$/, screen: aiStudio.plan, title: "Reja tafsilotlari" },
  { re: /^tryon$/, screen: tryonScreens.render, title: "Kiyib ko'rish" },
  { re: /^looks$/, screen: tryonScreens.looks, title: "Obrazlarim" },
  { re: /^bookings$/, screen: bookings.render, tab: "bookings" },
  { re: /^profile$/, screen: profile.render, tab: "profile" },
  { re: /^chats$/, screen: profile.chats, title: "Xabarlar" },
  { re: /^chat\/([\w-]+)$/, screen: profile.chat, title: "Suhbat" },
  { re: /^support$/, screen: profile.support, title: "Yordam" },
  { re: /^ticket\/([\w-]+)$/, screen: profile.ticket, title: "Murojaat" },
  { re: /^subscription$/, screen: profile.subscription, title: "Obuna" },
  { re: /^invites$/, screen: invites.render, title: "Taklifnomalar" },
  { re: /^invite\/(new|[\w-]+)$/, screen: (ctx) => invites.editor(ctx, ctx.params[0]), title: "Taklifnoma" },
  { re: /^invite\/([\w-]+)\/answers$/, screen: (ctx) => invites.answers(ctx, ctx.params[0]), title: "Javoblar" },
];

const app = document.getElementById("app");
let history_ = [];
let current = null;

/* Navigatsiya tarixi: history_ — yagona manba. Brauzer tarixi o'smaydi (har bir o'tish
 * location.replace), shuning uchun "Orqaga" (ekrandagi tugma ham, telefon tugmasi ham)
 * har doim aynan kelgan sahifaga qaytaradi — pastki menyu bo'limlari orasida ham. */
let replaceTop = false;
let goingBack = false;
function go(path) {
  const target = `#/${path}`;
  if (location.hash === target) render();
  else location.replace(target);
}
export function nav(path, { replace = false } = {}) {
  replaceTop = replace;
  goingBack = false;
  go(path.replace(/^#?\/?/, ""));
}
export function back() {
  if (history_.length > 1) {
    history_.pop();
    replaceTop = false;
    goingBack = true;
    go(history_[history_.length - 1]);
  } else nav("home", { replace: true });
}

function resolve(hash) {
  const path = hash.replace(/^#\/?/, "") || "home";
  for (const r of ROUTES) {
    const m = r.re.exec(path);
    if (m) return { route: r, params: m.slice(1), path };
  }
  return { route: ROUTES.find((r) => r.tab === "home"), params: [], path: "home" };
}

/* ------------------------------------------------------------------ shell */
function shell(route) {
  const header = route.tab
    ? html`<header class="sticky top-0 z-30 safe-top bg-light-surface-container-lowest/95 backdrop-blur border-b border-light-outline-variant">
        <div class="px-page-margin py-gutter-md flex items-center justify-between gap-gutter-sm">
          <button data-go="home" class="flex items-center gap-gutter-sm">
            <div class="w-9 h-9 rounded-md bg-light-surface-container-high border border-light-outline-variant flex items-center justify-center shrink-0 overflow-hidden">
              <img src="assets/logo.png" alt="" class="w-7 h-7 object-contain" />
            </div>
            <div class="flex items-baseline font-headline text-headline-md">
              <span class="text-light-on-surface">Marosim</span><span class="text-brand-orange">Go</span>
            </div>
          </button>
          <div class="flex items-center gap-gutter-sm">
            <button data-go="chats" aria-label="Xabarlar" class="glass-btn inline-flex items-center justify-center w-10 h-10 rounded-full text-light-on-surface">
              ${icon("chat_bubble_outline", "text-title-md")}
              <span id="chat-dot" class="hidden absolute top-2 right-2 w-2 h-2 rounded-full bg-brand-pink pulse-dot"></span>
            </button>
          </div>
        </div>
      </header>`
    : html`<header class="sticky top-0 z-30 safe-top bg-light-surface-container-lowest/95 backdrop-blur border-b border-light-outline-variant">
        <div class="px-page-margin py-gutter-md flex items-center gap-gutter-md">
          <button id="back-btn" aria-label="Orqaga" class="glass-btn w-10 h-10 rounded-full flex items-center justify-center text-light-on-surface">${icon("arrow_back", "text-title-md")}</button>
          <h1 id="page-title" class="font-headline text-headline-md text-light-on-surface truncate">${route.title || ""}</h1>
        </div>
      </header>`;

  const tabs = route.tab
    ? html`<nav aria-label="Asosiy panel" class="glass-dock">
        <ul id="tabbar" class="glass-bar grid grid-cols-5 items-center">
          <li id="nav-pill" class="glass-lens" aria-hidden="true"></li>
          ${TABS.map((t) => html`<li><button data-tab="${t.path}" class="nav-btn w-full flex flex-col items-center justify-center gap-[2px] py-[7px] rounded-full ${t.path === route.tab ? "is-active" : ""}" ${raw(t.path === route.tab ? 'aria-current="page"' : "")}>
            ${icon(t.icon, "nav-ic text-[24px]", t.path === route.tab)}
            <span class="nav-label font-label text-[11.5px] leading-4 tracking-[-0.2px] whitespace-nowrap">${t.label}</span>
          </button></li>`)}
        </ul>
      </nav>`
    : "";

  app.innerHTML = String(html`<div class="min-h-screen bg-light-surface flex flex-col">
    ${header}
    <main id="view" class="flex-1 px-page-margin pt-gutter-lg ${route.tab ? "pb-28" : "pb-gutter-xl"} flex flex-col gap-gutter-lg"></main>
    ${tabs}
  </div>`);

  app.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => nav(b.dataset.go)));
  app.querySelector("#back-btn")?.addEventListener("click", back);
  app.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => {
    if (consumeDragClick()) return;
    if (b.dataset.tab === current?.route?.tab) { window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    nav(b.dataset.tab);
  }));
  bindLensDrag((tab) => nav(tab));
  const pillTarget = app.querySelector('[data-tab][aria-current="page"]');
  if (pillTarget) requestAnimationFrame(() => moveLens(pillTarget, { animate: true }));
  return app.querySelector("#view");
}

/** Tabdan tabga o'tishda header va pastki menyu qayta chizilmaydi: faqat sahifa almashadi,
 *  shuning uchun indikator animatsiyasi uzilmaydi. */
function switchTab(route) {
  const old = app.querySelector("#view");
  const view = document.createElement("main");
  view.id = "view";
  view.className = [...old.classList].filter((c) => c !== "page" && !c.startsWith("page-enter")).join(" ");
  old.replaceWith(view);
  const btn = app.querySelector(`[data-tab="${route.tab}"]`);
  app.querySelectorAll("[data-tab]").forEach((b) => {
    const on = b === btn;
    if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    b.querySelector(".nav-ic")?.classList.toggle("fill-icon", on);
  });
  moveLens(btn, { animate: true });
  return view;
}

export async function logout() {
  await auth.logout();
  toast("Hisobdan chiqdingiz");
  history_ = [];
  nav("login", { replace: true });
}

/* ----------------------------------------------------------------- render */
let renderToken = 0;
async function render() {
  const { route, params, path } = resolve(location.hash);
  if (!route.public && !isLoggedIn()) { nav("login", { replace: true }); return; }
  if (route.public && route.bare && isLoggedIn() && path !== "server") { nav("home", { replace: true }); return; }

  // navigation direction for the page transition
  let direction = "forward";
  if (goingBack) direction = "back";
  else if (route.bare) history_ = [path]; // kirish ekranlari — tarix boshi
  else {
    const idx = history_.lastIndexOf(path);
    const top = history_[history_.length - 1];
    if (top && resolve(`#/${top}`).route.bare) history_ = [path]; // kirgandan keyin yangi boshlanish
    else if (idx >= 0 && idx === history_.length - 1) direction = "same"; // bo'sh tarixda idx=-1 ham "-1" — tekshiruvsiz hech narsa yozilmasdi
    else if (idx >= 0) { history_.length = idx + 1; direction = "back"; } // avval ochilgan sahifaga qaytish
    else if (replaceTop && history_.length) history_[history_.length - 1] = path;
    else history_.push(path);
  }
  goingBack = false;
  replaceTop = false;
  const prevTab = current?.route?.tab;
  const tabSwitch = Boolean(route.tab && prevTab && document.getElementById("tabbar"));
  if (route.tab && prevTab) {
    const order = (t) => TABS.findIndex((x) => x.path === t);
    direction = order(route.tab) > order(prevTab) ? "tab-right" : order(route.tab) < order(prevTab) ? "tab-left" : "same";
  }

  const token = ++renderToken;
  current = { route, params, path };
  window.scrollTo(0, 0);

  let view;
  if (route.bare) {
    app.innerHTML = '<main id="view" class="min-h-screen"></main>';
    view = app.querySelector("#view");
  } else if (tabSwitch) {
    view = switchTab(route);
  } else {
    view = shell(route);
  }
  const enter = { back: "page-enter-back", same: "page-enter-tab", "tab-right": "page-enter-tab-right", "tab-left": "page-enter-tab-left" };
  view.classList.add("page", enter[direction] || "page-enter-forward");

  const ctx = {
    view,
    params,
    nav,
    back,
    isActive: () => token === renderToken,
    setTitle: (t) => { const el = document.getElementById("page-title"); if (el) el.textContent = t; },
  };
  try {
    await route.screen(ctx);
  } catch (err) {
    console.error(err);
    if (ctx.isActive()) toast(err.message || "Xatolik", "error");
  }
}

/* ------------------------------------------------------------------- boot */
setSessionExpiredHandler(() => {
  toast("Sessiya tugadi. Qayta kiring.", "error");
  history_ = [];
  nav("login", { replace: true });
});

function setupNative() {
  const cap = window.Capacitor;
  const plugins = cap?.Plugins || {};
  try {
    const dark = document.documentElement.classList.contains("dark");
    plugins.StatusBar?.setStyle({ style: dark ? "DARK" : "LIGHT" });
    plugins.StatusBar?.setBackgroundColor({ color: dark ? "#141513" : "#FFFFFF" });
  } catch { /* brauzerda */ }
  plugins.App?.addListener("backButton", () => {
    if (closeTopSheet()) return;
    const { route, path } = resolve(location.hash);
    if (path === "login") { plugins.App.exitApp(); return; }
    if (path === "register" || path === "server") { nav("login", { replace: true }); return; }
    if (history_.length > 1) { back(); return; } // kelgan joyiga
    if (route.tab === "home") { plugins.App.exitApp(); return; }
    nav("home", { replace: true });
  });
}
export function applyTheme(dark) {
  document.documentElement.classList.toggle("dark", dark);
  try { localStorage.setItem("mg_theme", dark ? "dark" : "light"); } catch { /* */ }
  // Keyingi ishga tushirishda Android'ning tizim ekrani ham shu mavzu fonida chiqsin.
  try { window.MGNative?.setTheme(dark ? "dark" : "light"); } catch { /* */ }
  const plugins = window.Capacitor?.Plugins || {};
  try {
    plugins.StatusBar?.setStyle({ style: dark ? "DARK" : "LIGHT" });
    plugins.StatusBar?.setBackgroundColor({ color: dark ? "#141513" : "#FFFFFF" });
  } catch { /* */ }
}

installRipple();
setupNative();
window.addEventListener("hashchange", render);

render().finally(() => {
  // Loading ekran (tools/mg-loader) o'z intro animatsiyasini oxirigacha ko'rsatib, keyin yopiladi.
  window.MGLoader?.ready();
});
