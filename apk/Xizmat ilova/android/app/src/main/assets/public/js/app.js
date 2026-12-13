import { auth, isLoggedIn, notifications, setSessionExpiredHandler } from "./api.js";
import { closeTopSheet, html, icon, installRipple, raw, sheet, toast } from "./ui.js";
import { bindLensDrag, consumeDragClick, moveLens } from "./glassnav.js";

import * as authScreens from "./screens/auth.js";
import * as start from "./screens/start.js";
import * as home from "./screens/home.js";
import * as orders from "./screens/orders.js";
import * as calendar from "./screens/calendar.js";
import * as offers from "./screens/offers.js";
import * as profile from "./screens/profile.js";
import * as team from "./screens/team.js";
import * as inbox from "./screens/notifications.js";
import { CATEGORIES, categoryLabel, currentProvider, isKortej, loadProviders, selectProvider } from "./provider.js";

/* ------------------------------------------------------------------ routes */
const TABS = [
  { path: "home", label: "Asosiy", icon: "space_dashboard" },
  { path: "orders", label: "Buyurtmalar", icon: "move_to_inbox" },
  { path: "calendar", label: "Kalendar", icon: "calendar_month" },
  { path: "offers", label: "Xizmatlar", icon: "inventory_2" },
  { path: "profile", label: "Profil", icon: "person" },
];

const ROUTES = [
  { re: /^login$/, screen: authScreens.login, public: true, bare: true },
  { re: /^register$/, screen: authScreens.register, public: true, bare: true },
  { re: /^server$/, screen: authScreens.server, public: true, bare: true },
  { re: /^start$/, screen: start.render, title: "Xush kelibsiz", noProvider: true, root: true },
  { re: /^setup$/, screen: start.setup, title: "Biznes ochish", noProvider: true },
  { re: /^join$/, screen: start.join, title: "Guruhga qo'shilish", noProvider: true },
  { re: /^home$/, screen: home.render, tab: "home" },
  { re: /^orders$/, screen: orders.render, tab: "orders" },
  { re: /^calendar$/, screen: calendar.render, tab: "calendar" },
  { re: /^offers$/, screen: offers.render, tab: "offers" },
  { re: /^profile$/, screen: profile.render, tab: "profile" },
  { re: /^business$/, screen: profile.business, title: "Biznes ma'lumotlari" },
  { re: /^gallery$/, screen: profile.gallery, title: "Rasmlar" },
  { re: /^team$/, screen: team.render, title: "Jamoa" },
  { re: /^notifications$/, screen: inbox.render, title: "Bildirishnomalar" },
];

const app = document.getElementById("app");
let history_ = [];
let current = null;

/* Navigatsiya tarixi: history_ — yagona manba. Brauzer tarixi o'smaydi (har bir o'tish location.replace),
 * shuning uchun "Orqaga" har doim aynan kelgan sahifaga qaytaradi. */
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
/** Biznes/guruh o'zgarganda (ochildi, qo'shildi, chiqib ketdi): tarixni tozalab boshidan. */
export function restart(path = "home") {
  history_ = [];
  app.innerHTML = "";
  current = null;
  nav(path, { replace: true });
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
  const bell = html`<button data-go="notifications" aria-label="Bildirishnomalar" class="glass-btn relative inline-flex items-center justify-center w-10 h-10 rounded-full text-light-on-surface">
      ${icon("notifications", "text-title-md")}
      <span id="bell-dot" class="hidden absolute top-2 right-2 w-2 h-2 rounded-full bg-brand-pink pulse-dot"></span>
    </button>`;
  const header = route.tab
    ? html`<header class="sticky top-0 z-30 safe-top bg-light-surface-container-lowest/95 backdrop-blur border-b border-light-outline-variant">
        <div class="px-page-margin py-gutter-md flex items-center justify-between gap-gutter-sm">
          <button data-go="profile" class="flex items-center gap-gutter-sm min-w-0">
            <div id="prov-icon" class="w-9 h-9 rounded-md grad-br text-light-on-primary flex items-center justify-center shrink-0">${icon("storefront", "text-title-md", true)}</div>
            <div class="min-w-0 text-left">
              <div id="prov-name" class="font-headline text-title-md text-light-on-surface truncate">MarosimGo</div>
              <div id="prov-sub" class="font-body text-[12px] leading-4 text-light-outline truncate">Xizmat kabineti</div>
            </div>
          </button>
          <div class="flex items-center gap-gutter-sm shrink-0">
            <button id="switch-prov" aria-label="Biznesni almashtirish" class="hidden glass-btn w-10 h-10 rounded-full items-center justify-center text-light-on-surface">${icon("swap_horiz", "text-title-md")}</button>
            ${bell}
          </div>
        </div>
      </header>`
    : html`<header class="sticky top-0 z-30 safe-top bg-light-surface-container-lowest/95 backdrop-blur border-b border-light-outline-variant">
        <div class="px-page-margin py-gutter-md flex items-center gap-gutter-md">
          ${route.root
            ? html`<div class="w-10 h-10 rounded-full bg-light-surface-container-high border border-light-outline-variant flex items-center justify-center overflow-hidden"><img src="assets/logo.png" alt="" class="w-7 h-7 object-contain" /></div>`
            : html`<button id="back-btn" aria-label="Orqaga" class="glass-btn w-10 h-10 rounded-full flex items-center justify-center text-light-on-surface">${icon("arrow_back", "text-title-md")}</button>`}
          <h1 id="page-title" class="flex-1 min-w-0 font-headline text-headline-md text-light-on-surface truncate">${route.title || ""}</h1>
          ${route.root ? html`<button id="root-logout" aria-label="Chiqish" class="glass-btn w-10 h-10 rounded-full flex items-center justify-center text-light-error">${icon("logout", "text-title-md")}</button>` : ""}
        </div>
      </header>`;

  const tabs = route.tab
    ? html`<nav aria-label="Asosiy panel" class="glass-dock">
        <ul id="tabbar" class="glass-bar grid grid-cols-5 items-center">
          <li id="nav-pill" class="glass-lens" aria-hidden="true"></li>
          ${TABS.map((t) => html`<li><button data-tab="${t.path}" class="nav-btn w-full flex flex-col items-center justify-center gap-[2px] py-[7px] rounded-full ${t.path === route.tab ? "is-active" : ""}" ${raw(t.path === route.tab ? 'aria-current="page"' : "")}>
            <span class="relative">${icon(t.icon, "nav-ic text-[24px]", t.path === route.tab)}${t.path === "orders" ? raw('<span id="req-badge" class="hidden absolute -top-1 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-[#ff3b30] text-white text-[10px] leading-4 font-label text-center"></span>') : ""}</span>
            <span class="nav-label font-label text-[11px] leading-4 tracking-[-0.3px] whitespace-nowrap">${t.label}</span>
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
  app.querySelector("#root-logout")?.addEventListener("click", logout);
  app.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => {
    if (consumeDragClick()) return;
    if (b.dataset.tab === current?.route?.tab) { window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    nav(b.dataset.tab);
  }));
  if (route.tab) fillHeader();
  refreshBell();
  const pillTarget = app.querySelector('[data-tab][aria-current="page"]');
  bindLensDrag((tab) => nav(tab));
  if (pillTarget) requestAnimationFrame(() => moveLens(pillTarget, { animate: true }));
  return app.querySelector("#view");
}

/** Tabdan tabga o'tishda header va pastki menyu qayta chizilmaydi: faqat sahifa almashadi. */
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

/** Header: tanlangan biznes nomi va yo'nalishi; "Xizmatlar" tabi kortejda "Mashinalar", dekorda "Paketlar". */
async function fillHeader() {
  try {
    const [p, list] = await Promise.all([currentProvider(), loadProviders()]);
    if (!p) return;
    const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
    set("prov-name", p.name);
    set("prov-sub", [categoryLabel(p), p.membership_role === "OWNER" ? "Boshliq" : p.membership_role === "MANAGER" ? "Menejer" : "A'zo"].join(" · "));
    const ic = document.getElementById("prov-icon");
    if (ic) ic.innerHTML = String(icon(CATEGORIES[p.category]?.icon || "storefront", "text-title-md", true));
    const offersBtn = app.querySelector('[data-tab="offers"]');
    if (offersBtn) {
      const kortej = isKortej(p);
      offersBtn.querySelector(".nav-label").textContent = kortej ? "Mashinalar" : "Paketlar";
      const nic = offersBtn.querySelector(".nav-ic");
      if (nic) nic.textContent = kortej ? "directions_car" : "redeem";
    }
    const sw = document.getElementById("switch-prov");
    if (sw && list.length > 1) {
      sw.classList.remove("hidden");
      sw.classList.add("inline-flex");
      sw.onclick = () => pickProvider(list, p.id);
    }
  } catch { /* header ixtiyoriy */ }
}

function pickProvider(list, activeId) {
  const s = sheet("Biznesni tanlang", html`<div class="flex flex-col gap-gutter-sm">${list.map((p) => html`
    <button data-p="${p.id}" class="pressable w-full text-left p-gutter-md rounded-lg border ${p.id === activeId ? "border-brand-pink bg-light-surface-container-low" : "border-light-outline-variant bg-light-surface-container-lowest"} flex items-center justify-between gap-gutter-sm">
      <span class="min-w-0"><span class="block font-title text-title-sm truncate">${p.name}</span><span class="block font-body text-body-sm text-light-outline truncate">${categoryLabel(p)}</span></span>
      ${p.id === activeId ? icon("check_circle", "text-brand-pink", true) : ""}
    </button>`)}</div>`);
  s.el.querySelectorAll("[data-p]").forEach((b) => (b.onclick = () => {
    selectProvider(b.dataset.p);
    s.close();
    toast("Biznes almashtirildi", "success");
    restart(current?.path || "home");
  }));
}

/** Buyurtmalar soni: pastki menyudagi raqam. */
export function setRequestCount(n) {
  const b = document.getElementById("req-badge");
  if (b) { b.textContent = n > 9 ? "9+" : String(n); b.classList.toggle("hidden", !n); }
}
/** O'qilmagan bildirishnomalar: qo'ng'iroqchadagi nuqta. */
export async function refreshBell() {
  try {
    const rows = await notifications.list();
    document.getElementById("bell-dot")?.classList.toggle("hidden", !rows.some((n) => !n.read_at));
  } catch { /* ixtiyoriy */ }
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

  let direction = "forward";
  if (goingBack) direction = "back";
  else if (route.bare || route.root) history_ = [path]; // kirish ekranlari — tarix boshi
  else {
    const idx = history_.lastIndexOf(path);
    const top = history_[history_.length - 1];
    if (top && resolve(`#/${top}`).route.bare) history_ = [path];
    else if (idx >= 0 && idx === history_.length - 1) direction = "same";
    else if (idx >= 0) { history_.length = idx + 1; direction = "back"; }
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

  // Biznesi ham, guruhi ham yo'q hisob avval biznes ochadi yoki guruhga qo'shiladi.
  if (!route.public && !route.noProvider) {
    try {
      if (!(await currentProvider())) { nav("start", { replace: true }); return; }
    } catch { /* tarmoq xatosi: ekranning o'zi xatoni ko'rsatadi */ }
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
  const plugins = window.Capacitor?.Plugins || {};
  try {
    const dark = document.documentElement.classList.contains("dark");
    plugins.StatusBar?.setStyle({ style: dark ? "DARK" : "LIGHT" });
    plugins.StatusBar?.setBackgroundColor({ color: dark ? "#141513" : "#FFFFFF" });
  } catch { /* brauzerda */ }
  plugins.App?.addListener("backButton", () => {
    if (closeTopSheet()) return;
    const { route, path } = resolve(location.hash);
    if (path === "login" || route.root) { plugins.App.exitApp(); return; }
    if (path === "server" || path === "register") { nav("login", { replace: true }); return; }
    if (history_.length > 1) { back(); return; }
    if (route.tab === "home") { plugins.App.exitApp(); return; }
    nav("home", { replace: true });
  });
}
export function applyTheme(dark) {
  document.documentElement.classList.toggle("dark", dark);
  try { localStorage.setItem("mg_theme", dark ? "dark" : "light"); } catch { /* */ }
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
  window.MGLoader?.ready();
});
