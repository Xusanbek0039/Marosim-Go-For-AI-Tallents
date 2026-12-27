// Android ilovalarning loading ekrani: ovozli MarosimGO videosi (video/intro.mp4, tungi mavzuda intro-dark.mp4).
//   node tools/mg-loader/apk-video.mjs
// Har ilovaning www/index.html iga <!-- mg-loader:start/end --> orasiga yozadi va videolarni www/assets ga ko'chiradi.
// Sahifa tayyor bo'lganda window.MGLoader.ready() ni chaqiradi; loading video tugagach yopiladi. Ilova tayyor
// bo'lsa, ekranga bosib o'tkazib yuboriladi. Video ochilmasa, logo va nuqtalar ko'rinadi.
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const ICONS = { // Lucide (ISC)
  castle: '<path d="M10 5V3"/><path d="M14 5V3"/><path d="M15 21v-3a3 3 0 0 0-6 0v3"/><path d="M18 3v8"/><path d="M18 5H6"/><path d="M22 11H2"/><path d="M22 9v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9"/><path d="M6 3v8"/>',
  car: '<path d="m21 8-2 2-1.5-3.7A2 2 0 0 0 15.646 5H8.4a2 2 0 0 0-1.903 1.257L5 10 3 8"/><path d="M7 14h.01"/><path d="M17 14h.01"/><rect width="18" height="8" x="3" y="10" rx="2"/><path d="M5 18v2"/><path d="M19 18v2"/>',
};
const APPS = [
  { dir: "Android ilova" },
  { dir: "Toyxona ilova", subtitle: "To'yxona kabineti", icon: "castle" },
  { dir: "Xizmat ilova", subtitle: "Xizmat kabineti", icon: "car" },
];

const css = `
#mgl{--bg:#f3f7fb;--chip:#e2ecfa;--chip-ink:#0b2265;--d1:#0b2265;--d2:#155fe0;--d3:#04bfd6;--w:min(100vw,56.25vh);
 position:fixed;inset:0;z-index:2147483000;background:var(--bg);transition:opacity .45s ease,visibility .45s;
 font-family:"Instrument Sans",system-ui,Roboto,sans-serif}
html[data-mgl=dark] #mgl{--bg:#141513;--chip:#1f2c44;--chip-ink:#dbe8ff;--d1:#eaf1ff;--d2:#5f9bff}
#mgl.mgl-out{opacity:0;visibility:hidden}
#mgl video{position:absolute;left:0;top:0;width:100%;height:100%;object-fit:contain;opacity:0;pointer-events:none}
#mgl.mgl-play video{opacity:1}
#mgl .mgl-still{display:none;position:absolute;left:50%;top:42%;width:min(46vw,220px);transform:translate(-50%,-50%)}
#mgl.mgl-fail .mgl-still{display:block}
#mgl .mgl-chip{position:absolute;left:50%;top:calc(50% + var(--w)*.39);display:inline-flex;align-items:center;gap:8px;padding:9px 16px 9px 13px;border-radius:999px;
 background:var(--chip);color:var(--chip-ink);font-size:15px;font-weight:600;line-height:1;white-space:nowrap;opacity:0;transform:translate(-50%,10px);transition:opacity .4s,transform .4s}
#mgl .mgl-chip svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
#mgl.mgl-logo-in .mgl-chip,#mgl.mgl-fail .mgl-chip{opacity:1;transform:translate(-50%,0)}
#mgl .mgl-dots{position:absolute;left:50%;top:calc(50% + var(--mgl-dy,0px));display:flex;gap:11px;transform:translate(-50%,-50%)}
#mgl.mgl-play .mgl-dots,#mgl.mgl-fail .mgl-dots{opacity:0;top:calc(91% - env(safe-area-inset-bottom,0px))}
#mgl.mgl-wait .mgl-dots,#mgl.mgl-fail .mgl-dots{opacity:1;transition:opacity .3s}
#mgl .mgl-dots i{width:9px;height:9px;border-radius:50%;background:var(--d1);opacity:.4;transform:scale(.7);animation:mgl-dot .4s ease-in-out infinite alternate}
#mgl .mgl-dots i:nth-child(2){background:var(--d2);animation-delay:.16s}
#mgl .mgl-dots i:nth-child(3){background:var(--d3);animation-delay:.32s}
@keyframes mgl-dot{to{transform:scale(1.15);opacity:1}}`.replace(/\n/g, "");

const theme = `(function(){var t=null,d=document.documentElement;try{t=localStorage.getItem("mg_theme")}catch(e){}
d.setAttribute("data-mgl",t==="dark"?"dark":"light");
try{if(window.MGNative&&MGNative.geometry){var g=JSON.parse(MGNative.geometry());d.style.setProperty("--mgl-dy",(g.cy-g.top-innerHeight/2)+"px")}}catch(e){}})()`.replace(/\n/g, "");

const js = `(function(){var d=document.documentElement,el=document.getElementById("mgl"),v=document.createElement("video"),
theme=d.getAttribute("data-mgl"),ready=0,over=0,started=0,failed=0,gone=0;
function hide(){if(gone)return;gone=1;el.classList.add("mgl-out");setTimeout(function(){v.pause();v.removeAttribute("src");v.load();el.remove();d.removeAttribute("data-mgl")},480)}
function end(){if(over)return;over=1;if(ready)hide();else el.classList.add("mgl-wait")}
function fail(){if(started||failed)return;failed=1;v.pause();el.classList.add("mgl-fail");setTimeout(end,900)}
window.MGLoader={hide:hide,ready:function(){ready=1;if(over)hide()}};
v.playsInline=true;v.preload="auto";
v.addEventListener("playing",function(){if(failed)return;started=1;el.classList.add("mgl-play")});
v.addEventListener("timeupdate",function(){if(v.currentTime>3)el.classList.add("mgl-logo-in")});
v.addEventListener("ended",end);
v.addEventListener("error",function(){if(gone)return;if(started)end();else fail()});
document.addEventListener("visibilitychange",function(){if(document.hidden)v.muted=true});
el.addEventListener("click",function(){if(ready){v.pause();hide()}});
el.insertBefore(v,el.firstChild);v.src=theme==="dark"?"assets/intro-dark.mp4":"assets/intro.mp4";
var p=v.play();if(p)p.catch(function(){if(gone||failed)return;v.muted=true;var q=v.play();if(q)q.catch(fail)});
setTimeout(fail,3500);setTimeout(end,8500);setTimeout(hide,15000);
if(window.MGNative)requestAnimationFrame(function(){requestAnimationFrame(function(){try{MGNative.shown(theme)}catch(e){}})})})()`.replace(/\n/g, "");

const START = "<!-- mg-loader:start -->", END = "<!-- mg-loader:end -->";
for (const app of APPS) {
  const www = join(here, "..", "..", "apk", app.dir, "www"), index = join(www, "index.html");
  const html = readFileSync(index, "utf8"), a = html.indexOf(START), b = html.indexOf(END);
  if (a < 0 || b < a) throw new Error(`${index}: ${START} … ${END} topilmadi`);
  const chip = app.subtitle ? `<div class="mgl-chip"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[app.icon]}</svg>${app.subtitle}</div>` : "";
  const block = `<script>${theme}</script><style>${css}</style><div id="mgl" role="status" aria-label="Yuklanmoqda">` +
    `<img class="mgl-still" src="assets/logo.png" alt="" />${chip}<div class="mgl-dots"><i></i><i></i><i></i></div></div><script>${js}</script>`;
  writeFileSync(index, html.slice(0, a + START.length) + "\n" + block + "\n" + html.slice(b));
  for (const f of ["intro.mp4", "intro-dark.mp4"]) copyFileSync(join(here, "video", f), join(www, "assets", f));
  console.log(`apk   ${index}`);
}
