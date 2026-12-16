"use client";

import {
  ArrowLeftIcon,
  CarFrontIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  MapPinIcon,
  PackageIcon,
  PhoneIcon,
  SparklesIcon,
  UserRoundIcon,
  UsersIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";

import { PaidBadge } from "@/components/paid-badge";
import { PhoneInput } from "@/components/phone-input";
import { PhotoGrid } from "@/components/photo-grid";
import { ReviewsSection, StatsLine } from "@/components/reviews";
import { Badge, Button, Card, cn, ErrorState, Field, Input, Select, Skeleton, Textarea } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { formatEventDate, formatMoney, formatPhone } from "@/lib/format";
import { usePathId } from "@/lib/path-id";
import {
  CATEGORY,
  type KortejCar,
  type ProviderDetail,
  SERVICE_EVENT_LABELS,
  type ServiceEventType,
  type ServicePackage,
  useRequestService,
  useServiceAvailability,
  useServiceDetail,
  useServiceQuote,
} from "@/lib/services";
import { isoDate, REGION_LABELS, todayIso } from "@/lib/venues";

const WEEKDAYS = ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"];
const MONTHS = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];

export function ServiceView() {
  return (
    <Suspense fallback={<Skeleton className="h-64 rounded-3xl" />}>
      <ServiceDetail />
    </Suspense>
  );
}

function ServiceDetail() {
  const id = usePathId();
  const initialDate = useSearchParams().get("date") || todayIso();
  const { data, error, isPending, refetch } = useServiceDetail(id);

  if (isPending) return <Skeleton className="h-64 rounded-3xl" />;
  if (error)
    return (
      <Card>
        <ErrorState error={error} onRetry={() => refetch()} />
      </Card>
    );
  return <ServiceBody data={data} initialDate={initialDate} />;
}

function ServiceBody({ data, initialDate }: { data: ProviderDetail; initialDate: string }) {
  const { provider, packages, cars } = data;
  const kortej = provider.category === "KORTEJ";
  const [selected, setSelected] = useState(initialDate);
  const [cursor, setCursor] = useState(() => {
    const [y, m] = initialDate.split("-").map(Number);
    return { y, m: m - 1 };
  });
  const [packageId, setPackageId] = useState<string | null>(null);
  const [carIds, setCarIds] = useState<string[]>([]);
  const [hours, setHours] = useState("");

  const first = new Date(cursor.y, cursor.m, 1);
  const last = new Date(cursor.y, cursor.m + 1, 0);
  const availability = useServiceAvailability(provider.id, isoDate(first), isoDate(last));
  const days = availability.data?.days ?? {};
  const lead = (first.getDay() + 6) % 7;
  const cells = [...Array<null>(lead).fill(null), ...Array.from({ length: last.getDate() }, (_, i) => i + 1)];
  const today = todayIso();
  const shift = (d: number) =>
    setCursor(({ y, m }) => {
      const n = new Date(y, m + d, 1);
      return { y: n.getFullYear(), m: n.getMonth() };
    });
  const cover = provider.cover_image ?? provider.images[0]?.image;
  const day = days[selected];
  const busyCars = new Set(day?.busy_cars ?? []);
  const pkg = packages.find((p) => p.id === packageId);
  const hourly = carIds.length > 0 || pkg?.price_unit === "HOURLY";
  const quote = useServiceQuote(provider.id, { package: packageId, cars: carIds, hours: hourly && hours ? Number(hours) : null });

  const toggleCar = (car: KortejCar) => setCarIds((ids) => (ids.includes(car.id) ? ids.filter((x) => x !== car.id) : [...ids, car.id]));

  return (
    <>
      <Link href={`/xizmatlar?category=${provider.category}`} className="flex items-center gap-1.5 px-1 text-sm font-semibold text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" /> Xizmatlar
      </Link>

      <Card className="flex flex-col gap-4 overflow-hidden p-0 sm:p-0">
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element -- proxied media, re-encoded server-side
          <img src={cover} alt="" className="h-56 w-full object-cover sm:h-72" />
        ) : (
          <div className={cn("h-32 bg-gradient-to-br", CATEGORY[provider.category].gradient)} />
        )}
        <div className="flex flex-col gap-3 px-5 pb-5 sm:px-6 sm:pb-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="brand">{CATEGORY[provider.category].label}</Badge>
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight">
            {provider.name} <PaidBadge verified={provider.is_verified} />
          </h1>
          <StatsLine stats={provider.stats} />
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <MapPinIcon className="size-4 shrink-0" aria-hidden />
            {REGION_LABELS[provider.region]}
            {provider.district && `, ${provider.district}`} · {provider.address}
          </p>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <span>
              Narx: <b>{formatMoney(provider.base_price)} dan</b>
            </span>
            {provider.phone_number && (
              <a href={`tel:${provider.phone_number}`} className="flex items-center gap-1 font-semibold text-brand dark:text-cyan-300">
                <PhoneIcon className="size-4" aria-hidden /> {formatPhone(provider.phone_number)}
              </a>
            )}
          </div>
          {provider.description && <p className="text-sm whitespace-pre-line text-foreground/85">{provider.description}</p>}
          {provider.images.length > 1 && <PhotoGrid images={provider.images} title={provider.name} />}
        </div>
      </Card>

      {/* ------------------------------------------------------------ calendar */}
      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold">1. Sanani tanlang</h2>
          <div className="flex items-center gap-1">
            <button type="button" aria-label="Oldingi oy" onClick={() => shift(-1)} className="glass inline-flex size-9 items-center justify-center rounded-xl hover:bg-muted">
              <ChevronLeftIcon className="size-4" />
            </button>
            <p className="min-w-36 text-center font-bold tabular-nums">
              {MONTHS[cursor.m]} {cursor.y}
            </p>
            <button type="button" aria-label="Keyingi oy" onClick={() => shift(1)} className="glass inline-flex size-9 items-center justify-center rounded-xl hover:bg-muted">
              <ChevronRightIcon className="size-4" />
            </button>
          </div>
        </div>
        <div className={cn("grid grid-cols-7 gap-1.5 text-center transition-opacity", availability.isFetching && "opacity-60")}>
          {WEEKDAYS.map((w, i) => (
            <span key={w} className={cn("pb-1 text-[11px] font-bold uppercase", i >= 5 ? "text-accent" : "text-muted-foreground")}>
              {w}
            </span>
          ))}
          {cells.map((d, i) => {
            if (d === null) return <span key={`x${i}`} />;
            const iso = isoDate(new Date(cursor.y, cursor.m, d));
            const free = days[iso];
            const past = iso < today;
            return (
              <button
                key={iso}
                type="button"
                disabled={past || !free}
                onClick={() => setSelected(iso)}
                className={cn(
                  "flex aspect-square flex-col items-center justify-center rounded-xl text-sm font-bold transition sm:aspect-[1.4]",
                  past ? "text-muted-foreground/50" : free ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-slate-500/15 text-muted-foreground",
                  selected === iso && "ring-2 ring-brand",
                )}
              >
                {d}
                {!past && <span className="text-[10px] font-semibold">{free ? "bo'sh" : "band"}</span>}
              </button>
            );
          })}
        </div>
        <p className="text-sm">
          Tanlangan sana: <b>{formatEventDate(selected)}</b>
          {!day && selected >= today && !availability.isPending && <span className="ml-2 text-danger">— bu kun band, boshqa kunni tanlang</span>}
        </p>
      </Card>

      {/* ------------------------------------------------------ what to order */}
      <Card className="flex flex-col gap-4">
        <h2 className="text-lg font-bold">2. {kortej ? "Mashinalar yoki tayyor paketni tanlang" : "Paketni tanlang"}</h2>
        {kortej && cars.length > 0 && (
          <ul className="grid gap-3 sm:grid-cols-2">
            {cars.map((c) => {
              const busy = busyCars.has(c.id);
              const on = carIds.includes(c.id);
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    disabled={busy}
                    aria-pressed={on}
                    onClick={() => toggleCar(c)}
                    className={cn(
                      "flex w-full gap-3 rounded-2xl border p-3 text-left transition",
                      on ? "border-brand bg-brand/5 ring-2 ring-brand/30" : "border-border hover:border-brand/40",
                      busy && "cursor-not-allowed opacity-50",
                    )}
                  >
                    <span className="flex h-16 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-slate-800 to-blue-600 text-white">
                      {c.image ? (
                        // eslint-disable-next-line @next/next/no-img-element -- proxied media
                        <img src={c.image} alt="" className="size-full object-cover" />
                      ) : (
                        <CarFrontIcon className="size-7" aria-hidden />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 font-bold">
                        {c.brand} {c.model} {on && <CheckIcon className="size-4 text-brand" />}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {[c.color, c.year, `${c.seats} o'rin`].filter(Boolean).join(" · ")}
                      </span>
                      <span className="block text-sm font-semibold">
                        {busy ? "Bu kunda band" : `${formatMoney(c.hourly_price)} / soat · kamida ${c.min_hours} soat`}
                      </span>
                      <span className="mt-1 flex flex-wrap gap-1.5">
                        {c.with_driver && (
                          <Badge tone="success">
                            <UserRoundIcon className="size-3" /> Haydovchi
                          </Badge>
                        )}
                        {c.decoration_included && (
                          <Badge tone="brand">
                            <SparklesIcon className="size-3" /> Bezak
                          </Badge>
                        )}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {packages.length > 0 && (
          <ul className="grid gap-3 sm:grid-cols-2">
            {packages.map((p) => (
              <PackageCard key={p.id} pkg={p} on={packageId === p.id} onClick={() => setPackageId(packageId === p.id ? null : p.id)} />
            ))}
          </ul>
        )}
        {packages.length === 0 && cars.length === 0 && <p className="text-sm text-muted-foreground">Hozircha paket qo&apos;shilmagan — telefon orqali bog&apos;laning.</p>}
        {hourly && (
          <Field label="Necha soat" htmlFor="q-hours" hint="Bo'sh qoldirsangiz — eng kam soat hisoblanadi">
            <Input id="q-hours" type="number" min={1} max={24} inputMode="numeric" className="max-w-40" value={hours} onChange={(e) => setHours(e.target.value)} />
          </Field>
        )}
        {(packageId || carIds.length > 0) && (
          <p className="rounded-2xl bg-muted p-3 text-sm">
            Taxminiy narx:{" "}
            <b className="text-base tabular-nums">{quote.data ? formatMoney(quote.data.price) : "…"}</b>
            {quote.data?.hours ? <span className="text-muted-foreground"> · {quote.data.hours} soat</span> : null}
            {quote.error && <span className="ml-2 text-danger">{quote.error instanceof ApiError ? quote.error.message : "Hisoblanmadi"}</span>}
          </p>
        )}
      </Card>

      <RequestForm data={data} date={selected} dayFree={Boolean(day)} packageId={packageId} carIds={carIds} hours={hourly && hours ? Number(hours) : null} />

      <ReviewsSection kind="service" id={provider.id} name={provider.name} />
    </>
  );
}

function PackageCard({ pkg, on, onClick }: { pkg: ServicePackage; on: boolean; onClick: () => void }) {
  return (
    <li>
      <button
        type="button"
        aria-pressed={on}
        onClick={onClick}
        className={cn("flex w-full gap-3 rounded-2xl border p-3 text-left transition", on ? "border-brand bg-brand/5 ring-2 ring-brand/30" : "border-border hover:border-brand/40")}
      >
        <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-fuchsia-500 to-cyan-500 text-white">
          {pkg.image ? (
            // eslint-disable-next-line @next/next/no-img-element -- proxied media
            <img src={pkg.image} alt="" className="size-full object-cover" />
          ) : (
            <PackageIcon className="size-6" aria-hidden />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 font-bold">
            {pkg.name} {on && <CheckIcon className="size-4 text-brand" />}
          </span>
          <span className="block text-sm font-semibold">
            {formatMoney(pkg.price)}
            {pkg.price_unit === "HOURLY" && <span className="font-normal text-muted-foreground"> / soat · kamida {pkg.min_hours} soat</span>}
          </span>
          {pkg.includes.length > 0 && <span className="line-clamp-3 block text-xs text-muted-foreground">{pkg.includes.join(" · ")}</span>}
          {pkg.description && <span className="mt-1 line-clamp-2 block text-xs text-foreground/75">{pkg.description}</span>}
        </span>
      </button>
    </li>
  );
}

function RequestForm({
  data,
  date,
  dayFree,
  packageId,
  carIds,
  hours,
}: {
  data: ProviderDetail;
  date: string;
  dayFree: boolean;
  packageId: string | null;
  carIds: string[];
  hours: number | null;
}) {
  const { provider } = data;
  const router = useRouter();
  const me = useMe();
  const request = useRequestService();
  const [eventType, setEventType] = useState<ServiceEventType>(provider.category === "BIRTHDAY_DECOR" ? "BIRTHDAY" : "WEDDING");
  const [startTime, setStartTime] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const ready = dayFree && (Boolean(packageId) || carIds.length > 0);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    request.mutate(
      {
        provider: provider.id,
        date,
        package: packageId,
        cars: carIds,
        hours,
        start_time: startTime || null,
        event_type: eventType,
        contact_phone: phone || me.data?.phone_number || "",
        address: address.trim(),
        note: note.trim(),
      },
      {
        onSuccess: () => {
          toast.success("So'rov yuborildi. Xizmat ko'rsatuvchi tasdiqlagach sana band bo'ladi.");
          router.push("/bronlarim");
        },
        onError: (err) => {
          if (err instanceof ApiError) {
            setErrors(err.fieldErrors);
            toast.error(err.status === 409 ? err.message || "Bu kun yoki mashina band bo'lib qoldi." : err.message);
          } else toast.error("Yuborilmadi");
        },
      },
    );
  };

  return (
    <Card>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <h2 className="text-lg font-bold">3. So&apos;rov yuborish</h2>
        <p className="rounded-2xl bg-muted p-3 text-sm">
          <b>{formatEventDate(date)}</b> · {provider.name}
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Marosim turi" htmlFor="r-type" error={errors.event_type}>
            <Select id="r-type" value={eventType} onChange={(e) => setEventType(e.target.value as ServiceEventType)}>
              {Object.entries(SERVICE_EVENT_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Boshlanish vaqti" htmlFor="r-time" error={errors.start_time}>
            <Input id="r-time" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
          </Field>
          <Field label="Aloqa telefoni" htmlFor="r-phone" error={errors.contact_phone} hint="Bo'sh qoldirilsa — hisobingiz raqami">
            <PhoneInput id="r-phone" value={phone} onChange={setPhone} />
          </Field>
          <Field label={provider.category === "KORTEJ" ? "Qayerdan olib ketiladi" : "Manzil (qayerni bezash kerak)"} htmlFor="r-address" error={errors.address}>
            <Input id="r-address" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={255} />
          </Field>
        </div>
        <Field label="Izoh" htmlFor="r-note" error={errors.note}>
          <Textarea id="r-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="Ranglar, marshrut, mehmonlar soni…" />
        </Field>
        {(errors.date || errors.package || errors.cars) && <p className="text-sm text-danger">{errors.date || errors.package || errors.cars}</p>}
        <Button type="submit" loading={request.isPending} disabled={!ready}>
          <UsersIcon /> So&apos;rov yuborish
        </Button>
        {!ready && (
          <p className="text-xs text-muted-foreground">
            {dayFree ? "Avval paket yoki mashinani tanlang." : "Avval kalendardan bo'sh kunni tanlang."}
          </p>
        )}
      </form>
    </Card>
  );
}
