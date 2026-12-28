/** "Qanday ishlaydi?" — kiyib ko'rish video qo'llanmasi (tik 9:16, ilova ichida, internetsiz ham ochiladi). */
import { fullscreen, html, icon } from "../ui.js";

// Qadamlarning videodagi boshlanish vaqti (soniya): tools/tryon-guide/scene.html dagi STEPS bilan bir xil.
const STEPS = [[2, "Libos"], [6, "Surat"], [10, "AI"], [14.4, "Natija"]];

export function openGuide({ onStart } = {}) {
  const s = fullscreen(html`
    <div class="safe-top shrink-0"><div class="h-14 pl-page-margin pr-gutter-sm flex items-center justify-between">
      <h2 class="font-title text-title-md">Qanday ishlaydi?</h2>
      <button type="button" data-close aria-label="Yopish" class="pressable w-11 h-11 rounded-full flex items-center justify-center">${icon("close")}</button>
    </div></div>
    <button type="button" id="stage" aria-label="Videoni to'xtatish" class="relative flex-1 min-h-0 w-full flex items-center justify-center">
      <video id="vid" src="assets/tryon-guide.mp4" poster="assets/tryon-guide.jpg" class="h-full w-full object-contain" autoplay muted loop playsinline preload="auto"></video>
      <span id="paused" class="hidden absolute w-20 h-20 rounded-full bg-black/60 items-center justify-center">${icon("play_arrow", "text-[48px]", true)}</span>
    </button>
    <div class="shrink-0 safe-bottom px-page-margin pt-gutter-sm flex flex-col gap-gutter-sm">
      <div class="grid grid-cols-4 gap-gutter-xs">${STEPS.map(([, label], i) => html`<button type="button" data-step="${i}" class="h-11 flex flex-col justify-center gap-gutter-xs font-label text-label-sm">
        <span class="block w-full h-1 rounded-full bg-white/25 overflow-hidden"><span data-fill class="block h-full w-full bg-white origin-left" style="transform:scaleX(0)"></span></span>
        <span>${i + 1}. ${label}</span>
      </button>`)}</div>
      <button type="button" id="start" class="pressable w-full py-gutter-md rounded-md grad text-white font-label text-label-lg">Tushundim, boshlaymiz</button>
    </div>`, { label: "Qanday ishlaydi? Video qo'llanma", onClose: () => { cancelAnimationFrame(raf); video.pause(); } });

  const video = s.el.querySelector("#vid");
  const stage = s.el.querySelector("#stage");
  const paused = s.el.querySelector("#paused");
  const fills = [...s.el.querySelectorAll("[data-fill]")];
  video.muted = true; // innerHTML orqali qo'yilgan "muted" atributi ba'zi WebView'larda ishlamaydi

  let raf = 0;
  const tick = () => {
    const t = video.currentTime;
    fills.forEach((el, i) => {
      const from = STEPS[i][0], to = STEPS[i + 1]?.[0] || video.duration || from + 1;
      el.style.transform = `scaleX(${Math.min(1, Math.max(0, (t - from) / (to - from)))})`;
    });
    raf = requestAnimationFrame(tick);
  };
  tick();

  const play = () => video.play().catch(() => {});
  const paint = () => {
    paused.classList.toggle("hidden", !video.paused);
    paused.classList.toggle("flex", video.paused);
    stage.setAttribute("aria-label", video.paused ? "Videoni davom ettirish" : "Videoni to'xtatish");
  };
  video.onplay = video.onpause = paint;
  stage.onclick = () => (video.paused ? play() : video.pause());
  s.el.querySelectorAll("[data-step]").forEach((b) => (b.onclick = () => { video.currentTime = STEPS[b.dataset.step][0]; play(); }));
  s.el.querySelector("#start").onclick = () => { s.close(); onStart?.(); };
  play();
  return s;
}
