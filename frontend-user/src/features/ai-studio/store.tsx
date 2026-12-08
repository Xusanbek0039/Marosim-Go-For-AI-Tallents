"use client";

/* AI Fashion Studio do'kon qismi: kiyim kartochkalari to'ri (yurak, "kiyib ko'rish" ilgichi,
 * burchakdagi kengayuvchi savat tugmasi) va kiyinish xonasi uchun kichik bloklar. */

import { HeartIcon, ShirtIcon, ShoppingBagIcon, SparklesIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useRef, useState } from "react";

import { cn, EmptyState, ErrorState, Skeleton } from "@/components/ui";
import { useAiGarments } from "@/lib/ai-tryon";
import { formatMoney } from "@/lib/format";
import { type Garment, useGarmentCategories, useToggleFavorite } from "@/lib/tryon";

/** Namuna kiyimlarni (demo yoki AI yaratgan) kiyib ko'rish mumkin, lekin sotib bo'lmaydi. */
export function isSample(g: Garment) {
  return g.description.startsWith("Namuna (");
}

export function HangerIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M12 7.2a2.2 2.2 0 1 1 2.2-2.2c0 1.1-.9 1.5-1.6 2-.4.3-.6.6-.6 1.1v.6" />
      <path d="M12 8.7 3.2 15.1c-.9.6-.5 2 .6 2h16.4c1.1 0 1.5-1.4.6-2L12 8.7Z" />
    </svg>
  );
}

const AUDIENCES = [
  { key: "ALL", label: "Hammasi" },
  { key: "WOMEN", label: "Ayollar" },
  { key: "MEN", label: "Erkaklar" },
  { key: "UNISEX", label: "Umumiy" },
] as const;

const SORTS = [
  { key: "new", label: "Yangilari" },
  { key: "cheap", label: "Arzonroq" },
  { key: "pricey", label: "Qimmatroq" },
] as const;

export function GarmentStore({
  selected,
  onTryOn,
  onBuy,
  disabled,
  still = false,
}: {
  selected: Garment | null;
  /** from: kartochkadagi rasm paneli, kiyim shu yerdan kiyinish xonasiga uchib boradi. */
  onTryOn: (g: Garment, from?: HTMLElement | null) => void;
  onBuy: (g: Garment) => void;
  disabled: boolean;
  /** Kiyim uchayotganda kartochkalar siljib animatsiya qilmaydi (xona ochilganda darhol joylashadi). */
  still?: boolean;
}) {
  const categories = useGarmentCategories();
  const [audience, setAudience] = useState<(typeof AUDIENCES)[number]["key"]>("ALL");
  const [category, setCategory] = useState<string | null>(null);
  const [sort, setSort] = useState<(typeof SORTS)[number]["key"]>("new");
  const garments = useAiGarments(category);
  const favorite = useToggleFavorite();

  const visibleCategories = useMemo(
    () => (categories.data ?? []).filter((c) => audience === "ALL" || c.audience === audience),
    [categories.data, audience],
  );
  const list = useMemo(() => {
    const rows = (garments.data?.results ?? []).filter((g) => audience === "ALL" || g.category.audience === audience);
    if (sort === "cheap") return [...rows].sort((a, b) => Number(a.price) - Number(b.price));
    if (sort === "pricey") return [...rows].sort((a, b) => Number(b.price) - Number(a.price));
    return [...rows].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  }, [garments.data, audience, sort]);

  return (
    <section aria-label="Kiyimlar kolleksiyasi" className="flex min-w-0 flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold tracking-tight">
            Kolleksiya{" "}
            <span className="align-middle text-xs font-semibold text-muted-foreground">
              {garments.isPending ? "" : `${list.length} ta kiyim`}
            </span>
          </h2>
          <p className="text-xs text-muted-foreground">Ilgich belgisini bosing — kiyim kiyinish xonasiga o&apos;tadi.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="tablist" aria-label="Kimlar uchun" className="glass flex gap-0.5 rounded-full p-1">
            {AUDIENCES.map((a) => (
              <button
                key={a.key}
                type="button"
                role="tab"
                aria-selected={audience === a.key}
                onClick={() => {
                  setAudience(a.key);
                  setCategory(null);
                }}
                className="relative rounded-full px-3 py-1.5 text-xs font-semibold transition-colors"
              >
                {audience === a.key && (
                  <motion.span layoutId="aud-pill" className="brand-gradient absolute inset-0 rounded-full" transition={{ type: "spring", stiffness: 420, damping: 34 }} />
                )}
                <span className={cn("relative", audience === a.key ? "text-white" : "text-muted-foreground hover:text-foreground")}>{a.label}</span>
              </button>
            ))}
          </div>
          <label className="sr-only" htmlFor="store-sort">
            Saralash
          </label>
          <select
            id="store-sort"
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
            className="glass h-9 rounded-full px-3 text-xs font-semibold text-foreground outline-none"
          >
            {SORTS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </header>

      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
        <Chip active={category === null} onClick={() => setCategory(null)}>
          Barchasi
        </Chip>
        {visibleCategories.map((c) => (
          <Chip key={c.slug} active={category === c.slug} onClick={() => setCategory(c.slug)}>
            {c.name}
          </Chip>
        ))}
      </div>

      {garments.error ? (
        <ErrorState error={garments.error} onRetry={() => garments.refetch()} />
      ) : garments.isPending ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="aspect-[4/5] rounded-[28px]" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <EmptyState
          title="Bu bo'limda AI kiyimlari hali yo'q"
          description="Kiyimlar AI uchun tayyorlangan rasm (odamsiz, oddiy fonda) yuklangach shu yerda paydo bo'ladi."
        />
      ) : (
        <motion.ul className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3" aria-label="Kiyimlar">
          <AnimatePresence mode="popLayout">
            {list.map((g, i) => (
              <motion.li
                key={g.id}
                layout={still ? false : "position"}
                initial={{ opacity: 0, y: 18, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ type: "spring", stiffness: 260, damping: 28, delay: Math.min(i, 8) * 0.035 }}
              >
                <StoreCard
                  garment={g}
                  selected={selected?.id === g.id}
                  disabled={disabled}
                  onTryOn={(from) => onTryOn(g, from)}
                  onBuy={() => onBuy(g)}
                  onFavorite={() => favorite.mutate({ garment: g.id, favorite: !g.is_favorite })}
                />
              </motion.li>
            ))}
          </AnimatePresence>
        </motion.ul>
      )}
    </section>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition",
        active ? "bg-foreground text-background" : "glass text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function RoundAction({
  label,
  active,
  onClick,
  disabled,
  children,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.86 }}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={cn(
        "grid size-9 place-items-center rounded-full transition-colors disabled:opacity-50",
        active
          ? "brand-gradient text-white shadow-[0_8px_20px_-8px_rgb(190_18_60/0.8)]"
          : "bg-white/90 text-stone-700 shadow-[0_4px_12px_-6px_rgb(28_25_23/0.35)] hover:bg-white hover:text-stone-950",
      )}
    >
      {children}
    </motion.button>
  );
}

function StoreCard({
  garment,
  selected,
  disabled,
  onTryOn,
  onBuy,
  onFavorite,
}: {
  garment: Garment;
  selected: boolean;
  disabled: boolean;
  onTryOn: (from: HTMLElement | null) => void;
  onBuy: () => void;
  onFavorite: () => void;
}) {
  const sample = isSample(garment);
  const price = Number(garment.price || 0);
  const tileRef = useRef<HTMLDivElement | null>(null);
  const tryOn = () => onTryOn(tileRef.current);
  return (
    <article
      className={cn(
        "mg-card group relative isolate flex h-full flex-col overflow-hidden rounded-[28px] border transition-[transform,box-shadow,border-color] duration-500 ease-[cubic-bezier(.16,1,.3,1)] hover:-translate-y-1",
        "border-black/[0.06] bg-white shadow-[0_18px_40px_-30px_rgb(28_25_23/0.45)] dark:border-white/[0.06] dark:bg-[#161214] dark:shadow-[0_24px_50px_-30px_rgb(0_0_0/0.9)]",
        selected && "border-brand/60 shadow-[0_26px_60px_-30px_rgb(190_18_60/0.75)] ring-2 ring-brand/40 dark:border-brand/60",
      )}
    >
      {/* vitrina: rasmlar oq fonda, shuning uchun ikkala mavzuda ham yorug' panelda turadi (oq fon panelga singib ketadi) */}
      <div ref={tileRef} className="relative m-2 mb-0 aspect-[4/5] overflow-hidden rounded-[22px] bg-[radial-gradient(90%_70%_at_50%_30%,#ffffff,#f3eee7_70%,#e9e1d6)] dark:brightness-[0.93]">
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-0 bg-[radial-gradient(60%_45%_at_50%_45%,rgb(225_29_72/0.16),transparent_70%)] transition-opacity duration-500",
            selected ? "opacity-100" : "opacity-0 group-hover:opacity-100",
          )}
        />

        <div className="absolute top-2.5 left-2.5 z-10 flex flex-col gap-2">
          <RoundAction label={garment.is_favorite ? "Sevimlilardan olib tashlash" : "Sevimlilarga qo'shish"} onClick={onFavorite}>
            <HeartIcon className={cn("size-4 transition", garment.is_favorite && "fill-rose-500 text-rose-500")} />
          </RoundAction>
          <RoundAction label={selected ? "Kiyinish xonasida" : "Kiyib ko'rish"} active={selected} onClick={tryOn} disabled={disabled}>
            <HangerIcon className="size-[18px]" />
          </RoundAction>
        </div>

        <span className="absolute top-3 right-3 z-10 inline-flex items-center gap-1 rounded-full bg-white/85 px-2 py-1 text-[10px] font-bold tracking-wide text-stone-600 uppercase shadow-[0_4px_12px_-6px_rgb(28_25_23/0.35)]">
          {sample ? (
            "Namuna"
          ) : (
            <>
              <SparklesIcon className="size-3 text-rose-600" /> AI
            </>
          )}
        </span>

        <button
          type="button"
          onClick={tryOn}
          disabled={disabled}
          aria-label={`${garment.name} — kiyib ko'rish`}
          className="absolute inset-0 block disabled:cursor-wait"
        >
          {garment.cover_image || garment.ai_reference_image ? (
            // eslint-disable-next-line @next/next/no-img-element -- media from the API
            <img
              src={garment.cover_image ?? garment.ai_reference_image ?? ""}
              alt=""
              loading="lazy"
              className="absolute inset-0 m-auto h-[86%] w-[80%] object-contain mix-blend-multiply transition-transform duration-700 ease-[cubic-bezier(.16,1,.3,1)] group-hover:scale-[1.06] group-hover:-rotate-[1.2deg]"
            />
          ) : (
            <ShirtIcon className="absolute inset-0 m-auto size-8 text-stone-400" />
          )}
        </button>
      </div>

      <div className={cn("relative flex flex-1 flex-col justify-end px-4 pt-3 pb-4", !sample && "pr-16")}>
        <p className="line-clamp-1 text-[13px] text-muted-foreground">{garment.name}</p>
        <p className="mt-0.5 text-[15px] font-extrabold tracking-tight">
          {price > 0 ? formatMoney(garment.price) : "Kelishilgan narx"}
          {sample && <span className="ml-1.5 align-middle text-[10px] font-semibold text-muted-foreground">taxminiy</span>}
        </p>
      </div>

      {!sample && (
        <button
          type="button"
          onClick={onBuy}
          aria-label={`${garment.name} — sotib olish`}
          className="mg-bag brand-gradient absolute right-0 bottom-0 z-10 flex size-[60px] items-end justify-end rounded-tl-full p-3.5 text-white active:scale-90"
        >
          <ShoppingBagIcon className="size-5" />
        </button>
      )}
    </article>
  );
}
