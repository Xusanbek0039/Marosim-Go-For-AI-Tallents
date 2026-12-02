import { auth, isLoggedIn, setSessionExpiredHandler } from "./api.js";
import { closeTopSheet, html, icon, initials, installRipple, raw, toast } from "./ui.js";

import * as authScreens from "./screens/auth.js";
import * as home from "./screens/home.js";
import * as catalog from "./screens/catalog.js";
import * as aiStudio from "./screens/ai.js";
import * as bookings from "./screens/bookings.js";
import * as profile from "./screens/profile.js";

/* ------------------------------------------------------------------ routes */
const TABS = [
  { path: "home", label: "Marosimlar", icon: "home" },
  { path: "catalog", label: "To'yxonalar", icon: "castle" },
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
  { re: /^catalog(?:\/(studios))?$/, screen: catalog.render, tab: "catalog" },
  { re: /^venue\/([\w-]+)$/, screen: catalog.venue, title: "To'yxona" },
  { re: /^studio\/([\w-]+)$/, screen: catalog.studio, title: "Studiya" },
  { re: /^ai$/, screen: aiStudio.render, tab: "ai" },
  { re: /^plans$/, screen: aiStudio.plans, title: "AI reja" },
  { re: /^plan\/([\w-]+)$/, screen: aiStudio.plan, title: "Reja tafsilotlari" },
  { re: /^bookings$/, screen: bookings.render, tab: "bookings" },
  { re: /^profile$/, screen: profile.render, tab: "profile" },
  { re: /^chats$/, screen: profile.chats, title: "Xabarlar" },
  { re: /^chat\/([\w-]+)$/, screen: profile.chat, title: "Suhbat" },
  { re: /^support$/, screen: profile.support, title: "Yordam" },
  { re: /^ticket\/([\w-]+)$/, screen: profile.ticket, title: "Murojaat" },
  { re: /^subscription$/, screen: profile.subscription, title: "Obuna" },
];

const app = document.getElementById("app");
let history_ = [];
let current = null;

export function nav(path, { replace = false } = {}) {
  const target = `#/${path.replace(/^#?\/?/, "")}`;
  if (replace) location.replace(target);
  else location.hash = target;
}
export function back() {
  if (history_.length > 1) history.back();
  else nav("home", { replace: true });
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
  const me = auth.cachedMe();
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
            <button data-go="chats" aria-label="Xabarlar" class="pressable relative inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container border border-light-outline-variant text-light-on-surface">
              ${icon("chat_bubble_outline", "text-title-md")}
              <span id="chat-dot" class="hidden absolute top-2 right-2 w-2 h-2 rounded-full bg-brand-pink pulse-dot"></span>
            </button>
            <button id="open-drawer" aria-label="Menyu" class="pressable inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container border border-light-outline-variant text-light-on-surface">
              ${icon("menu", "text-title-md")}
            </button>
          </div>
        </div>
      </header>`
    : html`<header class="sticky top-0 z-30 safe-top bg-light-surface-container-lowest/95 backdrop-blur border-b border-light-outline-variant">
        <div class="px-page-margin py-gutter-md flex items-center gap-gutter-md">
          <button id="back-btn" aria-label="Orqaga" class="pressable w-10 h-10 rounded-full bg-light-surface-container border border-light-outline-variant flex items-center justify-center text-light-on-surface">${icon("arrow_back", "text-title-md")}</button>
          <h1 id="page-title" class="font-headline text-headline-md text-light-on-surface truncate">${route.title || ""}</h1>
        </div>
      </header>`;

  const tabs = route.tab
    ? html`<nav aria-label="Asosiy panel" class="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md z-30 bg-light-surface-container-lowest/95 backdrop-blur border-t border-light-outline-variant px-gutter-sm pt-gutter-sm safe-bottom">
        <ul id="tabbar" class="relative grid grid-cols-5 items-center gap-gutter-xs">
          <li id="nav-pill" class="nav-pill grad" aria-hidden="true"></li>
          ${TABS.map((t) => html`<li><button data-tab="${t.path}" class="nav-btn pressable w-full flex flex-col items-center justify-center gap-gutter-xs py-gutter-sm rounded-md ${t.path === route.tab ? "text-light-on-primary" : "text-light-outline"}" ${raw(t.path === route.tab ? 'aria-current="page"' : "")}>
            ${icon(t.icon, "text-title-md", t.path === route.tab)}
            <span class="font-label text-label-sm">${t.label}</span>
          </button></li>`)}
        </ul>
      </nav>`
    : "";

  const drawer = route.tab ? drawerHtml(me) : "";

  app.innerHTML = String(html`<div class="min-h-screen bg-light-surface flex flex-col">
    ${header}
    <main id="view" class="flex-1 px-page-margin pt-gutter-lg ${route.tab ? "pb-28" : "pb-gutter-xl"} flex flex-col gap-gutter-lg"></main>
    ${tabs}
    ${drawer}
  </div>`);

  app.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => { closeDrawer(); nav(b.dataset.go); }));
  app.querySelector("#back-btn")?.addEventListener("click", back);
  app.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => {
    if (b.dataset.tab === route.tab) { window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    movePill(b);
    setTimeout(() => nav(b.dataset.tab, { replace: true }), 140);
  }));
  const pillTarget = app.querySelector('[data-tab][aria-current="page"]');
  if (pillTarget) requestAnimationFrame(() => movePill(pillTarget, true));

  const backdrop = app.querySelector("#drawer");
  app.querySelector("#open-drawer")?.addEventListener("click", () => backdrop.classList.add("open"));
  backdrop?.addEventListener("click", (e) => { if (e.target === backdrop || e.target.closest("[data-close-drawer]")) closeDrawer(); });
  app.querySelector("#drawer-logout")?.addEventListener("click", logout);
  return app.querySelector("#view");
}

let lastPillX = null;
function movePill(btn, initial = false) {
  const pill = document.getElementById("nav-pill");
  if (!pill) return;
  const bar = document.getElementById("tabbar").getBoundingClientRect();
  const r = btn.getBoundingClientRect();
  const x = r.left - bar.left;
  if (initial && lastPillX !== null) {
    pill.style.transition = "none";
    pill.style.width = `${r.width}px`;
    pill.style.transform = `translateX(${lastPillX}px)`;
    void pill.offsetWidth;
    pill.style.transition = "";
  }
  pill.style.width = `${r.width}px`;
  pill.style.transform = `translateX(${x}px)`;
  lastPillX = x;
  document.querySelectorAll("[data-tab]").forEach((b) => {
    const on = b === btn;
    b.classList.toggle("text-light-on-primary", on);
    b.classList.toggle("text-light-outline", !on);
  });
}

function drawerHtml(me) {
  const link = (go, ic, label, extra = "") => html`<button data-go="${go}" class="pressable w-full flex items-center justify-between gap-gutter-md px-gutter-md py-gutter-sm rounded-md text-light-on-surface hover:bg-light-surface-container text-left">
    <span class="flex items-center gap-gutter-md">${icon(ic, "text-title-md text-light-outline")}<span class="font-body text-body-md">${label}</span></span>${extra}</button>`;
  const name = me ? (me.full_name || me.first_name || "Mijoz") : "Mijoz";
  return html`<div id="drawer" class="drawer-backdrop fixed inset-0 z-40 bg-black/40 flex justify-end">
    <aside class="drawer-panel w-80 max-w-[85vw] h-full bg-light-surface-container-lowest border-l border-light-outline-variant p-gutter-lg safe-top flex flex-col justify-between gap-gutter-lg overflow-y-auto">
      <div class="flex flex-col gap-gutter-lg">
        <div class="flex items-center justify-between gap-gutter-sm">
          <div class="flex items-center gap-gutter-sm">
            <img src="assets/logo.png" alt="" class="w-8 h-8 object-contain" />
            <span class="font-title text-title-md text-light-on-surface">Marosim<span class="text-brand-orange">Go</span></span>
          </div>
          <button data-close-drawer aria-label="Yopish" class="pressable w-9 h-9 rounded-full bg-light-surface-container border border-light-outline-variant flex items-center justify-center text-light-on-surface">${icon("close", "text-title-sm")}</button>
        </div>
        <div class="flex flex-col gap-gutter-xs">
          <span class="font-label text-label-sm text-light-outline px-gutter-sm">ASOSIY</span>
          ${link("home", "home", "Mening marosimlarim")}
          ${link("plans", "smart_toy", "AI reja")}
          ${link("ai", "auto_awesome", "AI Studio", html`<span class="font-label text-label-sm px-gutter-sm py-gutter-xs rounded-full bg-light-surface-container-highest text-brand-pink">AI</span>`)}
        </div>
        <div class="flex flex-col gap-gutter-xs">
          <span class="font-label text-label-sm text-light-outline px-gutter-sm">KATALOG</span>
          ${link("catalog", "castle", "To'yxonalar")}
          ${link("catalog/studios", "photo_camera", "Studiyalar")}
          ${link("bookings", "event_available", "Bronlarim")}
        </div>
        <div class="flex flex-col gap-gutter-xs">
          <span class="font-label text-label-sm text-light-outline px-gutter-sm">SHAXSIY</span>
          ${link("chats", "chat_bubble_outline", "Xabarlar")}
          ${link("subscription", "workspace_premium", "Obuna")}
          ${link("support", "help_outline", "Yordam")}
          ${link("profile", "person", "Profil")}
        </div>
      </div>
      <div class="p-gutter-md rounded-lg bg-light-surface-container border border-light-outline-variant flex items-center justify-between gap-gutter-sm">
        <div class="flex items-center gap-gutter-md min-w-0">
          <div class="w-10 h-10 rounded-full grad-br flex items-center justify-center shrink-0">
            <span class="font-label text-label-lg text-light-on-primary">${initials(me?.first_name, me?.last_name)}</span>
          </div>
          <div class="min-w-0">
            <div class="flex items-center gap-gutter-xs">
              <span class="font-title text-title-sm text-light-on-surface truncate">${name}</span>
              ${me?.is_verified ? icon("verified", "text-body-md text-brand-verified", true) : ""}
            </div>
            <span class="font-body text-body-sm text-light-outline">Shaxsiy kabinet</span>
          </div>
        </div>
        <button id="drawer-logout" aria-label="Chiqish" class="pressable w-9 h-9 rounded-full flex items-center justify-center text-light-outline">${icon("logout", "text-title-md")}</button>
      </div>
    </aside>
  </div>`;
}

function closeDrawer() { document.getElementById("drawer")?.classList.remove("open"); }
function drawerOpen() { return document.getElementById("drawer")?.classList.contains("open"); }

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
  const idx = history_.lastIndexOf(path);
  let direction = "forward";
  if (idx >= 0 && idx === history_.length - 2) { direction = "back"; history_.pop(); }
  else if (idx === history_.length - 1) direction = "same";
  else history_.push(path);
  if (route.tab && current?.route?.tab) direction = "tab";

  const token = ++renderToken;
  current = { route, params, path };
  window.scrollTo(0, 0);

  let view;
  if (route.bare) {
    app.innerHTML = '<main id="view" class="min-h-screen"></main>';
    view = app.querySelector("#view");
  } else {
    view = shell(route);
  }
  view.classList.add("page", direction === "back" ? "page-enter-back" : direction === "tab" || direction === "same" ? "page-enter-tab" : "page-enter-forward");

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
    if (drawerOpen()) { closeDrawer(); return; }
    const { route, path } = resolve(location.hash);
    if (route.tab === "home" || path === "login") { plugins.App.exitApp(); return; }
    if (path === "register" || path === "server") { nav("login", { replace: true }); return; }
    if (route.tab) { nav("home", { replace: true }); return; }
    back();
  });
}
export function applyTheme(dark) {
  document.documentElement.classList.toggle("dark", dark);
  try { localStorage.setItem("mg_theme", dark ? "dark" : "light"); } catch { /* */ }
  const plugins = window.Capacitor?.Plugins || {};
  try {
    plugins.StatusBar?.setStyle({ style: dark ? "DARK" : "LIGHT" });
    plugins.StatusBar?.setBackgroundColor({ color: dark ? "#141513" : "#FFFFFF" });
  } catch { /* */ }
}

installRipple();
setupNative();
window.addEventListener("hashchange", render);

const started = Date.now();
render().finally(() => {
  // Loading ekrani kamida 2.2 s ko'rinadi (animatsiya to'liq o'ynab bo'lishi uchun).
  const wait = Math.max(0, 2200 - (Date.now() - started));
  setTimeout(() => {
    const splash = document.getElementById("splash");
    splash.classList.add("hide");
    setTimeout(() => splash.remove(), 500);
  }, wait);
});
