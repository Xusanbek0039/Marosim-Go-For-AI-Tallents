// MarosimGo loading screen ("MG loader") — one source for every app: both Android APKs and all four web panels.
//
//   node tools/mg-loader/build.mjs
//
// Reads tools/mg-loader/logo.json (vector MG logo, made by vectorize/run.py) and writes:
//   * the full-screen loader (logo draws itself, wordmark, subtitle chip, dots) — inlined into each APK's
//     www/index.html between <!-- mg-loader:start --> and <!-- mg-loader:end -->, and saved as
//     tools/mg-loader/dist/<panel>.html, which each panel's scripts/build-panel.mjs injects after <body> in
//     every exported HTML file (so it paints with the first bytes, before any JavaScript runs);
//   * public/mg-loader/logo.svg + alata.woff2 + playfair-600i.woff2 for each panel (the small in-page loader uses the SVG).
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
const INTRO_MS = 3400;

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

const CSS = (fontUrl, serifUrl) => `
@font-face{font-family:"MGL Alata";font-weight:400;font-display:block;src:url(${fontUrl}) format("woff2")}
@font-face{font-family:"MGL Playfair";font-style:italic;font-weight:600;font-display:block;src:url(${serifUrl}) format("woff2")}
#mgl{--bg:#fbf9f6;--ink:#1b1c1a;--shine:#ffd9b8;--sub:#6e585b;--go:#9b4500;--chip:#f9e4e8;--chip-ink:#7d1233;--d1:#640023;--d2:#8e2a3a;--d3:#9b4500;
 position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;align-items:center;justify-content:center;
 background:var(--bg);color:var(--ink);-webkit-font-smoothing:antialiased;transition:opacity .45s ease,visibility .45s;
 font-family:"Instrument Sans","Plus Jakarta Sans",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
html[data-mgl=dark] #mgl{--bg:#141513;--ink:#ecebe8;--shine:#fff4ec;--sub:#a58a8d;--go:#ffb68e;--chip:rgba(255,178,189,.13);--chip-ink:#ffc4cd;--d1:#ffb2bd;--d2:#ffc7a9;--d3:#ffb68e}
#mgl.mgl-out{opacity:0;visibility:hidden}
#mgl.mgl-out .mgl-mid{transform:scale(1.03)}
#mgl .mgl-mid{display:flex;flex-direction:column;align-items:center;transition:transform .45s ease;margin-top:-6vh}
#mgl .mgl-logo{width:min(54vw,236px);aspect-ratio:580/464;height:auto;display:block}
#mgl .mgl-word{margin-top:22px;display:flex;align-items:baseline;gap:.2em;white-space:nowrap;line-height:1.15;font-size:clamp(34px,10vw,46px)}
#mgl .mgl-m{font:italic 600 1em/1.15 "MGL Playfair","Playfair Display",Georgia,"Times New Roman",serif;letter-spacing:.005em;color:var(--ink)}
#mgl .mgl-m span{display:inline-block;opacity:0;transform:translateY(.42em) rotate(4deg);filter:blur(6px);animation:mgl-letter .62s cubic-bezier(.2,.75,.2,1) calc(2.2s + var(--i)*60ms) forwards}
#mgl .mgl-go{position:relative;font:400 .86em/1 "MGL Alata","Alata",system-ui,sans-serif;letter-spacing:.06em;padding:0 .04em;-webkit-text-stroke:.022em transparent;paint-order:stroke fill;
 background:linear-gradient(105deg,var(--d1) 0%,var(--d2) 38%,var(--shine) 50%,var(--d3) 62%,var(--d3) 100%);background-size:280% 100%;background-position:100% 0;
 -webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;color:var(--go);
 opacity:0;transform:scale(.55);filter:blur(8px);animation:mgl-go .7s cubic-bezier(.3,1.5,.4,1) 2.68s forwards,mgl-shine 1.5s ease-in-out 3.15s forwards}
#mgl .mgl-orn{margin-top:12px;display:flex;align-items:center;gap:9px;opacity:0;animation:mgl-fade .5s ease 2.85s forwards}
#mgl .mgl-orn i{display:block;width:48px;height:1.5px;border-radius:2px;transform:scaleX(0);animation:mgl-line .7s cubic-bezier(.2,.7,.2,1) 2.85s forwards}
#mgl .mgl-orn i:first-child{background:linear-gradient(90deg,transparent,var(--d2));transform-origin:right}
#mgl .mgl-orn i:last-child{background:linear-gradient(90deg,var(--d2),transparent);transform-origin:left}
#mgl .mgl-orn b{width:7px;height:7px;background:linear-gradient(135deg,var(--d1),var(--d3));transform:rotate(45deg) scale(0);animation:mgl-dia .5s cubic-bezier(.3,1.6,.4,1) 2.9s forwards}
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
#mgl .mgl-chip{opacity:0;transform:translateY(10px);animation:mgl-rise .6s cubic-bezier(.2,.7,.2,1) 3.05s forwards}
#mgl .mgl-foot{opacity:0;animation:mgl-fade .5s ease .85s forwards}
@keyframes mgl-rise{to{opacity:1;transform:none}}
@keyframes mgl-fade{to{opacity:1}}
@keyframes mgl-letter{to{opacity:1;transform:none;filter:none}}
@keyframes mgl-go{to{opacity:1;transform:none;filter:none}}
@keyframes mgl-shine{from{background-position:100% 0}to{background-position:0 0}}
@keyframes mgl-line{to{transform:scaleX(1)}}
@keyframes mgl-dia{to{transform:rotate(45deg) scale(1)}}
@keyframes mgl-dot{from{transform:scale(.7);opacity:.4}to{transform:scale(1.15);opacity:1}}
@keyframes mgl-dots-down{to{top:var(--end)}}
@media (prefers-reduced-motion:reduce){#mgl *{animation:none!important;opacity:1!important;transform:none!important;filter:none!important}#mgl .mgl-orn b{transform:rotate(45deg)!important}#mgl .mgl-dots{top:var(--end)!important;transform:translate(-50%,-50%)!important}}`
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

/** "Marosim" in Playfair Display italic, written letter by letter; "GO" pops in with a gradient that a light
 *  sweeps across once; a thin ornament (two lines and a diamond) opens under it. */
const word =
  `<div class="mgl-word" aria-label="Marosim GO"><span class="mgl-m" aria-hidden="true">` +
  [..."Marosim"].map((c, i) => `<span style="--i:${i}">${c}</span>`).join("") +
  `</span><span class="mgl-go" aria-hidden="true">GO</span></div><div class="mgl-orn" aria-hidden="true"><i></i><b></b><i></i></div>`;

function loaderHtml({ subtitle, icon, themeKey, themeDefault, fontUrl, serifUrl }) {
  const chip = subtitle
    ? `<div class="mgl-chip">${icon ? `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[icon]}</svg>` : ""}${subtitle}</div>`
    : "";
  return (
    themeScript(themeKey, themeDefault) +
    `<style>${CSS(fontUrl, serifUrl)}</style>` +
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
  const block = loaderHtml({ subtitle: apk.subtitle, icon: apk.icon, themeKey: "mg_theme", themeDefault: "light", fontUrl: "assets/fonts/alata-400.woff2", serifUrl: "assets/fonts/playfair-600i.woff2" });
  copyFileSync(PLAYFAIR, join(apk.dir, "www", "assets", "fonts", "playfair-600i.woff2"));
  writeFileSync(index, html.slice(0, a + START.length) + "\n" + block + "\n" + html.slice(b));
  console.log(`apk   ${index}`);
}

// The hand-written landing page (backend/landing/index.html): same markers, page calls MGLoader.ready() on load.
{
  const index = join(repo, "backend", "landing", "index.html");
  const html = readFileSync(index, "utf8");
  const a = html.indexOf(START), b = html.indexOf(END);
  if (a < 0 || b < a) throw new Error(`${index}: markers ${START} … ${END} not found`);
  const block = loaderHtml({ subtitle: "", icon: "", themeKey: "mg-theme", themeDefault: "light", fontUrl: "/fonts/alata-400.woff2", serifUrl: "/fonts/playfair-600i.woff2" });
  writeFileSync(index, html.slice(0, a + START.length) + "\n" + block + "\n" + html.slice(b));
  console.log(`page  ${index}`);
}

mkdirSync(join(here, "dist"), { recursive: true });
writeFileSync(join(here, "dist", "logo.svg"), staticLogo);
for (const p of PANELS) {
  const block = loaderHtml({ subtitle: p.subtitle, icon: p.icon, themeKey: "theme", themeDefault: p.themeDefault, fontUrl: "/mg-loader/alata.woff2", serifUrl: "/mg-loader/playfair-600i.woff2" });
  writeFileSync(join(here, "dist", `${p.name}.html`), block);
  const pub = join(repo, p.name, "public", "mg-loader");
  mkdirSync(pub, { recursive: true });
  writeFileSync(join(pub, "logo.svg"), staticLogo);
  copyFileSync(ALATA, join(pub, "alata.woff2"));
  copyFileSync(PLAYFAIR, join(pub, "playfair-600i.woff2"));
  console.log(`panel ${p.name}`);
}
