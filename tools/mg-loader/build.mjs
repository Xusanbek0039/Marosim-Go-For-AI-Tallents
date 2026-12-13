// MarosimGo loading screen ("MG loader") — one source for every app: both Android APKs and all four web panels.
//
//   node tools/mg-loader/build.mjs
//
// Reads tools/mg-loader/logo.json (vector MG logo, made by vectorize/run.py) and writes:
//   * the full-screen loader (logo draws itself, wordmark, subtitle chip, dots) — inlined into each APK's
//     www/index.html between <!-- mg-loader:start --> and <!-- mg-loader:end -->, and saved as
//     tools/mg-loader/dist/<panel>.html, which each panel's scripts/build-panel.mjs injects after <body> in
//     every exported HTML file (so it paints with the first bytes, before any JavaScript runs);
//   * public/mg-loader/logo.svg + great-vibes.woff2 (+ alata/playfair, kept for older pages) for each panel
//     (the small in-page loader uses the SVG).
// The wordmark "Marosim Go" is Great Vibes (fonts/great-vibes-400.woff2, OFL), written left to right after the logo.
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
const PLAYFAIR = join(repo, "apk", "Toyxona ilova", "node_modules", "@fontsource", "playfair-display", "files", "playfair-display-latin-600-italic.woff2");
const GREAT_VIBES = join(here, "fonts", "great-vibes-400.woff2");
const INTRO_MS = 3900;

// Lucide icons (ISC), 24x24 stroke icons for the subtitle chip.
const ICONS = {
  castle:
    '<path d="M10 5V3"/><path d="M14 5V3"/><path d="M15 21v-3a3 3 0 0 0-6 0v3"/><path d="M18 3v8"/><path d="M18 5H6"/><path d="M22 11H2"/><path d="M22 9v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9"/><path d="M6 3v8"/>',
  camera:
    '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
  car:
    '<path d="m21 8-2 2-1.5-3.7A2 2 0 0 0 15.646 5H8.4a2 2 0 0 0-1.903 1.257L5 10 3 8"/><path d="M7 14h.01"/><path d="M17 14h.01"/><rect width="18" height="8" x="3" y="10" rx="2"/><path d="M5 18v2"/><path d="M19 18v2"/>',
  shield:
    '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
};

/** The logo as layered SVG. Every part is clipped by its own vector path, so edges stay sharp at any size,
 *  and the fills were bled outward from the shapes, so no background colour can show along an edge. */
function logoSvg(id = "mg") {
  const P = logo.parts;
  const clip = (k, d) => `<clipPath id="${id}-c-${k}"><path d="${d}" clip-rule="evenodd"/></clipPath>`;
  const img = (k, data) => `<image id="${id}-i-${k}" href="data:image/webp;base64,${data}" width="580" height="464"/>`;
  const part = (k) => `<use href="#${id}-i-main" clip-path="url(#${id}-c-${k})"/>`;
  const defs = Object.entries(P).map(([k, d]) => clip(k, d)).join("") + clip("sw", logo.swoosh) + img("main", logo.main) + img("sw", logo.sw);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 580 464" width="580" height="464"><defs>${defs}</defs>` +
    part("body") +
    `<g clip-path="url(#${id}-c-body)"><use href="#${id}-i-sw" clip-path="url(#${id}-c-sw)"/></g>` +
    ["arcL", "arcR", "star", "starL", "starR"].map(part).join("") +
    `</svg>`
  );
}

const CSS = (scriptUrl) => `
@font-face{font-family:"MGL Great Vibes";font-weight:400;font-display:block;src:url(${scriptUrl}) format("woff2")}
#mgl{--bg:#fbf9f6;--ink:#1b1c1a;--shine:#ffd9b8;--sub:#6e585b;--go:#9b4500;--chip:#f9e4e8;--chip-ink:#7d1233;--d1:#640023;--d2:#8e2a3a;--d3:#9b4500;
 position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;align-items:center;justify-content:center;
 background:var(--bg);color:var(--ink);-webkit-font-smoothing:antialiased;transition:opacity .45s ease,visibility .45s;
 font-family:"Instrument Sans","Plus Jakarta Sans",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
html[data-mgl=dark] #mgl{--bg:#141513;--ink:#ecebe8;--shine:#fff4ec;--sub:#a58a8d;--go:#ffb68e;--chip:rgba(255,178,189,.13);--chip-ink:#ffc4cd;--d1:#ffb2bd;--d2:#ffc7a9;--d3:#ffb68e}
#mgl.mgl-out{opacity:0;visibility:hidden}
#mgl.mgl-out .mgl-mid{transform:scale(1.03)}
#mgl .mgl-mid{display:flex;flex-direction:column;align-items:center;transition:transform .45s ease;margin-top:-6vh}
#mgl .mgl-logo{width:min(54vw,236px);aspect-ratio:580/464;height:auto;display:block}
#mgl .mgl-word{display:block;margin-top:6px;width:min(80vw,330px);height:auto;overflow:visible}
#mgl .mgl-word text{font-family:"MGL Great Vibes","Great Vibes",cursive;font-size:92px}
#mgl .mgl-word *{transform-box:view-box}
#mgl .mglw-wipe{transform:translateX(-760px);animation:mgl-wipe 1.25s cubic-bezier(.45,.05,.55,.95) 2s forwards}
#mgl .mglw-s{stroke-dasharray:420;stroke-dashoffset:420;animation:mgl-dash 1.2s ease-in-out 2s forwards}
#mgl .mglw-f{opacity:0;animation:mgl-fade .8s ease 2.5s forwards}
#mgl .mglw-sw{stroke-dasharray:100;stroke-dashoffset:100;animation:mgl-dash .55s cubic-bezier(.6,0,.3,1) 3.15s forwards}
#mgl .mglw-sp{transform-origin:482px 52px;transform:scale(0);animation:mgl-spark .5s cubic-bezier(.3,1.6,.4,1) 3.5s forwards}
#mgl .mgl-chip{margin-top:16px;display:inline-flex;align-items:center;gap:8px;padding:8px 16px 8px 13px;border-radius:999px;background:var(--chip);color:var(--chip-ink);font-size:15px;font-weight:600;line-height:1}
#mgl .mgl-chip svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
#mgl .mgl-foot{position:absolute;left:0;right:0;bottom:calc(env(safe-area-inset-bottom,0px) + 9vh);display:flex;justify-content:center}
#mgl .mgl-dots{position:absolute;left:50%;top:calc(50% + var(--mgl-dy,0px));display:flex;gap:11px;transform:translate(-50%,-50%);
 --end:calc(100% - 9vh - env(safe-area-inset-bottom,0px) - 32px);animation:mgl-dots-down .7s cubic-bezier(.5,0,.2,1) .3s forwards}
#mgl .mgl-dots i{width:9px;height:9px;border-radius:50%;background:var(--d1);opacity:.4;transform:scale(.7);animation:mgl-dot .4s ease-in-out infinite alternate}
#mgl .mgl-dots i:nth-child(2){background:var(--d2);animation-delay:.16s}
#mgl .mgl-dots i:nth-child(3){background:var(--d3);animation-delay:.32s}
#mgl .mgl-txt{font-size:12px;font-weight:500;letter-spacing:.34em;padding-left:.34em;text-transform:uppercase;color:var(--sub)}
/* the logo is written by the script below; the wordmark and subtitle rise as it finishes */
#mgl .mgl-chip{opacity:0;transform:translateY(10px);animation:mgl-rise .6s cubic-bezier(.2,.7,.2,1) 3.35s forwards}
#mgl .mgl-foot{opacity:0;animation:mgl-fade .5s ease .85s forwards}
@keyframes mgl-rise{to{opacity:1;transform:none}}
@keyframes mgl-fade{to{opacity:1}}
@keyframes mgl-wipe{to{transform:none}}
@keyframes mgl-dash{to{stroke-dashoffset:0}}
@keyframes mgl-spark{to{transform:rotate(90deg) scale(1)}}
@keyframes mgl-dot{from{transform:scale(.7);opacity:.4}to{transform:scale(1.15);opacity:1}}
@keyframes mgl-dots-down{to{top:var(--end)}}
@media (prefers-reduced-motion:reduce){#mgl *{animation:none!important;opacity:1!important;transform:none!important;filter:none!important}#mgl .mglw-s,#mgl .mglw-sw{stroke-dashoffset:0!important}#mgl .mgl-dots{top:var(--end)!important;transform:translate(-50%,-50%)!important}}`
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

/** Writes the logo the way the original loading template did (Loading/MG logo loading animatsiyasi.html): each
 *  pixel appears at its time from the template's progress map: the swoosh from its tip by the G, down and up
 *  the M, then the G, ending with its bar; stars and arcs last. The pixels themselves come from the vector logo
 *  drawn at the screen's real resolution, so the result is sharp; the map only says *when* a pixel shows. */
const writer = `<script>(function(){var cv=document.querySelector("#mgl .mgl-logo");if(!cv)return;
var DELAY=350,DRAW=2300,SOFT=.02,t0=performance.now(),SVG=${JSON.stringify(logoSvg("mgw"))},MAP="data:image/png;base64,${logo.prog}";
var dpr=Math.min(3,window.devicePixelRatio||1),w=cv.getBoundingClientRect().width||236,W=Math.round(w*dpr),H=Math.round(W*464/580);
cv.width=W;cv.height=H;var ctx=cv.getContext("2d"),url=URL.createObjectURL(new Blob([SVG],{type:"image/svg+xml"}));
function load(src){return new Promise(function(ok,no){var i=new Image();i.onload=function(){ok(i)};i.onerror=no;i.src=src})}
function mk(){var c=document.createElement("canvas");c.width=W;c.height=H;return c}
function full(){ctx.globalCompositeOperation="copy";ctx.drawImage(logo,0,0);ctx.globalCompositeOperation="source-over"}
var logo;
Promise.all([load(url),load(MAP)]).then(function(im){
logo=mk();logo.getContext("2d").drawImage(im[0],0,0,W,H);
var pm=mk(),px=pm.getContext("2d");px.drawImage(im[1],0,0,W,H);
var P=px.getImageData(0,0,W,H).data,n=W*H,pr=new Float32Array(n),i;for(i=0;i<n;i++)pr[i]=P[i*4]/255;
var mask=mk(),mx=mask.getContext("2d"),md=mx.createImageData(W,H),D=md.data,k=1/SOFT;
function frame(t){for(var i=0,j=3;i<n;i++,j+=4){var v=(t-pr[i])*k+.5;D[j]=v<=0?0:v>=1?255:255*v*v*(3-2*v)}
mx.putImageData(md,0,0);ctx.globalCompositeOperation="copy";ctx.drawImage(mask,0,0);
ctx.globalCompositeOperation="source-in";ctx.drawImage(logo,0,0);ctx.globalCompositeOperation="source-over"}
function ease(u){return u<.5?2*u*u:1-Math.pow(-2*u+2,2)/2}
if(matchMedia("(prefers-reduced-motion: reduce)").matches){full();return}
var start=Math.max(performance.now(),t0+DELAY);
(function loop(now){if(!cv.isConnected)return;var u=(now-start)/DRAW;
if(u>=1){full();URL.revokeObjectURL(url);return}
if(u>0)frame(ease(u)*(1+SOFT));requestAnimationFrame(loop)})(performance.now())
}).catch(function(){var img=new Image();img.className="mgl-logo";img.alt="";img.src=url;cv.parentNode.replaceChild(img,cv)})})()</script>`.replace(/\n/g, "");

/** "Marosim Go" in Great Vibes, written by hand once the logo is drawn: a soft-edged mask moves left to right
 *  (the pen), the letters' outline draws in it, the ink fills behind; then a swash is pulled under the word
 *  and a small star lights up over "Go". With reduced motion every part is simply shown. */
const word =
  `<svg class="mgl-word" viewBox="0 0 520 150" role="img" aria-label="Marosim Go"><defs>` +
  `<linearGradient id="mglw-g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" style="stop-color:var(--d1)"/><stop offset=".55" style="stop-color:var(--d2)"/><stop offset="1" style="stop-color:var(--d3)"/></linearGradient>` +
  `<linearGradient id="mglw-e" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff"/><stop offset=".88" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>` +
  `<mask id="mglw-m" maskUnits="userSpaceOnUse" x="-20" y="-20" width="580" height="200"><rect class="mglw-wipe" x="-60" y="-20" width="700" height="200" fill="url(#mglw-e)"/></mask></defs>` +
  `<g mask="url(#mglw-m)" aria-hidden="true">` +
  `<text class="mglw-f" x="260" y="98" text-anchor="middle" fill="var(--ink)">Marosim <tspan fill="url(#mglw-g)">Go</tspan></text>` +
  `<text class="mglw-s" x="260" y="98" text-anchor="middle" fill="none" stroke="var(--ink)" stroke-width="1.2">Marosim <tspan stroke="url(#mglw-g)">Go</tspan></text></g>` +
  `<path class="mglw-sw" pathLength="100" d="M92 124C170 113 262 109 336 113c14 1 24-1 32-6" fill="none" stroke="url(#mglw-g)" stroke-width="3.2" stroke-linecap="round"/>` +
  `<path class="mglw-sp" d="M482 42Q482 52 492 52Q482 52 482 62Q482 52 472 52Q482 52 482 42Z" fill="var(--d3)"/></svg>`;

function loaderHtml({ subtitle, icon, themeKey, themeDefault, scriptUrl }) {
  const chip = subtitle
    ? `<div class="mgl-chip">${icon ? `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[icon]}</svg>` : ""}${subtitle}</div>`
    : "";
  return (
    themeScript(themeKey, themeDefault) +
    `<link rel="preload" href="${scriptUrl}" as="font" type="font/woff2" crossorigin>` +
    `<style>${CSS(scriptUrl)}</style>` +
    `<div id="mgl" role="status" aria-live="polite" aria-label="Yuklanmoqda">` +
    `<div class="mgl-mid"><canvas class="mgl-logo" role="img" aria-label="MarosimGo"></canvas>${word}${chip}</div>` +
    `<div class="mgl-dots"><i></i><i></i><i></i></div><div class="mgl-foot"><div class="mgl-txt">Yuklanmoqda</div></div>` +
    `</div>` +
    writer +
    controller
  );
}

const staticLogo = `<?xml version="1.0" encoding="UTF-8"?>\n${logoSvg("mg")}\n`;

// ---- targets ----------------------------------------------------------------------------------------------
const APKS = [
  { dir: join(repo, "apk", "Android ilova"), subtitle: "", icon: "" },
  { dir: join(repo, "apk", "Toyxona ilova"), subtitle: "To'yxona kabineti", icon: "castle" },
  { dir: join(repo, "apk", "Xizmat ilova"), subtitle: "Xizmat kabineti", icon: "car" },
];
const PANELS = [
  { name: "frontend", subtitle: "Admin panel", icon: "shield", themeDefault: "dark" },
  { name: "frontend-user", subtitle: "", icon: "", themeDefault: "system" },
  { name: "frontend-studio", subtitle: "Studiya kabineti", icon: "camera", themeDefault: "system" },
  { name: "frontend-toyxona", subtitle: "To'yxona kabineti", icon: "castle", themeDefault: "system" },
  { name: "frontend-xizmat", subtitle: "Xizmat kabineti", icon: "car", themeDefault: "system" },
];

const START = "<!-- mg-loader:start -->", END = "<!-- mg-loader:end -->";
for (const apk of APKS) {
  const index = join(apk.dir, "www", "index.html");
  if (!existsSync(index)) { console.log(`skip ${index} (not found)`); continue; }
  const html = readFileSync(index, "utf8");
  const a = html.indexOf(START), b = html.indexOf(END);
  if (a < 0 || b < a) throw new Error(`${index}: markers ${START} … ${END} not found`);
  const block = loaderHtml({ subtitle: apk.subtitle, icon: apk.icon, themeKey: "mg_theme", themeDefault: "light", scriptUrl: "assets/fonts/great-vibes-400.woff2" });
  copyFileSync(GREAT_VIBES, join(apk.dir, "www", "assets", "fonts", "great-vibes-400.woff2"));
  writeFileSync(index, html.slice(0, a + START.length) + "\n" + block + "\n" + html.slice(b));
  console.log(`apk   ${index}`);
}

// The hand-written landing page (backend/landing/index.html): same markers, page calls MGLoader.ready() on load.
{
  const index = join(repo, "backend", "landing", "index.html");
  const html = readFileSync(index, "utf8");
  const a = html.indexOf(START), b = html.indexOf(END);
  if (a < 0 || b < a) throw new Error(`${index}: markers ${START} … ${END} not found`);
  const block = loaderHtml({ subtitle: "", icon: "", themeKey: "mg-theme", themeDefault: "light", scriptUrl: "/fonts/great-vibes-400.woff2" });
  copyFileSync(GREAT_VIBES, join(repo, "backend", "landing", "fonts", "great-vibes-400.woff2"));
  writeFileSync(index, html.slice(0, a + START.length) + "\n" + block + "\n" + html.slice(b));
  console.log(`page  ${index}`);
}

mkdirSync(join(here, "dist"), { recursive: true });
writeFileSync(join(here, "dist", "logo.svg"), staticLogo);
for (const p of PANELS) {
  const block = loaderHtml({ subtitle: p.subtitle, icon: p.icon, themeKey: "theme", themeDefault: p.themeDefault, scriptUrl: "/mg-loader/great-vibes.woff2" });
  writeFileSync(join(here, "dist", `${p.name}.html`), block);
  const pub = join(repo, p.name, "public", "mg-loader");
  mkdirSync(pub, { recursive: true });
  writeFileSync(join(pub, "logo.svg"), staticLogo);
  copyFileSync(ALATA, join(pub, "alata.woff2"));
  copyFileSync(PLAYFAIR, join(pub, "playfair-600i.woff2"));
  copyFileSync(GREAT_VIBES, join(pub, "great-vibes.woff2"));
  console.log(`panel ${p.name}`);
}
