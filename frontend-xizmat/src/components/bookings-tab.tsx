"use client";

import {
  BanIcon,
  BellRingIcon,
  CalendarDaysIcon,
  CarFrontIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
  ListIcon,
  LockOpenIcon,
  MapPinIcon,
  PackageIcon,
  PencilIcon,
  PhoneIcon,
  PlusIcon,
  UserIcon,
  XIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { ApiError } from "@/lib/api";
import {
  type Booking,
  carsLine,
  DAY_TONE,
  EVENT_TYPE_LABELS,
  hhmm,
  isoDate,
  type ServiceEventType,
  useCalendar,
  useCreateEntry,
  useDecide,
  usePendingRequests,
  useUpdateEntry,
} from "@/lib/bookings";
import { formatEventDate, formatMoney, formatPhone } from "@/lib/format";
import { can, useCars, usePackages } from "@/lib/providers";
import type { Provider } from "@/lib/types";

import { PhoneInput } from "./phone-input";
import { Badge, Button, Card, cn, EmptyState, ErrorState, Field, Input, Modal, Select, Skeleton, Textarea } from "./ui";

const WEEKDAYS = ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"];
const MONTHS = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];

const apiMessage = (e: unknown, fallback: string) =>
  e instanceof ApiError ? (e.status === 409 ? e.message || "Bu kun yoki mashina allaqachon band." : e.message) : fallback;

/** Monday-first grid around the month. */
function monthGrid(y: number, m: number) {
  const first = new Date(y, m, 1);
  const start = new Date(y, m, 1 - ((first.getDay() + 6) % 7));
  const last = new Date(y, m + 1, 0);
  const end = new Date(y, m + 1, (7 - ((last.getDay() + 6) % 7) - 1) % 7);
  const days: Date[] = [];
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) days.push(new Date(d));
  return { days, from: isoDate(start), to: isoDate(end) };
}

interface DayState {
  kind: keyof typeof DAY_TONE;
  confirmed: Booking[];
  requests: Booking[];
  block?: Booking;
}

/** Group bookings by day so cells and the day panel read the same state. */
function indexDays(bookings: Booking[], capacity: number) {
  const map = new Map<string, { confirmed: Booking[]; requests: Booking[]; block?: Booking }>();
  for (const b of bookings) {
    const day = map.get(b.date) ?? { confirmed: [], requests: [] };
    if (b.status === "REQUESTED") day.requests.push(b);
    else if (b.status === "CONFIRMED") day.confirmed.push(b);
    else if (b.status === "BLOCKED") day.block = b;
    map.set(b.date, day);
  }
  return (date: string): DayState => {
    const day = map.get(date) ?? { confirmed: [], requests: [] };
    const kind = day.block
      ? "BLOCKED"
      : day.confirmed.length >= capacity
        ? "FULL"
        : day.requests.length
          ? "REQUESTED"
          : day.confirmed.length
            ? "PARTIAL"
            : "FREE";
    return { kind, ...day };
  };
}

// =================================================================== tab
export function BookingsTab({ provider }: { provider: Provider }) {
  const today = isoDate(new Date());
  const [cursor, setCursor] = useState(() => ({ y: new Date().getFullYear(), m: new Date().getMonth() }));
  const [view, setView] = useState<"month" | "list">("month");
  const [selected, setSelected] = useState(today);
  const grid = useMemo(() => monthGrid(cursor.y, cursor.m), [cursor]);
  const calendar = useCalendar(provider.id, grid.from, grid.to);
  const capacity = calendar.data?.daily_capacity ?? provider.daily_capacity;
  const dayOf = useMemo(() => indexDays(calendar.data?.bookings ?? [], capacity), [calendar.data, capacity]);

  const shift = (d: number) =>
    setCursor(({ y, m }) => {
      const n = new Date(y, m + d, 1);
      return { y: n.getFullYear(), m: n.getMonth() };
    });
  const show = (date: string) => {
    const [y, m] = date.split("-").map(Number);
    setCursor({ y, m: m - 1 });
    setSelected(date);
    setView("month");
  };

  return (
    <div className="flex flex-col gap-4">
      <PendingRequests provider={provider} onShow={show} />

      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <button type="button" aria-label="Oldingi oy" onClick={() => shift(-1)} className="glass inline-flex size-9 items-center justify-center rounded-xl hover:bg-muted">
              <ChevronLeftIcon className="size-4" />
            </button>
            <p className="min-w-36 text-center text-base font-bold tabular-nums">
              {MONTHS[cursor.m]} {cursor.y}
            </p>
            <button type="button" aria-label="Keyingi oy" onClick={() => shift(1)} className="glass inline-flex size-9 items-center justify-center rounded-xl hover:bg-muted">
              <ChevronRightIcon className="size-4" />
            </button>
          </div>
          <Button size="sm" variant="ghost" onClick={() => show(today)}>
            Bugun
          </Button>
          <span className="text-xs text-muted-foreground">Kuniga {capacity} ta buyurtma</span>
          <div className="glass ml-auto flex gap-1 rounded-xl p-1" role="group" aria-label="Ko'rinish">
            {([
              ["month", "Oy", CalendarDaysIcon],
              ["list", "Ro'yxat", ListIcon],
            ] as const).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                aria-pressed={view === key}
                onClick={() => setView(key)}
                className={cn("flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold", view === key ? "brand-gradient text-white" : "text-muted-foreground hover:text-foreground")}
              >
                <Icon className="size-3.5" /> {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
          {Object.entries(DAY_TONE).map(([key, tone]) => (
            <span key={key} className="flex items-center gap-1.5">
              <i className={cn("size-2.5 rounded-full", tone.dot)} /> {tone.label}
            </span>
          ))}
        </div>

        {calendar.isPending ? (
          <Skeleton className="h-96 rounded-2xl" />
        ) : calendar.error ? (
          <ErrorState error={calendar.error} onRetry={() => calendar.refetch()} />
        ) : view === "month" ? (
          <div className={cn("grid grid-cols-7 gap-1 transition-opacity sm:gap-1.5", calendar.isFetching && "opacity-60")}>
            {WEEKDAYS.map((w, i) => (
              <span key={w} className={cn("pb-1 text-center text-[11px] font-bold uppercase", i >= 5 ? "text-accent" : "text-muted-foreground")}>
                {w}
              </span>
            ))}
            {grid.days.map((d) => {
              const iso = isoDate(d);
              const st = dayOf(iso);
              const past = iso < today;
              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => setSelected(iso)}
                  className={cn(
                    "flex min-h-16 flex-col gap-1 rounded-xl border p-1 text-left transition sm:min-h-20 sm:p-1.5",
                    selected === iso ? "border-brand ring-2 ring-brand/30" : "border-border hover:border-cyan-400/50",
                    d.getMonth() !== cursor.m && "opacity-40",
                    past && "bg-muted/40",
                  )}
                >
                  <span className={cn("text-xs font-bold tabular-nums", iso === today && "flex size-5 items-center justify-center rounded-full brand-gradient text-white")}>
                    {d.getDate()}
                  </span>
                  <span className="flex flex-wrap gap-0.5 sm:hidden">
                    <i className={cn("size-2 rounded-full", DAY_TONE[st.kind].dot, past && st.kind === "FREE" && "opacity-30")} />
                  </span>
                  <span
                    className={cn(
                      "hidden truncate rounded-md px-1 py-px text-[10px] leading-4 font-semibold sm:block",
                      DAY_TONE[st.kind].className,
                      past && st.kind === "FREE" && "opacity-40",
                    )}
                  >
                    {st.kind === "BLOCKED"
                      ? "Yopiq"
                      : st.kind === "FREE"
                        ? "Bo'sh"
                        : `${st.confirmed.length}/${capacity}${st.requests.length ? ` · ${st.requests.length} so'rov` : ""}`}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <ListView bookings={(calendar.data?.bookings ?? []).filter((b) => b.status === "CONFIRMED" && b.date.slice(5, 7) === String(cursor.m + 1).padStart(2, "0"))} />
        )}
      </Card>

      {view === "month" && calendar.data && <DayPanel provider={provider} date={selected} day={dayOf(selected)} capacity={capacity} today={today} />}
    </div>
  );
}

// ============================================================== list view
function ListView({ bookings }: { bookings: Booking[] }) {
  if (bookings.length === 0) return <EmptyState title="Bu oyda buyurtma yo'q" description="Kalendardan kunni tanlab, buyurtma yozing." />;
  return (
    <ul className="flex flex-col divide-y divide-border">
      {bookings.map((b) => (
        <li key={b.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-sm">
          <span className="w-32 font-bold">{formatEventDate(b.date)}</span>
          <span className="w-16 text-muted-foreground tabular-nums">{hhmm(b.start_time) || "—"}</span>
          <Badge tone="brand">{EVENT_TYPE_LABELS[b.event_type]}</Badge>
          <span className="min-w-0 flex-1 truncate">
            {b.contact_name || b.requester?.full_name || ""}
            {b.package ? ` · ${b.package.name}` : ""}
            {b.cars.length ? ` · ${carsLine(b.cars)}` : ""}
          </span>
          {b.quoted_price && <span className="font-semibold tabular-nums">{formatMoney(b.quoted_price)}</span>}
        </li>
      ))}
    </ul>
  );
}

// ======================================================= pending requests
function PendingRequests({ provider, onShow }: { provider: Provider; onShow: (date: string) => void }) {
  const pending = usePendingRequests(provider.id);
  const rows = pending.data ?? [];
  if (rows.length === 0) return null;
  return (
    <Card className="flex flex-col gap-3 border-amber-400/40">
      <h3 className="flex items-center gap-2 text-base font-bold">
        <BellRingIcon className="size-5 text-amber-500" aria-hidden /> Yangi so&apos;rovlar
        <Badge tone="warning">{rows.length}</Badge>
      </h3>
      <ul className="flex flex-col gap-2">
        {rows.map((b) => (
          <li key={b.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-amber-500/[0.07] p-3">
            <button type="button" onClick={() => onShow(b.date)} className="min-w-0 flex-1 text-left">
              <p className="font-bold">
                {formatEventDate(b.date)}
                {b.start_time && ` · ${hhmm(b.start_time)}`}
              </p>
              <BookingDetails b={b} />
            </button>
            <RequestActions provider={provider} b={b} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

function BookingDetails({ b }: { b: Booking }) {
  const phone = b.contact_phone || b.requester?.phone_number;
  return (
    <div className="flex flex-col gap-0.5 text-sm text-muted-foreground">
      <p className="flex flex-wrap items-center gap-x-3">
        <span className="font-semibold text-foreground">{EVENT_TYPE_LABELS[b.event_type]}</span>
        <span className="flex items-center gap-1">
          <UserIcon className="size-3.5" aria-hidden /> {b.contact_name || b.requester?.full_name || "—"}
        </span>
        {phone && (
          <a href={`tel:${phone}`} onClick={(e) => e.stopPropagation()} className="flex items-center gap-1 font-semibold text-brand dark:text-cyan-300">
            <PhoneIcon className="size-3.5" aria-hidden /> {formatPhone(phone)}
          </a>
        )}
        {b.source === "USER" && <Badge tone="brand">Ilova orqali</Badge>}
      </p>
      {(b.package || b.cars.length > 0) && (
        <p className="flex flex-wrap items-center gap-x-3">
          {b.package && (
            <span className="flex items-center gap-1">
              <PackageIcon className="size-3.5" aria-hidden /> {b.package.name}
            </span>
          )}
          {b.cars.length > 0 && (
            <span className="flex items-center gap-1">
              <CarFrontIcon className="size-3.5" aria-hidden /> {carsLine(b.cars)}
            </span>
          )}
          {b.hours && (
            <span className="flex items-center gap-1">
              <ClockIcon className="size-3.5" aria-hidden /> {b.hours} soat
            </span>
          )}
          {b.quoted_price && <span className="font-semibold text-foreground tabular-nums">{formatMoney(b.quoted_price)}</span>}
        </p>
      )}
      {b.address && (
        <p className="flex items-center gap-1">
          <MapPinIcon className="size-3.5" aria-hidden /> {b.address}
        </p>
      )}
      {(b.note || b.provider_note) && <p className="text-xs text-foreground/75">{[b.note && `“${b.note}”`, b.provider_note].filter(Boolean).join(" · ")}</p>}
    </div>
  );
}

function RequestActions({ provider, b }: { provider: Provider; b: Booking }) {
  const decide = useDecide(provider.id);
  if (!can(provider, "MANAGE_BOOKINGS")) return null;
  const run = (action: "confirm" | "reject") => {
    if (action === "reject" && !window.confirm("So'rovni rad etasizmi?")) return;
    decide.mutate(
      { id: b.id, action },
      {
        onSuccess: () => toast.success(action === "confirm" ? "Tasdiqlandi" : "Rad etildi"),
        onError: (e) => toast.error(apiMessage(e, "Amal bajarilmadi")),
      },
    );
  };
  return (
    <div className="flex gap-2">
      <Button size="sm" variant="ghost" onClick={() => run("reject")} disabled={decide.isPending}>
        <XIcon /> Rad etish
      </Button>
      <Button size="sm" onClick={() => run("confirm")} loading={decide.isPending}>
        <CheckIcon /> Tasdiqlash
      </Button>
    </div>
  );
}

// ============================================================= day panel
function DayPanel({ provider, date, day, capacity, today }: { provider: Provider; date: string; day: DayState; capacity: number; today: string }) {
  const [editor, setEditor] = useState<{ entry?: Booking } | null>(null);
  const create = useCreateEntry(provider.id);
  const decide = useDecide(provider.id);
  const canBook = can(provider, "MANAGE_BOOKINGS");
  const canSchedule = can(provider, "MANAGE_SCHEDULE");
  const hasRoom = !day.block && day.confirmed.length < capacity;

  const block = () =>
    create.mutate(
      { date, status: "BLOCKED" },
      { onSuccess: () => toast.success("Kun yopildi"), onError: (e) => toast.error(apiMessage(e, "Yopilmadi")) },
    );
  const cancel = (entry: Booking) => {
    const q = entry.status === "BLOCKED" ? "Kunni qayta ochasizmi?" : "Bu buyurtmani bekor qilasizmi?";
    if (!window.confirm(q)) return;
    decide.mutate(
      { id: entry.id, action: "cancel" },
      { onSuccess: () => toast.success(entry.status === "BLOCKED" ? "Kun ochildi" : "Bekor qilindi"), onError: (e) => toast.error(apiMessage(e, "Bajarilmadi")) },
    );
  };

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="text-lg font-bold">
          {formatEventDate(date)}
          {date < today && <span className="ml-2 text-sm font-normal text-muted-foreground">(o&apos;tgan kun)</span>}
        </h3>
        <Badge tone={day.kind === "FREE" ? "success" : day.kind === "BLOCKED" ? "neutral" : day.kind === "FULL" ? "brand" : "warning"}>
          {day.block ? "Yopiq" : `${day.confirmed.length}/${capacity} band`}
        </Badge>
        <div className="ml-auto flex flex-wrap gap-2">
          {hasRoom && canBook && (
            <Button size="sm" onClick={() => setEditor({})}>
              <PlusIcon /> Buyurtma yozish
            </Button>
          )}
          {!day.block && day.confirmed.length === 0 && canSchedule && (
            <Button size="sm" variant="ghost" onClick={block} disabled={create.isPending}>
              <BanIcon /> Kunni yopish
            </Button>
          )}
          {day.block && canSchedule && (
            <Button size="sm" variant="outline" onClick={() => cancel(day.block!)} disabled={decide.isPending}>
              <LockOpenIcon /> Ochish
            </Button>
          )}
        </div>
      </div>

      {day.block && (
        <p className="rounded-2xl bg-slate-500/10 p-3 text-sm">
          Bu kunda ishlamaysiz{day.block.provider_note && <span className="text-muted-foreground"> · {day.block.provider_note}</span>}. Mijozlar bu kunni band qila olmaydi.
        </p>
      )}

      {day.confirmed.length === 0 && day.requests.length === 0 && !day.block && (
        <p className="rounded-2xl bg-emerald-500/10 p-3 text-sm font-semibold text-emerald-700 dark:text-emerald-300">Bo&apos;sh kun</p>
      )}

      {day.confirmed.length > 0 && (
        <ul className="flex flex-col gap-2">
          {day.confirmed.map((b) => (
            <li key={b.id} className="flex flex-wrap items-start gap-3 rounded-2xl bg-blue-600/[0.07] p-3">
              <div className="flex w-16 shrink-0 items-center gap-1.5 pt-0.5 text-sm font-bold tabular-nums">
                <ClockIcon className="size-4 opacity-60" aria-hidden /> {hhmm(b.start_time) || "—"}
              </div>
              <div className="min-w-0 flex-1">
                <BookingDetails b={b} />
              </div>
              {canBook && (
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => setEditor({ entry: b })}>
                    <PencilIcon /> Tahrirlash
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => cancel(b)} disabled={decide.isPending}>
                    <XIcon /> Bekor qilish
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {day.requests.length > 0 && (
        <ul className="flex flex-col gap-2">
          {day.requests.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-amber-500/[0.07] p-3">
              <div className="min-w-0 flex-1">
                <Badge tone="warning">So&apos;rov</Badge>
                <BookingDetails b={r} />
              </div>
              <RequestActions provider={provider} b={r} />
            </li>
          ))}
        </ul>
      )}

      <Modal open={Boolean(editor)} onClose={() => setEditor(null)} title={editor?.entry ? "Buyurtmani tahrirlash" : "Buyurtma yozish"}>
        {editor && <EntryForm key={editor.entry?.id ?? date} provider={provider} date={date} entry={editor.entry} busyCars={day.confirmed.flatMap((b) => b.cars.map((c) => c.id))} onDone={() => setEditor(null)} />}
      </Modal>
    </Card>
  );
}

// ============================================================ entry form
function EntryForm({ provider, date, entry, busyCars, onDone }: { provider: Provider; date: string; entry?: Booking; busyCars: string[]; onDone: () => void }) {
  const kortej = provider.category === "KORTEJ";
  const packages = usePackages(provider.id);
  const cars = useCars(provider.id, kortej);
  const create = useCreateEntry(provider.id);
  const update = useUpdateEntry(provider.id);
  const [eventType, setEventType] = useState<ServiceEventType>(entry?.event_type ?? (provider.category === "BIRTHDAY_DECOR" ? "BIRTHDAY" : "WEDDING"));
  const [packageId, setPackageId] = useState("");
  const [carIds, setCarIds] = useState<string[]>([]);
  const [startTime, setStartTime] = useState(entry ? hhmm(entry.start_time) : "");
  const [hours, setHours] = useState("");
  const [name, setName] = useState(entry?.contact_name || entry?.requester?.full_name || "");
  const [phone, setPhone] = useState(entry?.contact_phone || "");
  const [address, setAddress] = useState(entry?.address ?? "");
  const [note, setNote] = useState(entry?.provider_note ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const activePackages = (packages.data ?? []).filter((p) => p.is_active);
  const activeCars = (cars.data ?? []).filter((c) => c.is_active);
  const hourly = kortej || activePackages.find((p) => p.id === packageId)?.price_unit === "HOURLY";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    const handlers = {
      onSuccess: () => {
        toast.success(entry ? "Saqlandi" : "Buyurtma yozildi");
        onDone();
      },
      onError: (err: unknown) => {
        if (err instanceof ApiError) setErrors(err.fieldErrors);
        toast.error(apiMessage(err, "Saqlanmadi"));
      },
    };
    const common = {
      event_type: eventType,
      start_time: startTime || null,
      contact_name: name.trim(),
      contact_phone: phone,
      address: address.trim(),
      provider_note: note.trim(),
    };
    if (entry) return update.mutate({ id: entry.id, ...common }, handlers);
    if (!packageId && carIds.length === 0) {
      setErrors({ package: kortej ? "Paket yoki kamida bitta mashina tanlang" : "Paketni tanlang" });
      return;
    }
    create.mutate(
      { date, status: "CONFIRMED", package: packageId || null, cars: carIds, hours: hourly && hours ? Number(hours) : null, ...common },
      handlers,
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <p className="rounded-2xl bg-muted p-3 text-sm">
        <b>{formatEventDate(entry?.date ?? date)}</b>
        {entry?.package && ` · ${entry.package.name}`}
        {entry && entry.cars.length > 0 && ` · ${carsLine(entry.cars)}`}
        {entry?.quoted_price && ` · ${formatMoney(entry.quoted_price)}`}
      </p>
      {!entry && (
        <>
          <Field label="Paket" htmlFor="e-package" error={errors.package}>
            <Select id="e-package" value={packageId} onChange={(e) => setPackageId(e.target.value)}>
              <option value="">{kortej ? "Paketsiz (faqat mashinalar)" : "Tanlang"}</option>
              {activePackages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {formatMoney(p.price)}
                  {p.price_unit === "HOURLY" ? " / soat" : ""}
                </option>
              ))}
            </Select>
          </Field>
          {kortej && (
            <Field label="Mashinalar" htmlFor="e-cars" error={errors.cars} hint="Bir mashina kuniga bitta buyurtmaga chiqadi">
              <div id="e-cars" className="grid gap-2 sm:grid-cols-2">
                {activeCars.length === 0 && <p className="text-sm text-muted-foreground">Faol mashina yo&apos;q — Mashinalar bo&apos;limida qo&apos;shing.</p>}
                {activeCars.map((c) => {
                  const busy = busyCars.includes(c.id);
                  const on = carIds.includes(c.id);
                  return (
                    <label
                      key={c.id}
                      className={cn(
                        "flex cursor-pointer items-center gap-2 rounded-xl border p-2.5 text-sm",
                        on ? "border-brand bg-brand/5" : "border-border",
                        busy && "cursor-not-allowed opacity-50",
                      )}
                    >
                      <input
                        type="checkbox"
                        disabled={busy}
                        checked={on}
                        onChange={() => setCarIds((ids) => (on ? ids.filter((id) => id !== c.id) : [...ids, c.id]))}
                      />
                      <span className="min-w-0 flex-1 truncate">
                        <b>
                          {c.brand} {c.model}
                        </b>
                        {c.color && ` · ${c.color}`}
                        <span className="block text-xs text-muted-foreground">{busy ? "Bu kunda band" : `${formatMoney(c.hourly_price)} / soat`}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </Field>
          )}
        </>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Marosim turi" htmlFor="e-type" error={errors.event_type}>
          <Select id="e-type" value={eventType} onChange={(e) => setEventType(e.target.value as ServiceEventType)}>
            {Object.entries(EVENT_TYPE_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Boshlanish vaqti" htmlFor="e-time" error={errors.start_time}>
          <Input id="e-time" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
        </Field>
        {!entry && hourly && (
          <Field label="Soat" htmlFor="e-hours" error={errors.hours} hint="Bo'sh: eng kam soat">
            <Input id="e-hours" type="number" inputMode="numeric" min={1} max={24} value={hours} onChange={(e) => setHours(e.target.value)} />
          </Field>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Mijoz ismi" htmlFor="e-name" error={errors.contact_name}>
          <Input id="e-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Aliyevlar oilasi" maxLength={150} />
        </Field>
        <Field label="Telefon" htmlFor="e-phone" error={errors.contact_phone}>
          <PhoneInput id="e-phone" value={phone} onChange={setPhone} />
        </Field>
      </div>
      <Field label={kortej ? "Qayerdan olib ketiladi" : "Manzil"} htmlFor="e-address" error={errors.address}>
        <Input id="e-address" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={255} />
      </Field>
      <Field label="Ichki izoh (mijozga ko'rinmaydi)" htmlFor="e-note" error={errors.provider_note}>
        <Textarea id="e-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="Oldindan to'lov, marshrut, ranglar…" />
      </Field>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onDone}>
          Bekor qilish
        </Button>
        <Button type="submit" loading={create.isPending || update.isPending}>
          {entry ? "Saqlash" : "Yozish"}
        </Button>
      </div>
    </form>
  );
}
