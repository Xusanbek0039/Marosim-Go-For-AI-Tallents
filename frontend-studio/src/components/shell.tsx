"use client";

import {
  BadgeCheckIcon,
  CalendarDaysIcon,
  ClapperboardIcon,
  ImagesIcon,
  LayoutGridIcon,
  LifeBuoyIcon,
  LogOutIcon,
  MessageCircleIcon,
  MoonIcon,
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

import { BillingBanner } from "./billing-banner";
import { LiquidDock, LiquidLens, usePendingHref, usePrefetchAll, type LiquidNavItem } from "./liquid-glass";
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
  "/": ClapperboardIcon,
  "/portfolio": ImagesIcon,
  "/grafik": CalendarDaysIcon,
  "/xabarlar": MessageCircleIcon,
  "/galichka": BadgeCheckIcon,
  "/yordam": LifeBuoyIcon,
  "/profile": UserIcon,
};

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-2", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset */}
      <img src={withBase("/brand/logo-icon.png")} alt="" className="h-7 w-auto" />
      <span className="text-base font-extrabold tracking-tight whitespace-nowrap">
        Marosim<span className="bg-gradient-to-r from-violet-600 to-amber-500 bg-clip-text text-transparent">Studio</span>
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
      className="lg-chip inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
    >
      {mounted && (dark ? <SunIcon className="size-4 text-amber-400" /> : <MoonIcon className="size-4 text-zinc-700" />)}
    </motion.button>
  );
}

export interface NavLink {
  href: string;
  label: string;
}

export function Shell({ nav, children }: { nav: NavLink[]; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: me } = useMe();
  const logout = useLogout();

  const [pendingHref, onPick] = usePendingHref();
  usePrefetchAll(nav.map((n) => n.href));
  const isActive = (href: string) =>
    pendingHref ? pendingHref === href : href === "/" ? pathname === "/" : pathname.startsWith(href);
  const dockItems: LiquidNavItem[] = nav.map((item) => ({
    href: item.href,
    label: item.label,
    icon: NAV_ICON[item.href] ?? ClapperboardIcon,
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
      <div className="mx-auto flex min-h-dvh w-full max-w-[1320px] gap-6 px-3 pt-3 pb-24 sm:px-6 lg:py-5">
        {/* Desktop Studio Sidebar */}
        <aside className="lg-panel lg-rail sticky top-5 hidden h-[calc(100dvh-2.5rem)] w-64 shrink-0 flex-col gap-5 rounded-[28px] p-4 lg:flex">
          <div className="flex items-center justify-between gap-2 pl-1 pt-1">
            <Link href={APP.home} aria-label={`${APP.name} — bosh sahifa`}>
              <Logo />
            </Link>
            <ThemeToggle />
          </div>

          <nav aria-label="Studiya menyusi" className="relative flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pr-1">
            <LiquidLens axis="y" />
            <p className="px-3 pb-1 text-[11px] font-bold tracking-[0.14em] text-muted-foreground uppercase">
              Studiya boshqaruvi
            </p>
            {nav.map((item) => {
              const active = isActive(item.href);
              const Icon = NAV_ICON[item.href] ?? ClapperboardIcon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onPick(item.href)}
                  data-lg-item=""
                  draggable={false}
                  aria-current={active ? "page" : undefined}
                  className="lg-item relative z-[1] flex h-11 shrink-0 items-center gap-3 rounded-[18px] px-3.5 text-sm font-semibold outline-none hover:bg-white/25 focus-visible:ring-2 focus-visible:ring-[var(--lg-accent)]/50 dark:hover:bg-white/[0.04]"
                >
                  <Icon className="lg-ic relative z-10 size-[18px] shrink-0" aria-hidden />
                  <span className="relative z-10 truncate">{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="lg-chip flex items-center gap-2 rounded-[22px] p-2">
            <Link href="/profile" className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl p-1">
              {me ? <Avatar first={me.first_name} last={me.last_name} src={me.profile_picture} className="size-9 text-xs" /> : <UserIcon className="size-5" />}
              <div className="min-w-0">
                <p className="truncate text-sm font-bold">
                  {me?.first_name || "Profil"} <PaidBadge verified={me?.is_verified} />
                </p>
                <p className="truncate text-[11px] text-muted-foreground">Studiya kabineti</p>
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

        {/* Main Column */}
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <header className="lg-panel sticky top-3 z-40 flex items-center justify-between gap-2 rounded-[24px] px-3.5 py-2.5 md:px-5 md:py-3 lg:hidden">
            <Link href={APP.home} aria-label={`${APP.name} — bosh sahifa`}>
              <Logo />
            </Link>
            <div className="flex items-center gap-1.5">
              <ThemeToggle />
              <Link href="/profile" className="flex items-center gap-2 rounded-full p-1" aria-label="Profil">
                {me ? <Avatar first={me.first_name} last={me.last_name} src={me.profile_picture} className="size-8 text-xs" /> : <UserIcon className="size-5" />}
              </Link>
              <button
                type="button"
                aria-label="Chiqish"
                onClick={doLogout}
                className="lg-chip inline-flex size-10 items-center justify-center rounded-full text-muted-foreground hover:text-danger"
              >
                <LogOutIcon className="size-4" />
              </button>
            </div>
          </header>

          <motion.main
            key={pathname}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-1 flex-col gap-5"
          >
            <BillingBanner />
            {children}
          </motion.main>
        </div>

        {/* Telefon va planshet: Liquid Glass pastki menyu */}
        <LiquidDock
          items={dockItems}
          isActive={isActive}
          onNavigate={onPick}
          moreIcon={LayoutGridIcon}
          ariaLabel="Mobil menyu"
        />
      </div>
    </MotionConfig>
  );
}

export function PageTitle({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 px-1">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {actions}
    </div>
  );
}
