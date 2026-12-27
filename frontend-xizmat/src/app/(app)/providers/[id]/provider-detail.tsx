"use client";

import {
  ArrowLeftIcon,
  CalendarCheckIcon,
  CalendarDaysIcon,
  CarFrontIcon,
  ImagesIcon,
  ImageUpIcon,
  MapPinIcon,
  PackageIcon,
  PhoneIcon,
  SettingsIcon,
  ShieldCheckIcon,
  UserPlusIcon,
  UsersIcon,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { BookingsTab } from "@/components/bookings-tab";
import { CATEGORY_ICON } from "@/components/category-icon";
import { GalleryTab } from "@/components/gallery-tab";
import { CarsTab, PackagesTab } from "@/components/items-tab";
import { PhoneInput } from "@/components/phone-input";
import { ProviderForm, providerToForm } from "@/components/provider-form";
import { Avatar, Badge, Button, Card, cn, ErrorState, Field, Select, Skeleton } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { formatDateTime, formatMoney, formatPhone } from "@/lib/format";
import { usePathId } from "@/lib/path-id";
import {
  can,
  CATEGORY,
  MEMBER_ROLES,
  PUBLICATION,
  REGION_LABELS,
  useAddMember,
  useMembers,
  useProvider,
  useUpdateMember,
  useUpdateProvider,
} from "@/lib/providers";
import type { MembershipRole, Provider, ProviderMember } from "@/lib/types";

type Tab = "bookings" | "profile" | "packages" | "cars" | "gallery" | "team";

const errorText = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

// ------------------------------------------------------------------ header
function ProviderHeader({ provider }: { provider: Provider }) {
  const update = useUpdateProvider(provider.id);
  const file = useRef<HTMLInputElement>(null);
  const pub = PUBLICATION[provider.publication_status];
  const cat = CATEGORY[provider.category];
  const Icon = CATEGORY_ICON[provider.category];
  const editable = can(provider, "EDIT_PROFILE");

  const upload = (f: File | undefined) => {
    if (!f) return;
    if (f.size > 6 * 1024 * 1024) return toast.error("Rasm 6 MB dan oshmasin");
    const form = new FormData();
    form.append("cover_image", f);
    update.mutate(form, {
      onSuccess: () => toast.success("Muqova yangilandi"),
      onError: (e) => toast.error(e instanceof ApiError ? (e.fieldErrors.cover_image ?? e.message) : "Yuklab bo'lmadi"),
    });
  };

  return (
    <Card className="overflow-hidden p-0 sm:p-0">
      <div className={cn("relative h-40 bg-gradient-to-br sm:h-52", cat.gradient)}>
        {provider.cover_image ? (
          // eslint-disable-next-line @next/next/no-img-element -- proxied media, re-encoded server-side
          <img src={provider.cover_image} alt="" className="size-full object-cover" />
        ) : (
          <Icon className="absolute right-6 bottom-4 size-24 text-white/20" aria-hidden />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-stone-950/60 via-transparent" />
        {editable && (
          <>
            <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
            <Button size="sm" variant="outline" className="absolute top-3 right-3 text-foreground" loading={update.isPending} onClick={() => file.current?.click()}>
              <ImageUpIcon /> Muqova
            </Button>
          </>
        )}
        <div className="absolute right-5 bottom-4 left-5 text-white">
          <div className="mb-2 flex flex-wrap gap-1.5">
            <Badge onPhoto tone="brand">{cat.label}</Badge>
            <Badge onPhoto tone={pub.tone}>{pub.label}</Badge>
            {!provider.is_active && <Badge onPhoto tone="danger">Administrator bloklagan</Badge>}
          </div>
          <h1 className="truncate text-2xl font-extrabold tracking-tight drop-shadow sm:text-3xl">{provider.name}</h1>
        </div>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2 px-5 py-4 text-sm text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <MapPinIcon className="size-4" /> {REGION_LABELS[provider.region]}
          {provider.district ? `, ${provider.district}` : ""} · {provider.address}
        </span>
        {provider.phone_number && (
          <a href={`tel:${provider.phone_number}`} className="flex items-center gap-1.5 hover:text-foreground">
            <PhoneIcon className="size-4" /> <span className="tabular-nums">{formatPhone(provider.phone_number)}</span>
          </a>
        )}
        <span className="flex items-center gap-1.5">
          <CalendarCheckIcon className="size-4" /> Kuniga {provider.daily_capacity} ta buyurtma
        </span>
        <span className="flex items-center gap-1.5 font-semibold text-foreground tabular-nums">{formatMoney(provider.base_price)} dan</span>
        {provider.membership_role && (
          <span className="ml-auto flex items-center gap-1.5">
            <ShieldCheckIcon className="size-4" /> Siz: {MEMBER_ROLES[provider.membership_role].label}
          </span>
        )}
      </div>
      <p className="border-t border-border/70 px-5 py-3 text-xs text-muted-foreground">
        {pub.hint}
        {provider.publication_status !== "APPROVED" && " Ommaga chiqarish uchun administratorga Yordam bo'limi orqali murojaat qiling."}
      </p>
    </Card>
  );
}

// ------------------------------------------------------------------ tabs
function Tabs({ tab, setTab, tabs }: { tab: Tab; setTab: (t: Tab) => void; tabs: { key: Tab; label: string; icon: typeof PackageIcon }[] }) {
  return (
    <div className="glass flex gap-1 overflow-x-auto rounded-2xl p-1" role="tablist" aria-label="Xizmat bo'limlari">
      {tabs.map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          aria-selected={tab === t.key}
          onClick={() => setTab(t.key)}
          className={cn(
            "relative flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold whitespace-nowrap transition-colors",
            tab === t.key ? "text-white" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {tab === t.key && (
            <motion.span layoutId="provider-tab" className="absolute inset-0 rounded-xl brand-gradient" transition={{ type: "spring", stiffness: 380, damping: 32 }} />
          )}
          <t.icon className="relative size-4" aria-hidden />
          <span className="relative">{t.label}</span>
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ profile
function ProfileTab({ provider }: { provider: Provider }) {
  const update = useUpdateProvider(provider.id);
  const [errors, setErrors] = useState<Record<string, string>>({});
  if (!can(provider, "EDIT_PROFILE")) {
    return (
      <Card>
        <dl className="text-sm">
          {[
            ["Yo'nalish", CATEGORY[provider.category].label],
            ["Manzil", provider.address],
            ["Aloqa", formatPhone(provider.phone_number)],
            ["Tavsif", provider.description || "—"],
            ["Yangilangan", formatDateTime(provider.updated_at)],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 border-b border-border/70 py-3 last:border-b-0">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="text-right font-medium whitespace-pre-line">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs text-muted-foreground">Sizda faqat ko&apos;rish huquqi bor.</p>
      </Card>
    );
  }
  return (
    <Card>
      <ProviderForm
        key={provider.updated_at}
        initial={providerToForm(provider)}
        errors={errors}
        pending={update.isPending}
        submitLabel="Saqlash"
        categoryLocked={provider.category === "KORTEJ" && provider.car_count > 0}
        onSubmit={(payload) => {
          setErrors({});
          update.mutate(payload, {
            onSuccess: () => toast.success("Saqlandi"),
            onError: (err) => {
              if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
              else toast.error(errorText(err, "Saqlab bo'lmadi"));
            },
          });
        }}
      />
    </Card>
  );
}

// ------------------------------------------------------------------ team
function AddMemberForm({ providerId }: { providerId: string }) {
  const add = useAddMember(providerId);
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<MembershipRole>("MANAGER");
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <form
      noValidate
      className="flex flex-col gap-3 rounded-2xl border border-glass-border bg-muted/40 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        setErrors({});
        add.mutate(
          { phone_number: phone, role },
          {
            onSuccess: () => {
              toast.success("A'zo qo'shildi");
              setPhone("");
            },
            onError: (err) => {
              if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
              else toast.error(errorText(err, "Qo'shib bo'lmadi"));
            },
          },
        );
      }}
    >
      <p className="text-sm font-bold">Jamoaga qo&apos;shish</p>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_190px_auto] sm:items-start">
        <Field label="Telefon raqam" htmlFor="member_phone" error={errors.phone_number}>
          <PhoneInput id="member_phone" value={phone} onChange={setPhone} />
        </Field>
        <Field label="Rol" htmlFor="member_role" error={errors.role}>
          <Select id="member_role" value={role} onChange={(e) => setRole(e.target.value as MembershipRole)}>
            {(Object.keys(MEMBER_ROLES) as MembershipRole[]).map((r) => (
              <option key={r} value={r}>
                {MEMBER_ROLES[r].label}
              </option>
            ))}
          </Select>
        </Field>
        <Button type="submit" loading={add.isPending} className="sm:mt-[26px]">
          <UserPlusIcon /> Qo&apos;shish
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {MEMBER_ROLES[role].hint}. Faqat platformada &quot;Xizmat ko&apos;rsatuvchi&quot; hisobi ochilgan raqamni qo&apos;shish mumkin.
      </p>
    </form>
  );
}

function MemberRow({ providerId, member, editable }: { providerId: string; member: ProviderMember; editable: boolean }) {
  const update = useUpdateMember(providerId);
  const name = member.user.full_name || formatPhone(member.user.phone_number);
  const [first, last] = name.split(" ");
  const change = (body: { role?: MembershipRole; is_active?: boolean }) =>
    update.mutate({ id: member.id, ...body }, { onSuccess: () => toast.success("Saqlandi"), onError: (e) => toast.error(errorText(e, "O'zgartirib bo'lmadi")) });

  return (
    <li className={cn("flex flex-wrap items-center gap-3 border-t border-border/70 py-3 first:border-t-0", !member.is_active && "opacity-60")}>
      <Avatar first={first} last={last} className="size-9 text-xs" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{name}</p>
        <p className="text-xs text-muted-foreground tabular-nums">{formatPhone(member.user.phone_number)}</p>
      </div>
      {editable ? (
        <>
          <Select aria-label="Rol" className="h-9 w-44" value={member.role} disabled={update.isPending} onChange={(e) => change({ role: e.target.value as MembershipRole })}>
            {(Object.keys(MEMBER_ROLES) as MembershipRole[]).map((r) => (
              <option key={r} value={r}>
                {MEMBER_ROLES[r].label}
              </option>
            ))}
          </Select>
          <Button size="sm" variant={member.is_active ? "ghost" : "outline"} loading={update.isPending && update.variables?.is_active !== undefined} onClick={() => change({ is_active: !member.is_active })}>
            {member.is_active ? "Chetlatish" : "Qaytarish"}
          </Button>
        </>
      ) : (
        <Badge tone="neutral">{MEMBER_ROLES[member.role].label}</Badge>
      )}
    </li>
  );
}

function TeamTab({ provider }: { provider: Provider }) {
  const { data, error, isPending, refetch } = useMembers(provider.id, true);
  const editable = can(provider, "MANAGE_MEMBERS");
  return (
    <Card className="flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-bold">Jamoa</h2>
        <p className="text-sm text-muted-foreground">
          {editable
            ? "Menejerlar o'z hisobidan kirib, buyurtmalar va kalendarni yuritadi."
            : "Jamoadoshlaringiz. Jamoani faqat egasi o'zgartira oladi."}
        </p>
      </div>
      {editable && <AddMemberForm providerId={provider.id} />}
      {isPending ? (
        <Skeleton className="h-24" />
      ) : error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : (
        <ul className="flex flex-col">
          {data.map((m) => (
            <MemberRow key={m.id} providerId={provider.id} member={m} editable={editable} />
          ))}
        </ul>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------ page
export function ProviderDetail() {
  const id = usePathId();
  const { data: provider, error, isPending, refetch } = useProvider(id);
  const [tab, setTab] = useState<Tab>("bookings");

  const tabs: { key: Tab; label: string; icon: typeof PackageIcon }[] = [
    { key: "bookings", label: "Buyurtmalar", icon: CalendarDaysIcon },
    ...(provider?.category === "KORTEJ" ? [{ key: "cars" as const, label: "Mashinalar", icon: CarFrontIcon }] : []),
    { key: "packages", label: "Paketlar", icon: PackageIcon },
    { key: "profile", label: "Profil", icon: SettingsIcon },
    { key: "gallery", label: "Rasmlar", icon: ImagesIcon },
    { key: "team", label: "Jamoa", icon: UsersIcon },
  ];

  return (
    <>
      <Link href="/" className="flex items-center gap-1.5 px-1 text-sm font-semibold text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" /> Xizmatlarim
      </Link>
      {isPending ? (
        <>
          <Skeleton className="h-64 rounded-3xl" />
          <Skeleton className="h-12 rounded-2xl" />
        </>
      ) : error ? (
        <Card>
          <ErrorState error={error} onRetry={() => refetch()} />
        </Card>
      ) : (
        <>
          <ProviderHeader provider={provider} />
          <Tabs tab={tab} setTab={setTab} tabs={tabs} />
          <AnimatePresence mode="wait">
            <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }}>
              {tab === "bookings" && <BookingsTab provider={provider} />}
              {tab === "profile" && <ProfileTab provider={provider} />}
              {tab === "packages" && <PackagesTab provider={provider} />}
              {tab === "cars" && <CarsTab provider={provider} />}
              {tab === "gallery" && <GalleryTab provider={provider} />}
              {tab === "team" && <TeamTab provider={provider} />}
            </motion.div>
          </AnimatePresence>
        </>
      )}
    </>
  );
}
