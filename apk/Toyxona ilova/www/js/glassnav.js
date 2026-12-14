/* Pastki menyu: iOS 26 "Liquid Glass" uslubidagi suzuvchi shisha panel va linza.
 *
 * - Tugmaga barmoq tegishi bilan linza o'sha tugma ostiga suzib boradi va kattalashib "ko'tariladi";
 *   barmoq qo'yib yuborilganda prujina bilan joyiga cho'kadi.
 * - Barmoqni panel bo'ylab surib linzani olib yurish mumkin; qo'yib yuborilganda eng yaqin tab tanlanadi.
 * - Linza harakat tezligiga qarab gorizontal cho'ziladi, ostidan o'tgan tab yorishadi.
 * Hammasi transform orqali (layout'ga tegmaydi). Ikkala ilovada (mijoz, to'yxona) bir xil fayl. */

const reduceMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const LIFT = 1.16; // barmoq ostidagi linza kattaligi

let lensX = null; // linzaning hozirgi (dam olish yoki ko'rinib turgan) x holati, px
let lensLift = 1;
let lensAnim = null;
let animTarget = null; // ishlab turgan animatsiya qayerga ketyapti
let releaseVelocity = 0; // surib qo'yib yuborilganda keyingi animatsiya shu tezlikdan boshlanadi
let suppressClickUntil = 0; // pointerup'da tanlov qilingach, ortidan keladigan "click" e'tiborsiz qolsin
let trackFrame = 0;

/** Tanlov pointerup'da qilingan bo'lsa, ortidan keladigan "click" tab tugmasini ikkinchi marta bosmasin. */
export function consumeDragClick() {
  return performance.now() < suppressClickUntil;
}

function parts() {
  const bar = document.getElementById("tabbar");
  const lens = document.getElementById("nav-pill");
  return bar && lens ? { bar, lens } : null;
}

function slot(bar, btn) {
  const b = bar.getBoundingClientRect();
  const r = btn.getBoundingClientRect();
  return { x: r.left - b.left, w: r.width };
}

/** Animatsiya to'xtatilsa, linza ko'rinib turgan joyidan davom etadi. */
function visibleX(lens) {
  if (lensAnim && lensAnim.playState === "running") {
    try {
      return new DOMMatrixReadOnly(getComputedStyle(lens).transform).m41;
    } catch { /* eski WebView */ }
  }
  return lensX;
}

function stopLens(lens) {
  const x = visibleX(lens);
  lensAnim?.cancel();
  lensAnim = null;
  if (x !== null) lensX = x;
}

function lensTransform(x, v = 0, lift = 1) {
  // tezlik bilan cho'zilish ("suyuqlik"), balandligi biroz siqiladi
  const stretch = Math.min(Math.abs(v) / 2200, 0.26);
  const sx = (1 + stretch) * lift;
  const sy = (1 - stretch * 0.42) * lift;
  return `translateX(${x.toFixed(2)}px) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
}

/** Ikki prujina: joy (x) va kattalik (lift). Yarim-yumshoq (zeta ~ 0.7): ozgina o'tib ketib, joyiga tushadi. */
function springFrames(x0, x1, v0, s0, s1) {
  const k = 430, c = 29, ks = 520, cs = 26, dt = 1 / 120;
  let x = x0, v = v0, s = s0, vs = 0;
  const out = [];
  for (let t = 0; t < 1.5; t += dt) {
    v += (-k * (x - x1) - c * v) * dt;
    x += v * dt;
    vs += (-ks * (s - s1) - cs * vs) * dt;
    s += vs * dt;
    out.push([x, v, s]);
    if (t > 0.12 && Math.abs(x - x1) < 0.25 && Math.abs(v) < 6 && Math.abs(s - s1) < 0.002 && Math.abs(vs) < 0.05) break;
  }
  out.push([x1, 0, s1]);
  return { frames: out.filter((_, i) => i % 2 === 0 || i === out.length - 1), ms: out.length * dt * 1000 };
}

/** Linza harakatlanayotganda uning ostidagi tab yorishadi: rang linza bilan birga yuradi. */
function track(bar, lens, live) {
  cancelAnimationFrame(trackFrame);
  const btns = [...bar.querySelectorAll("[data-tab]")];
  const centers = btns.map((b) => { const { x, w } = slot(bar, b); return x + w / 2; });
  const w = lens.offsetWidth;
  bar.classList.add("tracking");
  const step = () => {
    const x = visibleX(lens);
    if (x !== null) {
      const c = x + w / 2;
      let best = 0;
      centers.forEach((cx, i) => { if (Math.abs(cx - c) < Math.abs(centers[best] - c)) best = i; });
      btns.forEach((b, i) => b.classList.toggle("under-lens", i === best));
    }
    if (live()) trackFrame = requestAnimationFrame(step);
  };
  step();
}

function untrack(bar) {
  cancelAnimationFrame(trackFrame);
  bar.classList.remove("tracking");
  bar.querySelectorAll(".under-lens").forEach((b) => b.classList.remove("under-lens"));
}

/** Linzani x ga, berilgan kattalik bilan prujina orqali olib boradi. */
function glide(bar, lens, x, lift, { keepTracking = false, onDone } = {}) {
  // xuddi shu joyga ketayotgan animatsiyani qayta boshlamaymiz (bosish + click ikki marta chaqiradi)
  if (lensAnim && lensAnim.playState === "running" && animTarget
      && Math.abs(animTarget.x - x) < 0.5 && Math.abs(animTarget.lift - lift) < 0.01) return;
  const from = visibleX(lens);
  const fromLift = lensLift;
  stopLens(lens);
  const v0 = releaseVelocity;
  releaseVelocity = 0;
  lens.style.transform = lensTransform(x, 0, lift);
  lensX = x;
  lensLift = lift;
  const needed = from !== null && (Math.abs(from - x) > 0.5 || Math.abs(fromLift - lift) > 0.01);
  if (!needed || reduceMotion() || !lens.animate) {
    if (!keepTracking) untrack(bar);
    onDone?.(false);
    return;
  }
  const moved = Math.abs(from - x) > 0.5;
  const { frames, ms } = springFrames(from, x, v0, fromLift, lift);
  lens.classList.toggle("moving", moved);
  const anim = lens.animate(frames.map(([fx, fv, fs]) => ({ transform: lensTransform(fx, fv, fs) })), { duration: ms, easing: "linear" });
  lensAnim = anim;
  animTarget = { x, lift };
  if (moved) track(bar, lens, () => lensAnim === anim);
  anim.onfinish = () => {
    if (lensAnim === anim) lensAnim = null;
    lens.classList.remove("moving");
    if (!keepTracking) untrack(bar);
    onDone?.(moved);
  };
  anim.oncancel = () => lens.classList.remove("moving");
}

/** Linzani tanlangan tab ostiga olib boradi (yo'nalish almashganda, sahifa ochilganda). */
export function moveLens(btn, { animate = true } = {}) {
  const p = parts();
  if (!p || !btn) return;
  const { bar, lens } = p;
  const { x, w } = slot(bar, btn);
  lens.style.width = `${w}px`;
  bar.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("is-active", b === btn));
  if (!animate || lensX === null) {
    stopLens(lens);
    lensX = x;
    lensLift = 1;
    lens.style.transform = lensTransform(x);
    untrack(bar);
    return;
  }
  glide(bar, lens, x, 1, {
    onDone: (moved) => { if (moved) { btn.classList.remove("nav-pop"); void btn.offsetWidth; btn.classList.add("nav-pop"); } },
  });
}

/** Panelga teginish: bosish, ushlab turish va surish. Har gal panel qayta chizilganda chaqiriladi. */
export function bindLensDrag(onPick) {
  const p = parts();
  if (!p) return;
  const { bar, lens } = p;
  const buttons = () => [...bar.querySelectorAll("[data-tab]")];
  let start = null;
  let dragging = false;
  let last = { x: 0, t: 0 };
  let vel = 0;

  const nearest = (centerX) => {
    let best = null, bestD = Infinity;
    for (const b of buttons()) {
      const { x, w } = slot(bar, b);
      const d = Math.abs(x + w / 2 - centerX);
      if (d < bestD) { best = b; bestD = d; }
    }
    return best;
  };
  const activeBtn = () => bar.querySelector('[data-tab][aria-current="page"]');

  // uzoq bosish Android'da kontekst menyu chaqirib, teginishni bekor qiladi: linza barmoq ostida qolsin
  bar.addEventListener("contextmenu", (e) => e.preventDefault());

  bar.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const btn = e.target.closest("[data-tab]");
    start = { x: e.clientX, y: e.clientY, id: e.pointerId, btn };
    dragging = false;
    if (!btn) return;
    // iOS 26: barmoq tekkan zahoti linza shu tugma ostiga suzib keladi va kattalashadi
    lens.classList.add("lifted");
    bar.classList.add("pressing");
    glide(bar, lens, slot(bar, btn).x, LIFT, { keepTracking: true });
    if (!lensAnim) track(bar, lens, () => false);
  });

  bar.addEventListener("pointermove", (e) => {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.x;
    if (!dragging) {
      if (Math.abs(dx) < 8 || Math.abs(e.clientY - start.y) > Math.abs(dx)) return;
      dragging = true;
      try { bar.setPointerCapture(e.pointerId); } catch { /* */ }
      stopLens(lens);
      lens.classList.add("lifted");
      bar.classList.add("pressing");
      cancelAnimationFrame(trackFrame);
      bar.classList.add("tracking");
      last = { x: e.clientX, t: e.timeStamp };
      vel = 0;
    }
    const all = buttons();
    const first = slot(bar, all[0]);
    const lastSlot = slot(bar, all[all.length - 1]);
    const w = first.w;
    let x = e.clientX - bar.getBoundingClientRect().left - w / 2;
    // chetlarda rezina kabi qarshilik
    if (x < first.x) x = first.x - Math.sqrt(first.x - x) * 2;
    if (x > lastSlot.x) x = lastSlot.x + Math.sqrt(x - lastSlot.x) * 2;
    const dt = Math.max(1, e.timeStamp - last.t);
    vel = 0.75 * vel + 0.25 * (((e.clientX - last.x) / dt) * 1000);
    last = { x: e.clientX, t: e.timeStamp };
    lensX = x;
    lensLift = LIFT;
    lens.style.transform = lensTransform(x, vel * 0.5, LIFT);
    const under = nearest(x + w / 2);
    all.forEach((b) => b.classList.toggle("under-lens", b === under));
  });

  const end = (e, cancelled) => {
    if (!start || (e && e.pointerId !== start.id)) return;
    const { btn } = start;
    const wasDragging = dragging;
    start = null;
    dragging = false;
    lens.classList.remove("lifted");
    bar.classList.remove("pressing");
    if (wasDragging) {
      suppressClickUntil = performance.now() + 500;
      const target = nearest((lensX ?? 0) + lens.offsetWidth / 2);
      releaseVelocity = Math.max(-2500, Math.min(2500, vel));
      if (!target) return;
      if (target.getAttribute("aria-current") === "page") moveLens(target, { animate: true });
      else onPick(target.dataset.tab);
      return;
    }
    // oddiy bosish yoki bosib turish: tanlovni shu yerda qilamiz. Android WebView uzoq bosishdan keyin
    // "click" yubormaydi, shunda linza yangi tabda turib, sahifa eskisida qolib ketardi.
    const b = bar.getBoundingClientRect();
    const inside = e && e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top - 12 && e.clientY <= b.bottom;
    if (cancelled || !btn || !inside || btn.getAttribute("aria-current") === "page") {
      // bekor bo'lsa yoki joriy tab bosilsa: linza joriy tabga qaytadi (joriy tab click'i tepaga suradi)
      const back = activeBtn();
      if (back) moveLens(back, { animate: true });
      return;
    }
    suppressClickUntil = performance.now() + 500;
    onPick(btn.dataset.tab);
  };
  bar.addEventListener("pointerup", (e) => end(e, false));
  bar.addEventListener("pointercancel", (e) => end(e, true));
}
