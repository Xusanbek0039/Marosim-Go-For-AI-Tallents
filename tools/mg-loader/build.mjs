// MarosimGo loading screen ("MG loader") — one source for every app: both Android APKs and all four web panels.
//
//   node tools/mg-loader/build.mjs
//
// Reads tools/mg-loader/logo.json (vector MG logo, made by vectorize/run.py) and writes:
//   * the full-screen loader (logo draws itself, wordmark, subtitle chip, dots) — inlined into each APK's
//     www/index.html between <!-- mg-loader:start --> and <!-- mg-loader:end -->, and saved as
//     tools/mg-loader/dist/<panel>.html, which each panel's scripts/build-panel.mjs injects after <body> in
//     every exported HTML file (so it paints with the first bytes, before any JavaScript runs);
//   * public/mg-loader/logo.svg + alata.woff2 for each panel (the small in-page loader uses the SVG).
//
// The page tells the loader when it is ready: window.MGLoader.ready(). It then stays until its intro has
// played (INTRO_MS) and fades out. It also hides itself after 15 s, so a broken page never stays covered.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..");
const logo = JSON.parse(readFileSync(join(here, "logo.json"), "utf8"));
const ALATA = join(repo, "apk", "Android ilova", "node_modules", "@fontsource", "alata", "files", "alata-latin-400-normal.woff2");
const INTRO_MS = 2000;

// Lucide icons (ISC), 24x24 stroke icons for the subtitle chip.
const ICONS = {
  castle:
    '<path d="M10 5V3"/><path d="M14 5V3"/><path d="M15 21v-3a3 3 0 0 0-6 0v3"/><path d="M18 3v8"/><path d="M18 5H6"/><path d="M22 11H2"/><path d="M22 9v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9"/><path d="M6 3v8"/>',
  camera:
    '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
  shield:
    '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
};

/** The logo as layered SVG. Every part is clipped by its own vector path, so edges stay sharp at any size,
 *  and the fills were bled outward from the shapes, so no background colour can show along an edge. */
function logoSvg({ id = "mgl", animated = true } = {}) {
  const P = logo.parts;
  const clip = (k, d) => `<clipPath id="${id}-c-${k}"><path d="${d}" clip-rule="evenodd"/></clipPath>`;
  const img = (k, data) => `<image id="${id}-i-${k}" href="data:image/webp;base64,${data}" width="580" height="464"/>`;
  const part = (k) => `<use href="#${id}-i-main" clip-path="url(#${id}-c-${k})"/>`;
  // A wipe: a gradient rect inside a mask slides across, revealing the part with a soft leading edge.
  const wipe = (name, rotate) =>
    `<mask id="${id}-m-${name}" maskUnits="userSpaceOnUse" x="-60" y="-60" width="700" height="600">` +
    `<g transform="rotate(${rotate} 290 300)"><rect class="mgl-w mgl-w-${name}" x="-760" y="-500" width="1520" height="1500" fill="url(#${id}-g)"/></g></mask>`;
  const defs =
    Object.entries(P).map(([k, d]) => clip(k, d)).join("") +
    clip("sw", logo.swoosh) +
    img("main", logo.main) +
    img("sw", logo.sw) +
    (animated
      ? `<linearGradient id="${id}-g" x1="0" x2="1" y1="0" y2="0"><stop offset=".42" stop-color="#fff"/><stop offset=".5" stop-color="#000"/></linearGradient>` +
        wipe("body", 0) +
        wipe("sw", -32)
      : "");
  const m = (n) => (animated ? ` mask="url(#${id}-m-${n})"` : "");
  const star = (k, cls) => `<g class="mgl-star ${cls}"><g class="mgl-tw">${part(k)}</g></g>`;
  return (
    `<svg class="mgl-logo" viewBox="0 0 580 464" role="img" aria-label="MarosimGo"><defs>${defs}</defs>` +
    `<g class="mgl-body"${m("body")}>${part("body")}</g>` +
    `<g class="mgl-sw"${m("sw")}><g clip-path="url(#${id}-c-body)"><use href="#${id}-i-sw" clip-path="url(#${id}-c-sw)"/></g></g>` +
    `<g class="mgl-arc mgl-arcL">${part("arcL")}</g><g class="mgl-arc mgl-arcR">${part("arcR")}</g>` +
    star("star", "mgl-s0") + star("starL", "mgl-s1") + star("starR", "mgl-s2") +
    `</svg>`
  );
}

const CSS = (fontUrl) => `
@font-face{font-family:"MGL Alata";font-weight:400;font-display:block;src:url(${fontUrl}) format("woff2")}
#mgl{--bg:#fbf9f6;--ink:#1b1c1a;--sub:#6e585b;--go:#9b4500;--chip:#f9e4e8;--chip-ink:#7d1233;--d1:#640023;--d2:#8e2a3a;--d3:#9b4500;
 position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;align-items:center;justify-content:center;
 background:var(--bg);color:var(--ink);-webkit-font-smoothing:antialiased;transition:opacity .45s ease,visibility .45s;
 font-family:"Instrument Sans","Plus Jakarta Sans",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
html[data-mgl=dark] #mgl{--bg:#141513;--ink:#ecebe8;--sub:#a58a8d;--go:#ffb68e;--chip:rgba(255,178,189,.13);--chip-ink:#ffc4cd;--d1:#ffb2bd;--d2:#ffc7a9;--d3:#ffb68e}
#mgl.mgl-out{opacity:0;visibility:hidden}
#mgl.mgl-out .mgl-mid{transform:scale(1.03)}
#mgl .mgl-mid{display:flex;flex-direction:column;align-items:center;transition:transform .45s ease;margin-top:-6vh}
#mgl .mgl-logo{width:min(54vw,236px);height:auto;display:block;overflow:visible}
#mgl .mgl-word{margin-top:26px;font:400 clamp(32px,9.4vw,42px)/1 "MGL Alata","Alata",system-ui,sans-serif;letter-spacing:-.005em;white-space:nowrap}
#mgl .mgl-word b{font-weight:inherit;color:var(--go)}
#mgl .mgl-chip{margin-top:16px;display:inline-flex;align-items:center;gap:8px;padding:8px 16px 8px 13px;border-radius:999px;background:var(--chip);color:var(--chip-ink);font-size:15px;font-weight:600;line-height:1}
#mgl .mgl-chip svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
#mgl .mgl-foot{position:absolute;left:0;right:0;bottom:calc(env(safe-area-inset-bottom,0px) + 9vh);display:flex;justify-content:center}
#mgl .mgl-dots{position:absolute;left:50%;top:calc(50% + var(--mgl-dy,0px));display:flex;gap:11px;transform:translate(-50%,-50%);
 --end:calc(100% - 9vh - env(safe-area-inset-bottom,0px) - 32px);animation:mgl-dots-down .7s cubic-bezier(.5,0,.2,1) .3s forwards}
#mgl .mgl-dots i{width:9px;height:9px;border-radius:50%;background:var(--d1);opacity:.4;transform:scale(.7);animation:mgl-dot .4s ease-in-out infinite alternate}
#mgl .mgl-dots i:nth-child(2){background:var(--d2);animation-delay:.16s}
#mgl .mgl-dots i:nth-child(3){background:var(--d3);animation-delay:.32s}
#mgl .mgl-txt{font-size:12px;font-weight:500;letter-spacing:.34em;padding-left:.34em;text-transform:uppercase;color:var(--sub)}
/* intro: ribbon draws left to right, the swoosh sweeps up to its tip, arcs swing in, stars pop, then the text */
#mgl .mgl-w{animation:mgl-wipe .85s cubic-bezier(.62,0,.32,1) .38s both}
#mgl .mgl-w-sw{animation-duration:.7s;animation-delay:.8s}
#mgl .mgl-arc{opacity:0;transform-origin:290px 290px;animation:mgl-arc .65s cubic-bezier(.2,.8,.25,1) 1.1s forwards}
#mgl .mgl-arcL{--r:24deg}#mgl .mgl-arcR{--r:-24deg}
#mgl .mgl-star{opacity:0;transform-box:fill-box;transform-origin:center;animation:mgl-pop .6s cubic-bezier(.3,1.5,.5,1) 1.3s forwards}
#mgl .mgl-s1{animation-delay:1.42s}#mgl .mgl-s2{animation-delay:1.52s}
#mgl .mgl-tw{transform-box:fill-box;transform-origin:center;animation:mgl-tw 2.6s ease-in-out 2.2s infinite}
#mgl .mgl-s1 .mgl-tw{animation-delay:2.6s}#mgl .mgl-s2 .mgl-tw{animation-delay:3s}
#mgl .mgl-word,#mgl .mgl-chip{opacity:0;transform:translateY(10px);animation:mgl-rise .6s cubic-bezier(.2,.7,.2,1) 1.35s forwards}
#mgl .mgl-chip{animation-delay:1.5s}
#mgl .mgl-foot{opacity:0;animation:mgl-fade .5s ease .85s forwards}
@keyframes mgl-wipe{from{transform:translateX(0)}to{transform:translateX(730px)}}
@keyframes mgl-arc{from{opacity:0;transform:rotate(var(--r))}to{opacity:1;transform:none}}
@keyframes mgl-pop{0%{opacity:0;transform:scale(0) rotate(-90deg)}60%{opacity:1}100%{opacity:1;transform:none}}
@keyframes mgl-tw{0%,100%{transform:none}50%{transform:scale(.84)}}
@keyframes mgl-rise{to{opacity:1;transform:none}}
@keyframes mgl-fade{to{opacity:1}}
@keyframes mgl-dot{from{transform:scale(.7);opacity:.4}to{transform:scale(1.15);opacity:1}}
@keyframes mgl-dots-down{to{top:var(--end)}}
@media (prefers-reduced-motion:reduce){#mgl *{animation:none!important;opacity:1!important;transform:none!important}#mgl .mgl-w{transform:translateX(730px)!important}#mgl .mgl-dots{top:var(--end)!important;transform:translate(-50%,-50%)!important}}`
  .replace(/\n/g, "");

/** Runs before the loader is parsed, so it paints in the right theme from the first frame. */
const themeScript = (key, fallback) =>
  `<script>(function(){var t=null,d=document.documentElement;try{t=localStorage.getItem(${JSON.stringify(key)})}catch(e){}` +
  `if(t!=="light"&&t!=="dark")t=${JSON.stringify(fallback)}==="dark"||(${JSON.stringify(fallback)}!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches)?"dark":"light";` +
  `d.setAttribute("data-mgl",t);try{if(window.MGNative){var g=JSON.parse(MGNative.geometry());d.style.setProperty("--mgl-dy",(g.cy-g.top-innerHeight/2)+"px")}}catch(e){}})()</script>`;

const controller = `<script>(function(){var el=document.getElementById("mgl"),d=document.documentElement,t0=Date.now(),done=0,ok=0;
function hide(){if(done)return;done=1;el.classList.add("mgl-out");setTimeout(function(){el.parentNode&&el.parentNode.removeChild(el);d.removeAttribute("data-mgl")},480)}
window.MGLoader={ready:function(){if(ok)return;ok=1;setTimeout(hide,Math.max(0,${INTRO_MS}-(Date.now()-t0)))},hide:hide};
setTimeout(hide,15000);
if(window.MGNative)requestAnimationFrame(function(){requestAnimationFrame(function(){try{MGNative.shown(d.getAttribute("data-mgl"))}catch(e){}})})})()</script>`.replace(/\n/g, "");

function loaderHtml({ subtitle, icon, themeKey, themeDefault, fontUrl }) {
  const chip = subtitle
    ? `<div class="mgl-chip">${icon ? `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[icon]}</svg>` : ""}${subtitle}</div>`
    : "";
  return (
    themeScript(themeKey, themeDefault) +
    `<style>${CSS(fontUrl)}</style>` +
    `<div id="mgl" role="status" aria-live="polite" aria-label="Yuklanmoqda">` +
    `<div class="mgl-mid">${logoSvg({ id: "mgl" })}<div class="mgl-word">Marosim<b> GO</b></div>${chip}</div>` +
    `<div class="mgl-dots"><i></i><i></i><i></i></div><div class="mgl-foot"><div class="mgl-txt">Yuklanmoqda</div></div>` +
    `</div>` +
    controller
  );
}

const staticLogo = `<?xml version="1.0" encoding="UTF-8"?>\n${logoSvg({ id: "mg", animated: false }).replace('<svg class="mgl-logo"', '<svg xmlns="http://www.w3.org/2000/svg"')}\n`;

// ---- targets ----------------------------------------------------------------------------------------------
const APKS = [
  { dir: join(repo, "apk", "Android ilova"), subtitle: "", icon: "" },
  { dir: join(repo, "apk", "Toyxona ilova"), subtitle: "To'yxona kabineti", icon: "castle" },
];
const PANELS = [
  { name: "frontend", subtitle: "Admin panel", icon: "shield", themeDefault: "dark" },
  { name: "frontend-user", subtitle: "", icon: "", themeDefault: "system" },
  { name: "frontend-studio", subtitle: "Studiya kabineti", icon: "camera", themeDefault: "system" },
  { name: "frontend-toyxona", subtitle: "To'yxona kabineti", icon: "castle", themeDefault: "system" },
];

const START = "<!-- mg-loader:start -->", END = "<!-- mg-loader:end -->";
for (const apk of APKS) {
  const index = join(apk.dir, "www", "index.html");
  if (!existsSync(index)) { console.log(`skip ${index} (not found)`); continue; }
  const html = readFileSync(index, "utf8");
  const a = html.indexOf(START), b = html.indexOf(END);
  if (a < 0 || b < a) throw new Error(`${index}: markers ${START} … ${END} not found`);
  const block = loaderHtml({ subtitle: apk.subtitle, icon: apk.icon, themeKey: "mg_theme", themeDefault: "light", fontUrl: "assets/fonts/alata-400.woff2" });
  writeFileSync(index, html.slice(0, a + START.length) + "\n" + block + "\n" + html.slice(b));
  console.log(`apk   ${index}`);
}

mkdirSync(join(here, "dist"), { recursive: true });
writeFileSync(join(here, "dist", "logo.svg"), staticLogo);
for (const p of PANELS) {
  const block = loaderHtml({ subtitle: p.subtitle, icon: p.icon, themeKey: "theme", themeDefault: p.themeDefault, fontUrl: "/mg-loader/alata.woff2" });
  writeFileSync(join(here, "dist", `${p.name}.html`), block);
  const pub = join(repo, p.name, "public", "mg-loader");
  mkdirSync(pub, { recursive: true });
  writeFileSync(join(pub, "logo.svg"), staticLogo);
  copyFileSync(ALATA, join(pub, "alata.woff2"));
  console.log(`panel ${p.name}`);
}
