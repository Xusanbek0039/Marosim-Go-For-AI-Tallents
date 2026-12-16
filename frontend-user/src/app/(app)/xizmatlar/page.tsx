"use client";

import { CakeIcon, CarFrontIcon, ChevronRightIcon, HomeIcon, LayoutGridIcon, MapPinIcon, SearchIcon, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useDeferredValue, useState } from "react";

import { PaidBadge } from "@/components/paid-badge";
import { StatsLine } from "@/components/reviews";
import { PageTitle } from "@/components/shell";
import { Card, cn, EmptyState, ErrorState, Field, Input, Select, Skeleton } from "@/components/ui";
import { formatEventDate, formatMoney } from "@/lib/format";
import { CATEGORY, type ServiceCategory, type ServiceProvider, useServiceCatalog } from "@/lib/services";
import { type Region, REGION_LABELS, todayIso } from "@/lib/venues";

const CATEGORY_ICON: Record<ServiceCategory, LucideIcon> = { KORTEJ: CarFrontIcon, HOME_DECOR: HomeIcon, BIRTHDAY_DECOR: CakeIcon };
const TABS: { key: ServiceCategory | ""; label: string; icon: LucideIcon }[] = [
  { key: "", label: "Barchasi", icon: LayoutGridIcon },
  { key: "KORTEJ", label: "Kortej", icon: CarFrontIcon },
  { key: "HOME_DECOR", label: "Uy dekoratsiyasi", icon: HomeIcon },
  { key: "BIRTHDAY_DECOR", label: "Tug'ilgan kun", icon: CakeIcon },
];

export default function ServicesPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 rounded-3xl" />}>
      <ServicesCatalog />
    </Suspense>
  );
}

function ServicesCatalog() {
  const initial = useSearchParams().get("category") as ServiceCategory | null;
  const [category, setCategory] = useState<ServiceCategory | "">(initial && initial in CATEGORY ? initial : "");
  const [region, setRegion] = useState<Region | "">("");
  const [date, setDate] = useState("");
  const [q, setQ] = useState("");
  const deferredQ = useDeferredValue(q.trim());
  const catalog = useServiceCatalog({ category, region, date, q: deferredQ });

  return (
    <>
      <PageTitle title="Xizmatlar" subtitle="Kortej, kelin-kuyov uyi va tug'ilgan kun dekoratsiyasi — sanangizga bo'sh xizmatni toping" />

      <div className="glass flex gap-1 overflow-x-auto rounded-2xl p-1" role="tablist" aria-label="Xizmat turi">
        {TABS.map((t) => (
          <button
            key={t.key || "all"}
            type="button"
            role="tab"
            aria-selected={category === t.key}
            onClick={() => setCategory(t.key)}
            className={cn(
              "flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold whitespace-nowrap transition-colors",
              category === t.key ? "brand-gradient text-white" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <t.icon className="size-4" aria-hidden /> {t.label}
          </button>
        ))}
      </div>

      <Card className="grid gap-3 sm:grid-cols-[1fr_1fr_1.2fr]">
        <Field label="Sana (ixtiyoriy)" htmlFor="s-date">
          <Input id="s-date" type="date" min={todayIso()} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Hudud" htmlFor="s-region">
          <Select id="s-region" value={region} onChange={(e) => setRegion(e.target.value as Region | "")}>
            <option value="">Barcha hududlar</option>
            {Object.entries(REGION_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Qidiruv" htmlFor="s-q">
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input id="s-q" className="pl-9" placeholder="Nomi yoki manzili" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </Field>
      </Card>

      {catalog.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-72 rounded-3xl" />
          ))}
        </div>
      ) : catalog.error ? (
        <Card>
          <ErrorState error={catalog.error} onRetry={() => catalog.refetch()} />
        </Card>
      ) : catalog.data.length === 0 ? (
        <Card>
          <EmptyState
            title={date ? `${formatEventDate(date)} kuni bo'sh xizmat topilmadi` : "Xizmat topilmadi"}
            description="Boshqa sana, hudud yoki xizmat turini sinab ko'ring."
          />
        </Card>
      ) : (
        <>
          {date && (
            <p className="px-1 text-sm text-muted-foreground">
              <b className="text-foreground">{formatEventDate(date)}</b> kuni {catalog.data.length} ta xizmat bo&apos;sh
            </p>
          )}
          <motion.ul
            className={cn("grid gap-4 transition-opacity sm:grid-cols-2 lg:grid-cols-3", catalog.isPlaceholderData && "opacity-60")}
            initial="initial"
            animate="animate"
            variants={{ animate: { transition: { staggerChildren: 0.05 } } }}
          >
            {catalog.data.map((p) => (
              <motion.li key={p.id} variants={{ initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 } }}>
                <ProviderCard provider={p} date={date} />
              </motion.li>
            ))}
          </motion.ul>
        </>
      )}
    </>
  );
}

function ProviderCard({ provider, date }: { provider: ServiceProvider; date: string }) {
  const cat = CATEGORY[provider.category];
  const Icon = CATEGORY_ICON[provider.category];
  const cover = provider.cover_image ?? provider.images[0]?.image ?? null;
  const href = `/xizmatlar/${provider.id}${date ? `?date=${date}` : ""}`;
  return (
    <Link href={href} className="glass group flex h-full flex-col overflow-hidden rounded-3xl transition hover:-translate-y-0.5">
      <div className={cn("relative h-40 bg-gradient-to-br", cat.gradient)}>
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element -- proxied media, re-encoded server-side
          <img src={cover} alt="" className="size-full object-cover transition duration-500 group-hover:scale-105" />
        ) : (
          <Icon className="absolute right-4 bottom-3 size-16 text-white/30" aria-hidden />
        )}
        <span className="absolute top-3 left-3 rounded-full bg-white/90 px-2.5 py-1 text-xs font-bold text-slate-800 shadow">{cat.short}</span>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-5">
        <p className="flex items-center gap-1.5 text-lg font-bold">
          <span className="truncate">{provider.name}</span> <PaidBadge verified={provider.is_verified} />
        </p>
        <p className="flex items-center gap-1 text-sm text-muted-foreground">
          <MapPinIcon className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">
            {REGION_LABELS[provider.region]}
            {provider.district && `, ${provider.district}`}
          </span>
        </p>
        <StatsLine stats={provider.stats} />
        <div className="mt-auto flex items-center justify-between pt-2 text-sm">
          <span className="font-bold">{formatMoney(provider.base_price)} dan</span>
          <span className="flex items-center gap-1 font-semibold text-brand dark:text-cyan-300">
            Buyurtma <ChevronRightIcon className="size-4 transition group-hover:translate-x-0.5" />
          </span>
        </div>
      </div>
    </Link>
  );
}
