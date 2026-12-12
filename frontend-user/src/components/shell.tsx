"use client";

import {
  BotIcon,
  CalendarCheck2Icon,
  CameraIcon,
  CarFrontIcon,
  CastleIcon,
  CrownIcon,
  HomeIcon,
  LayoutGridIcon,
  LifeBuoyIcon,
  LogOutIcon,
  MailOpenIcon,
  MessageCircleIcon,
  MoonIcon,
  ShirtIcon,
  SparklesIcon,
  SunIcon,
  UserIcon,
  type LucideIcon,
} from "lucide-react";
import { MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import { toast } from "sonner";

import { LiquidDock, LiquidLens, usePendingHref, usePrefetchAll, type LiquidNavItem } from "./liquid-glass";
import { BackupBanner, NotificationBell } from "./notifications";
import { PaidBadge } from "./paid-badge";

import { APP } from "@/lib/app-config";
import { useLogout, useMe } from "@/lib/auth";

import { Avatar, cn } from "./ui";
import { withBase } from "@/lib/base-path";

const useMounted = () =>
  useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

const NAV_ICON: Record<string, LucideIcon> = {
  "/": HomeIcon,
  "/ai-reja": BotIcon,
  "/taklifnomalar": MailOpenIcon,
  "/ai-studio": SparklesIcon,
  "/kiyib-korish": ShirtIcon,
  "/toyxonalar": CastleIcon,
  "/xizmatlar": CarFrontIcon,
  "/studiyalar": CameraIcon,
  "/bronlarim": CalendarCheck2Icon,
  "/xabarlar": MessageCircleIcon,
  "/obuna": CrownIcon,
  "/yordam": LifeBuoyIcon,
  "/profile": UserIcon,
};

const NAV_GROUPS: { title: string; hrefs: string[] }[] = [
  { title: "Asosiy", hrefs: ["/", "/ai-reja", "/taklifnomalar", "/ai-studio", "/kiyib-korish"] },
  { title: "Katalog", hrefs: ["/toyxonalar", "/xizmatlar", "/studiyalar", "/bronlarim"] },
  { title: "Shaxsiy", hrefs: ["/xabarlar", "/obuna", "/yordam", "/profile"] },
];

/** Pastki menyu tartibi: telefonda birinchi 4 tasi, planshetda 6 tasi, qolgani "Bo'limlar" varag'ida. */
const DOCK_ORDER = ["/", "/ai-reja", "/ai-studio", "/toyxonalar", "/kiyib-korish", "/studiyalar"];
const DOCK_SHORT: Record<string, string> = { "/": "Asosiy", "/kiyib-korish": "Kiyim", "/taklifnomalar": "Taklif" };

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset */}
      <img src={withBase("/brand/logo-icon.png")} alt="" className="h-8 w-auto" />
      <span className="text-lg font-extrabold tracking-tight">
        Marosim<span className="bg-gradient-to-r from-rose-600 to-amber-500 bg-clip-text text-transparent">Go</span>
      </span>
    </span>
  );
}

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useMounted();
  const dark = mounted && resolvedTheme === "dark";
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.92 }}
      onClick={() => setTheme(dark ? "light" : "dark")}
      aria-label={dark ? "Yorug' rejim" : "Qorong'i rejim"}
      className="lg-chip inline-flex size-10 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
    >
      {mounted && (dark ? <SunIcon className="size-4 text-amber-400" /> : <MoonIcon className="size-4 text-zinc-700" />)}
    </motion.button>
  );
}

export interface NavLink {
  href: string;
  label: string;
}

function isRouteActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

/**
 * MarosimGo Shell — Liquid Glass (APK'dagi pastki menyu bilan bir xil shisha va linza):
 * - Kompyuter (>= 1024px): guruhlangan yon panel, tanlangan bo'lim ostida vertikal suzuvchi linza.
 * - Planshet (768–1023px): yuqorida shisha sarlavha, pastda markazdagi ixcham dok (6 bo'lim, yozuvlar yonida).
 * - Telefon (< 768px): yuqorida shisha sarlavha, pastda to'liq enli dok (4 bo'lim + "Bo'limlar" varag'i).
 */
export function Shell({ nav, children }: { nav: NavLink[]; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: me } = useMe();
  const logout = useLogout();
  const [pendingHref, onPick] = usePendingHref();
  usePrefetchAll(nav.map((n) => n.href));
  const isActive = (href: string) => (pendingHref ? pendingHref === href : isRouteActive(pathname, href));

  const byHref = new Map(nav.map((n) => [n.href, n]));
  const ordered = [
    ...DOCK_ORDER.map((h) => byHref.get(h)).filter((x): x is NavLink => !!x),
    ...nav.filter((item) => !DOCK_ORDER.includes(item.href)),
  ];
  const dockItems: LiquidNavItem[] = ordered.map((item) => ({
    href: item.href,
    label: item.label,
    short: DOCK_SHORT[item.href],
    icon: NAV_ICON[item.href] ?? HomeIcon,
  }));

  const doLogout = () =>
    logout.mutate(undefined, {
      onSettled: () => {
        toast.success("Tizimdan chiqdingiz");
        router.replace("/login");
      },
    });

  return (
    <MotionConfig reducedMotion="user">
      <div className="mx-auto flex min-h-dvh w-full max-w-[1340px] gap-6 px-3 pt-3 pb-24 sm:px-6 lg:py-5">
        {/* ------------------------------------------------ Desktop Atelier Sidebar */}
        <aside className="lg-panel lg-rail sticky top-5 hidden h-[calc(100dvh-2.5rem)] w-64 shrink-0 flex-col gap-5 rounded-[28px] p-4 lg:flex">
          <div className="flex items-center justify-between px-1.5 pt-1">
            <Link href={APP.home} aria-label={`${APP.name} — bosh sahifa`}>
              <Logo />
            </Link>
            <ThemeToggle />
          </div>

          <nav aria-label="Asosiy menyu" className="relative flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto pr-1">
            <LiquidLens axis="y" />
            {NAV_GROUPS.map((group) => {
              const items = group.hrefs.map((h) => byHref.get(h)).filter((x): x is NavLink => !!x);
              if (items.length === 0) return null;
              return (
                <div key={group.title} className="flex flex-col gap-1">
                  <p className="px-3 pb-1 text-[11px] font-bold tracking-[0.14em] text-muted-foreground uppercase">
                    {group.title}
                  </p>
                  {items.map((item) => {
                    const active = isActive(item.href);
                    const Icon = NAV_ICON[item.href] ?? HomeIcon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={onPick(item.href)}
                        data-lg-item=""
                        draggable={false}
                        aria-current={active ? "page" : undefined}
                        className="lg-item group relative z-[1] flex h-11 items-center gap-3 rounded-[18px] px-3.5 text-sm font-semibold outline-none hover:bg-white/25 focus-visible:ring-2 focus-visible:ring-[var(--lg-accent)]/50 dark:hover:bg-white/[0.04]"
                      >
                        <Icon className="lg-ic relative z-10 size-[18px] shrink-0" aria-hidden />
                        <span className="relative z-10 truncate">{item.label}</span>
                        {item.href === "/ai-studio" && !active && (
                          <span className="relative z-10 ml-auto rounded-full bg-foreground/10 px-2 py-0.5 text-[10px] font-bold text-foreground/70">
                            AI
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              );
            })}
          </nav>

          {/* Profile footer card */}
          <div className="lg-chip flex items-center gap-2 rounded-[22px] p-2">
            <Link href="/profile" className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl p-1">
              {me ? (
                <Avatar first={me.first_name} last={me.last_name} src={me.profile_picture} className="size-9 text-xs" />
              ) : (
                <UserIcon className="size-5" />
              )}
              <div className="min-w-0">
                <p className="truncate text-sm font-bold">
                  {me?.first_name || "Profil"} <PaidBadge verified={me?.is_verified} />
                </p>
                <p className="truncate text-[11px] text-muted-foreground">Shaxsiy kabinet</p>
              </div>
            </Link>
            <button
              type="button"
              aria-label="Chiqish"
              onClick={doLogout}
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-danger"
            >
              <LogOutIcon className="size-4" />
            </button>
          </div>
        </aside>

        {/* ------------------------------------------------ Main Content Column */}
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          {/* Mobile top header */}
          <header className="lg-panel sticky top-3 z-40 flex items-center justify-between gap-2 rounded-[24px] px-3.5 py-2.5 md:px-5 md:py-3 lg:hidden">
            <Link href={APP.home} aria-label={`${APP.name} — bosh sahifa`}>
              <Logo />
            </Link>
            <div className="flex items-center gap-1.5">
              <NotificationBell />
              <ThemeToggle />
              <Link
                href="/profile"
                className="flex items-center gap-2 rounded-full p-1 md:pr-3"
                aria-label="Profil"
              >
                {me ? (
                  <Avatar first={me.first_name} last={me.last_name} src={me.profile_picture} className="size-8 text-xs" />
                ) : (
                  <UserIcon className="size-5" />
                )}
                <span className="hidden max-w-32 truncate text-sm font-bold md:inline">{me?.first_name || "Profil"}</span>
              </Link>
            </div>
          </header>

          <motion.main
            key={pathname}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-1 flex-col gap-6"
          >
            <div className="-mb-3 hidden justify-end lg:flex">
              <NotificationBell />
            </div>
            <BackupBanner />
            {children}
          </motion.main>
        </div>

        {/* ------------------------------------------------ Telefon va planshet: Liquid Glass pastki menyu */}
        <LiquidDock
          items={dockItems}
          isActive={isActive}
          onNavigate={onPick}
          moreIcon={LayoutGridIcon}
          ariaLabel="Mobil navigatsiya"
          sheetFooter={(close) => (
            <button
              type="button"
              onClick={() => {
                close();
                doLogout();
              }}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-red-500/10 py-3 text-sm font-bold text-danger"
            >
              <LogOutIcon className="size-4" /> Tizimdan chiqish
            </button>
          )}
        />
      </div>
    </MotionConfig>
  );
}

export function PageTitle({
  title,
  subtitle,
  action,
  actions,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {actions ?? action}
    </div>
  );
}
