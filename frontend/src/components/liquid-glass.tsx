"use client";

/*
 * Liquid Glass menyu (iOS 26 uslubi) — APK'dagi pastki menyu (apk/Android ilova/www/js/glassnav.js)
 * bilan bir xil xatti-harakat, web panellar uchun. To'rtala panelda (user, studio, to'yxona, admin)
 * shu fayl bir xil nusxada turadi; uslublari globals.css'dagi "Liquid Glass" bo'limida.
 *
 * LiquidLens: menyu ichidagi tiniq shisha "linza". Tanlangan bo'lim (aria-current="page") ostiga
 * prujina bilan suzadi, harakat tezligiga qarab cho'ziladi, ostidan o'tgan bo'lim yorishadi.
 * Bosilganda linza o'sha bo'lim ostiga kelib kattalashadi ("ko'tariladi"); barmoq/sichqoncha bilan
 * menyu bo'ylab surib olib yurish mumkin, qo'yib yuborilganda eng yaqin bo'lim ochiladi.
 * Hammasi transform orqali; ota element (menyu) position: relative bo'lishi kerak.
 *
 * LiquidDock: telefon va planshet uchun pastki suzuvchi menyu (alohida ikki ko'rinish) + "Bo'limlar" varag'i.
 */

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ComponentType, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";

const LIFT = 1.16;
const ITEM = "[data-lg-item]";
const reduceMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

type Frame = [pos: number, vel: number, lift: number, progress: number];

/** Ikki prujina: joy va kattalik. Yarim-yumshoq (zeta ~ 0.7): ozgina o'tib ketib, joyiga tushadi. */
function springFrames(p0: number, p1: number, v0: number, s0: number, s1: number) {
  const k = 430, c = 29, ks = 520, cs = 26, dt = 1 / 120;
  let p = p0, v = v0, s = s0, vs = 0;
  const span = p1 - p0;
  const out: Frame[] = [];
  for (let t = 0; t < 1.5; t += dt) {
    v += (-k * (p - p1) - c * v) * dt;
    p += v * dt;
    vs += (-ks * (s - s1) - cs * vs) * dt;
    s += vs * dt;
    out.push([p, v, s, Math.abs(span) > 0.5 ? (p - p0) / span : 1]);
    if (t > 0.12 && Math.abs(p - p1) < 0.25 && Math.abs(v) < 6 && Math.abs(s - s1) < 0.002 && Math.abs(vs) < 0.05) break;
  }
  out.push([p1, 0, s1, 1]);
  return { frames: out.filter((_, i) => i % 2 === 0 || i === out.length - 1), ms: out.length * dt * 1000 };
}

export function LiquidLens({ axis = "x", drag = true }: { axis?: "x" | "y"; drag?: boolean }) {
  const ref = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const lens = ref.current;
    const bar = lens?.parentElement;
    if (!lens || !bar) return;
    const X = axis === "x";

    // holat: linza markazining o'q bo'yicha joyi (pos) va o'lchami, ko'ndalang joyi/o'lchami
    let pos: number | null = null;
    let size = 0;
    let cross = { o: 0, s: 0 };
    let lift = 1;
    let anim: Animation | null = null;
    let target: { pos: number; lift: number } | null = null;
    let releaseV = 0;
    let trackRaf = 0;
    let dragJustEnded = false;
    let synthetic = false;

    const items = () => Array.from(bar.querySelectorAll<HTMLElement>(ITEM)).filter((el) => el.offsetParent !== null);
    const active = () => items().find((el) => el.getAttribute("aria-current") === "page") ?? null;
    const slot = (el: HTMLElement) => {
      const b = bar.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      const left = r.left - b.left - bar.clientLeft + bar.scrollLeft;
      const top = r.top - b.top - bar.clientTop + bar.scrollTop;
      return X ? { p: left, s: r.width, o: top, os: r.height } : { p: top, s: r.height, o: left, os: r.width };
    };

    const transform = (p: number, v = 0, l = 1) => {
      // tezlik bilan cho'zilish ("suyuqlik"); ko'ndalang tomoni biroz siqiladi
      const stretch = Math.min(Math.abs(v) / 2200, 0.26);
      const along = (1 + stretch) * l;
      const across = (1 - stretch * 0.42) * l;
      return X
        ? `translate(${p.toFixed(2)}px, ${cross.o.toFixed(2)}px) scale(${along.toFixed(3)}, ${across.toFixed(3)})`
        : `translate(${cross.o.toFixed(2)}px, ${p.toFixed(2)}px) scale(${across.toFixed(3)}, ${along.toFixed(3)})`;
    };
    const setBox = (s: number) => {
      size = s;
      lens.style.width = `${X ? s : cross.s}px`;
      lens.style.height = `${X ? cross.s : s}px`;
    };

    /** Animatsiya to'xtatilsa, linza ko'rinib turgan joyidan davom etadi. */
    const visible = () => {
      if (anim && anim.playState === "running") {
        try {
          const cs = getComputedStyle(lens);
          const m = new DOMMatrixReadOnly(cs.transform);
          return { p: X ? m.m41 : m.m42, s: parseFloat(X ? cs.width : cs.height) || size };
        } catch {
          /* eski brauzer */
        }
      }
      return { p: pos, s: size };
    };
    const stop = () => {
      const v = visible();
      anim?.cancel();
      anim = null;
      if (v.p !== null) {
        pos = v.p;
        setBox(v.s);
      }
    };

    const untrack = () => {
      cancelAnimationFrame(trackRaf);
      centers = null;
      bar.classList.remove("lg-tracking");
      bar.querySelectorAll(".lg-under").forEach((el) => el.classList.remove("lg-under"));
    };
    /** Bandlar markazlari. Linza yurganda bir marta o'lchanadi: har kadrda getBoundingClientRect
     *  (linza balandligi o'zgargani uchun) majburiy layout qilib, animatsiyani qotirardi. */
    let centers: { el: HTMLElement; c: number }[] | null = null;
    const measure = () => items().map((el) => {
      const s = slot(el);
      return { el, c: s.p + s.s / 2 };
    });
    const nearest = (center: number) => {
      let best: HTMLElement | null = null;
      let d = Infinity;
      for (const { el, c } of centers ?? measure()) {
        const dd = Math.abs(c - center);
        if (dd < d) {
          d = dd;
          best = el;
        }
      }
      return best;
    };
    /** Linza yurganda faqat uning ostidagi bo'lim yorishadi. */
    const track = (live: () => boolean) => {
      cancelAnimationFrame(trackRaf);
      bar.classList.add("lg-tracking");
      centers = measure();
      let prev: HTMLElement | null = null;
      const step = () => {
        const v = visible();
        if (v.p !== null) {
          const under = nearest(v.p + v.s / 2);
          if (under !== prev) {
            centers?.forEach(({ el }) => el.classList.toggle("lg-under", el === under));
            prev = under;
          }
        }
        if (live()) trackRaf = requestAnimationFrame(step);
      };
      step();
    };

    const glide = (
      to: { p: number; s: number; o: number; os: number },
      l: number,
      opts: { keepTracking?: boolean; onDone?: (moved: boolean) => void } = {},
    ) => {
      if (anim && anim.playState === "running" && target && Math.abs(target.pos - to.p) < 0.5 && Math.abs(target.lift - l) < 0.01)
        return;
      const from = visible();
      const fromLift = lift;
      stop();
      const v0 = releaseV;
      releaseV = 0;
      cross = { o: to.o, s: to.os };
      pos = to.p;
      lift = l;
      setBox(to.s);
      lens.style.transform = transform(to.p, 0, l);
      lens.classList.remove("lg-lens--off");
      const needed = from.p !== null && (Math.abs(from.p - to.p) > 0.5 || Math.abs(fromLift - l) > 0.01 || Math.abs(from.s - to.s) > 0.5);
      if (!needed || reduceMotion() || !lens.animate) {
        if (!opts.keepTracking) untrack();
        opts.onDone?.(false);
        return;
      }
      const moved = Math.abs((from.p ?? to.p) - to.p) > 0.5;
      const { frames, ms } = springFrames(from.p as number, to.p, v0, fromLift, l);
      const dim = X ? "width" : "height";
      lens.classList.toggle("lg-moving", moved);
      const a = lens.animate(
        frames.map(([p, v, s, k]) => ({
          transform: transform(p, v, s),
          [dim]: `${(from.s + (to.s - from.s) * Math.max(0, Math.min(1.08, k))).toFixed(2)}px`,
        })),
        { duration: ms, easing: "linear" },
      );
      anim = a;
      target = { pos: to.p, lift: l };
      if (moved) track(() => anim === a);
      a.onfinish = () => {
        if (anim === a) anim = null;
        lens.classList.remove("lg-moving");
        if (!opts.keepTracking) untrack();
        opts.onDone?.(moved);
      };
      a.oncancel = () => lens.classList.remove("lg-moving");
    };

    /** Linzani tanlangan bo'lim ostiga olib boradi (yo'nalish almashganda, sahifa ochilganda). */
    const toActive = (animate: boolean) => {
      const el = active();
      if (!el) {
        stop();
        lens.classList.add("lg-lens--off");
        pos = null;
        untrack();
        return;
      }
      const s = slot(el);
      if (!animate || pos === null || lens.classList.contains("lg-lens--off")) {
        stop();
        cross = { o: s.o, s: s.os };
        pos = s.p;
        lift = 1;
        setBox(s.s);
        lens.style.transform = transform(s.p);
        lens.classList.remove("lg-lens--off");
        untrack();
        return;
      }
      glide(s, 1, {
        onDone: (moved) => {
          if (!moved) return;
          el.classList.remove("lg-pop");
          void el.offsetWidth;
          el.classList.add("lg-pop");
        },
      });
    };

    // ---------------------------------------------------------------- teginish va surish
    let start: { x: number; y: number; id: number; el: HTMLElement | null } | null = null;
    let dragging = false;
    let last = { a: 0, t: 0 };
    let vel = 0;

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const el = (e.target as HTMLElement).closest<HTMLElement>(ITEM);
      if (!el || !bar.contains(el)) return;
      start = { x: e.clientX, y: e.clientY, id: e.pointerId, el };
      dragging = false;
      lens.classList.add("lg-lifted");
      bar.classList.add("lg-pressing");
      glide(slot(el), LIFT, { keepTracking: true });
      if (!anim) track(() => false);
    };
    const onMove = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id || !drag) return;
      const da = X ? e.clientX - start.x : e.clientY - start.y;
      const db = X ? e.clientY - start.y : e.clientX - start.x;
      if (!dragging) {
        if (Math.abs(da) < 8 || Math.abs(db) > Math.abs(da)) return;
        dragging = true;
        try {
          bar.setPointerCapture(e.pointerId);
        } catch {
          /* */
        }
        stop();
        bar.classList.add("lg-tracking");
        cancelAnimationFrame(trackRaf);
        last = { a: X ? e.clientX : e.clientY, t: e.timeStamp };
        vel = 0;
      }
      const all = items();
      if (!all.length) return;
      const first = slot(all[0]);
      const end = slot(all[all.length - 1]);
      const b = bar.getBoundingClientRect();
      const at = X ? e.clientX - b.left + bar.scrollLeft : e.clientY - b.top + bar.scrollTop;
      let p = at - size / 2;
      // chetlarda rezina kabi qarshilik
      if (p < first.p) p = first.p - Math.sqrt(first.p - p) * 2;
      if (p > end.p + end.s - size) p = end.p + end.s - size + Math.sqrt(p - (end.p + end.s - size)) * 2;
      const now = X ? e.clientX : e.clientY;
      const dt = Math.max(1, e.timeStamp - last.t);
      vel = 0.75 * vel + 0.25 * (((now - last.a) / dt) * 1000);
      last = { a: now, t: e.timeStamp };
      pos = p;
      lift = LIFT;
      lens.style.transform = transform(p, vel * 0.5, LIFT);
      const under = nearest(p + size / 2);
      all.forEach((el) => el.classList.toggle("lg-under", el === under));
    };
    const onEnd = (e: PointerEvent, cancelled: boolean) => {
      if (!start || e.pointerId !== start.id) return;
      const { el } = start;
      const wasDragging = dragging;
      start = null;
      dragging = false;
      lens.classList.remove("lg-lifted");
      bar.classList.remove("lg-pressing");
      if (wasDragging) {
        dragJustEnded = true;
        window.setTimeout(() => (dragJustEnded = false), 0);
        const pick = nearest((pos ?? 0) + size / 2);
        releaseV = Math.max(-2500, Math.min(2500, vel));
        if (!pick) return;
        if (pick.getAttribute("aria-current") === "page") toActive(true);
        else {
          glide(slot(pick), 1);
          synthetic = true;
          pick.click(); // Link o'zi sahifani ochadi
          synthetic = false;
        }
        return;
      }
      // oddiy bosish: linza cho'kadi; tanlovni bo'limning o'z click'i qiladi (bekor bo'lsa, joyiga qaytadi)
      const back = cancelled || !el ? active() : el;
      if (back && back.getAttribute("aria-current") !== "page" && back.tagName === "A") {
        glide(slot(back), 1);
      } else window.setTimeout(() => toActive(true), 0);
    };
    const up = (e: PointerEvent) => onEnd(e, false);
    const cancel = (e: PointerEvent) => onEnd(e, true);
    const swallow = (e: MouseEvent) => {
      if (dragJustEnded && !synthetic) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const noNativeDrag = (e: DragEvent) => e.preventDefault();
    const noMenu = (e: Event) => {
      if (start) e.preventDefault();
    };

    bar.addEventListener("pointerdown", onDown);
    bar.addEventListener("pointermove", onMove);
    bar.addEventListener("pointerup", up);
    bar.addEventListener("pointercancel", cancel);
    bar.addEventListener("click", swallow, true);
    bar.addEventListener("dragstart", noNativeDrag);
    bar.addEventListener("contextmenu", noMenu);

    // tanlangan bo'lim almashsa — linza suzib boradi; o'lchamlar o'zgarsa — joyiga qo'yiladi
    const mo = new MutationObserver((list) => {
      if (start) return;
      const current = list.some((m) => m.type === "attributes" && m.attributeName === "aria-current");
      if (!current && anim && anim.playState === "running") return;
      toActive(current);
    });
    mo.observe(bar, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-current"] });
    const ro = new ResizeObserver(() => {
      if (!start && !(anim && anim.playState === "running")) toActive(false);
    });
    ro.observe(bar);
    new Set(items().map((el) => el.parentElement)).forEach((p) => p && ro.observe(p));
    toActive(false);

    return () => {
      mo.disconnect();
      ro.disconnect();
      anim?.cancel();
      cancelAnimationFrame(trackRaf);
      bar.removeEventListener("pointerdown", onDown);
      bar.removeEventListener("pointermove", onMove);
      bar.removeEventListener("pointerup", up);
      bar.removeEventListener("pointercancel", cancel);
      bar.removeEventListener("click", swallow, true);
      bar.removeEventListener("dragstart", noNativeDrag);
      bar.removeEventListener("contextmenu", noMenu);
    };
  }, [axis, drag]);

  return <span ref={ref} className="lg-lens lg-lens--off" aria-hidden />;
}

// ------------------------------------------------------------------ tezkor menyu

/**
 * Menyu bosilgan zahoti javob bersin: bosilgan bo'lim sahifa yuklanishini kutmasdan tanlangan bo'ladi
 * (linza ham darhol suzadi). Sahifa manzili o'zgarishi bilan haqiqiy holatga qaytadi.
 * Qaytaradi: [kutilayotgan href | null, Link onClick uchun funksiya yasovchi].
 */
export function usePendingHref() {
  const pathname = usePathname();
  const [pending, setPending] = useState<{ href: string; from: string } | null>(null);
  const href = pending && pending.from === pathname ? pending.href : null;
  const onPick = (to: string) => (e: ReactMouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    setPending({ href: to, from: pathname });
  };
  return [href, onPick] as const;
}

/** Menyudagi barcha sahifalarni bo'sh vaqtda oldindan yuklab qo'yadi (yashirin pastki/varaq bandlari ham). */
export function usePrefetchAll(hrefs: string[]) {
  const router = useRouter();
  const key = hrefs.join("|");
  useEffect(() => {
    const run = () => key.split("|").forEach((h) => h && router.prefetch(h));
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number; cancelIdleCallback?: (id: number) => void };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(run);
      return () => w.cancelIdleCallback?.(id);
    }
    const t = window.setTimeout(run, 800);
    return () => window.clearTimeout(t);
  }, [key, router]);
}

// ------------------------------------------------------------------ pastki menyu (telefon + planshet)

export interface LiquidNavItem {
  href: string;
  label: string;
  /** Pastki menyuda qisqa nom (sig'masa). */
  short?: string;
  icon: ComponentType<{ className?: string }>;
}

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

/**
 * Telefon (< 768px): to'liq enli suzuvchi panel — 4 ta asosiy bo'lim + "Bo'limlar", belgi ustida, yozuv ostida.
 * Planshet (768–1023px): markazdagi ixcham panel — 5 tagacha bo'lim (qisqa nomlar), belgi va yozuv yonma-yon;
 * ekrandan kengaymaydi.
 * Kompyuterda ko'rinmaydi (u yerda yon panel). Qolgan bo'limlar shisha varaqda ochiladi.
 */
export function LiquidDock({
  items,
  isActive,
  phone = 4,
  tablet = 5,
  moreLabel = "Bo'limlar",
  moreIcon: MoreIcon,
  onMore,
  sheetTitle = "Barcha bo'limlar",
  sheetFooter,
  ariaLabel = "Pastki menyu",
  onNavigate,
}: {
  items: LiquidNavItem[];
  isActive: (href: string) => boolean;
  phone?: number;
  tablet?: number;
  moreLabel?: string;
  moreIcon: ComponentType<{ className?: string }>;
  /** Berilsa, "Bo'limlar" o'z varag'i o'rniga shuni chaqiradi (masalan admin paneldagi yon menyu). */
  onMore?: () => void;
  sheetTitle?: string;
  sheetFooter?: (close: () => void) => ReactNode;
  ariaLabel?: string;
  /** Link bosilganda (masalan usePendingHref'ning onPick'i) — menyu darhol javob berishi uchun. */
  onNavigate?: (href: string) => (e: ReactMouseEvent) => void;
}) {
  const [open, setOpen] = useState<null | "phone" | "tablet">(null);
  const close = () => setOpen(null);

  const bar = (count: number, variant: "phone" | "tablet") => {
    const fits = items.length <= count + 1; // bitta ortiqcha bo'lsa, "Bo'limlar" o'rniga o'zi turadi
    const shown = fits ? items : items.slice(0, count);
    const rest = fits ? [] : items.slice(count);
    const restActive = rest.some((i) => isActive(i.href));
    const phoneUi = variant === "phone";
    const itemCls = cx(
      "lg-item relative z-[1] flex items-center justify-center rounded-full font-semibold outline-none select-none",
      "focus-visible:ring-2 focus-visible:ring-[var(--lg-accent)]/50",
      phoneUi ? "min-w-0 flex-1 flex-col gap-[2px] py-[7px] text-[10.5px]" : "min-w-0 shrink gap-2 px-3.5 py-2.5 text-[13px]",
    );
    return (
      <nav
        aria-label={ariaLabel}
        className={cx(
          "lg-dock fixed z-40 lg:hidden",
          phoneUi
            ? "inset-x-0 bottom-0 mx-auto max-w-md px-3.5 pb-[calc(10px+env(safe-area-inset-bottom))] md:hidden"
            : "inset-x-0 bottom-0 hidden justify-center px-6 pb-[calc(16px+env(safe-area-inset-bottom))] md:flex",
        )}
      >
        <div className={cx("lg-panel lg-bar relative flex items-center rounded-full p-[5px]", phoneUi ? "w-full" : "w-auto max-w-full gap-0.5")}>
          <LiquidLens axis="x" />
          {shown.map((item) => {
            const Icon = item.icon;
            const on = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate?.(item.href)}
                data-lg-item=""
                draggable={false}
                aria-current={on ? "page" : undefined}
                className={itemCls}
              >
                <Icon className={cx("lg-ic shrink-0", phoneUi ? "size-[21px]" : "size-[18px]")} />
                <span className={cx("lg-label truncate", phoneUi && "max-w-full px-0.5")}>
                  {item.short ?? item.label}
                </span>
              </Link>
            );
          })}
          {rest.length > 0 && (
            <button
              type="button"
              data-lg-item=""
              aria-haspopup="dialog"
              aria-expanded={open === variant}
              onClick={() => (onMore ? onMore() : setOpen(variant))}
              className={cx(itemCls, restActive && "lg-has-active")}
            >
              <MoreIcon className={cx("lg-ic shrink-0", phoneUi ? "size-[21px]" : "size-[18px]")} />
              <span className="lg-label truncate">{moreLabel}</span>
            </button>
          )}
        </div>
      </nav>
    );
  };

  const restAll = !open ? [] : items.slice(open === "phone" ? phone : tablet);
  return (
    <>
      {bar(phone, "phone")}
      {bar(tablet, "tablet")}
      {!onMore && (
        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 md:p-6 lg:hidden"
              onClick={close}
            >
              <motion.div
                role="dialog"
                aria-modal="true"
                aria-label={sheetTitle}
                initial={{ y: 70, opacity: 0, scale: 0.96 }}
                animate={{ y: 0, opacity: 1, scale: 1 }}
                exit={{ y: 70, opacity: 0, scale: 0.96 }}
                transition={{ type: "spring", stiffness: 420, damping: 34 }}
                onClick={(e) => e.stopPropagation()}
                className="lg-panel lg-sheet w-full max-w-md rounded-[30px] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:max-w-xl"
              >
                <div className="mb-3 flex items-center justify-between px-1">
                  <p className="text-sm font-extrabold">{sheetTitle}</p>
                  <button
                    type="button"
                    onClick={close}
                    aria-label="Yopish"
                    className="lg-chip inline-flex size-8 items-center justify-center rounded-full text-lg leading-none"
                  >
                    ×
                  </button>
                </div>
                {/* faqat pastki menyuga sig'maganlar */}
                <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
                  {restAll.map((item) => {
                    const Icon = item.icon;
                    const on = isActive(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={(e) => {
                          onNavigate?.(item.href)(e);
                          close();
                        }}
                        aria-current={on ? "page" : undefined}
                        className={cx("lg-chip flex items-center gap-2.5 rounded-2xl p-3 text-sm font-semibold", on && "lg-chip--on")}
                      >
                        <Icon className="lg-ic size-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
                {sheetFooter?.(close)}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </>
  );
}
