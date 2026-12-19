"use client";

import { CalculatorIcon, PencilIcon, PlusIcon, TagIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Badge, Button, Card, cn, EmptyState, ErrorState, Field, Input, Modal, Select, Skeleton } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { formatEventDate, formatMoney } from "@/lib/format";
import {
  type DiscountKind,
  type PricingRule,
  type PricingRuleType,
  type PricingRuleWrite,
  RULE_TYPES,
  useDeleteRule,
  useHallSessions,
  usePricingRules,
  useQuote,
  useSaveRule,
  WEEKDAYS,
} from "@/lib/pricing";
import type { Venue } from "@/lib/types";
import { can } from "@/lib/venues";

const digits = (s: string) => s.replace(/\D/g, "");
const spaced = (s: string) => s.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const errorText = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);
const DATED: PricingRuleType[] = ["SPECIAL_DATE", "HOLIDAY", "SEASONAL", "DISCOUNT"];
const NEEDS_END: PricingRuleType[] = ["HOLIDAY", "SEASONAL"];
const NEEDS_WEEKDAYS: PricingRuleType[] = ["WEEKEND", "WEEKDAY"];

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function ruleAmount(rule: Pick<PricingRule, "rule_type" | "amount" | "discount_kind">) {
  if (rule.rule_type !== "DISCOUNT") return formatMoney(rule.amount);
  return rule.discount_kind === "PERCENT" ? `−${Number(rule.amount)}%` : `−${formatMoney(rule.amount)}`;
}

function ruleWhen(rule: PricingRule) {
  const parts: string[] = [];
  if (rule.start_date) {
    const end = rule.end_date && rule.end_date !== rule.start_date ? ` – ${formatEventDate(rule.end_date)}` : "";
    parts.push(`${formatEventDate(rule.start_date)}${end}`);
  }
  if (rule.weekdays.length) parts.push(rule.weekdays.map((d) => WEEKDAYS[d]).join(", "));
  return parts.join(" · ") || "Har kuni";
}

// ------------------------------------------------------------------ form
function RuleForm({ venue, rule, onDone }: { venue: Venue; rule?: PricingRule; onDone: () => void }) {
  const save = useSaveRule(venue.id);
  const [v, setV] = useState({
    name: rule?.name ?? "",
    rule_type: (rule?.rule_type ?? "WEEKEND") as PricingRuleType,
    hall: rule?.hall ?? "",
    session: rule?.session ?? "",
    start_date: rule?.start_date ?? "",
    end_date: rule?.end_date ?? "",
    weekdays: rule?.weekdays ?? (rule ? [] : [5, 6]),
    amount: rule ? String(Math.round(Number(rule.amount))) : "",
    discount_kind: (rule?.discount_kind || "PERCENT") as DiscountKind,
    priority: String(rule?.priority ?? 0),
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const sessions = useHallSessions(venue.id, v.hall || null);
  const set = <K extends keyof typeof v>(key: K, value: (typeof v)[K]) => setV((s) => ({ ...s, [key]: value }));
  const isDiscount = v.rule_type === "DISCOUNT";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!v.name.trim()) local.name = "Nomini kiriting";
    if (!digits(v.amount)) local.amount = isDiscount ? "Chegirma miqdorini kiriting" : "Narxni kiriting";
    if (NEEDS_WEEKDAYS.includes(v.rule_type) && !v.weekdays.length) local.weekdays = "Kamida bitta kunni tanlang";
    if (["SPECIAL_DATE", ...NEEDS_END].includes(v.rule_type) && !v.start_date) local.start_date = "Sanani tanlang";
    if (NEEDS_END.includes(v.rule_type) && !v.end_date) local.end_date = "Tugash sanasini tanlang";
    setErrors(local);
    if (Object.keys(local).length) return;
    const dated = DATED.includes(v.rule_type);
    const body: PricingRuleWrite & { id?: string } = {
      id: rule?.id,
      name: v.name.trim(),
      rule_type: v.rule_type,
      hall: v.hall || null,
      session: v.hall && v.session ? v.session : null,
      start_date: dated && v.start_date ? v.start_date : null,
      end_date: dated && v.end_date ? v.end_date : null,
      weekdays: v.weekdays,
      amount: digits(v.amount),
      discount_kind: isDiscount ? v.discount_kind : "",
      priority: Number(v.priority) || 0,
    };
    save.mutate(body, {
      onSuccess: () => {
        toast.success(rule ? "Qoida saqlandi" : "Qoida qo'shildi");
        onDone();
      },
      onError: (err) => {
        if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
        else toast.error(errorText(err, "Saqlab bo'lmadi"));
      },
    });
  };

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={submit}>
      <Field label="Turi" htmlFor="rule_type" hint={RULE_TYPES[v.rule_type].hint} error={errors.rule_type}>
        <Select id="rule_type" value={v.rule_type} onChange={(e) => set("rule_type", e.target.value as PricingRuleType)}>
          {(Object.keys(RULE_TYPES) as PricingRuleType[]).map((t) => (
            <option key={t} value={t}>
              {RULE_TYPES[t].label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Nomi" htmlFor="rule_name" error={errors.name}>
        <Input id="rule_name" value={v.name} maxLength={100} placeholder="Masalan: Kuzgi mavsum" onChange={(e) => set("name", e.target.value)} />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Zal" htmlFor="rule_hall" error={errors.hall}>
          <Select id="rule_hall" value={v.hall} onChange={(e) => setV((s) => ({ ...s, hall: e.target.value, session: "" }))}>
            <option value="">Barcha zallar</option>
            {venue.halls.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Smena" htmlFor="rule_session" error={errors.session}>
          <Select id="rule_session" value={v.session} disabled={!v.hall} onChange={(e) => set("session", e.target.value)}>
            <option value="">Barcha smenalar</option>
            {(sessions.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.starts_at.slice(0, 5)}–{s.ends_at.slice(0, 5)})
              </option>
            ))}
          </Select>
        </Field>
      </div>

      {DATED.includes(v.rule_type) && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={v.rule_type === "DISCOUNT" ? "Boshlanishi (ixtiyoriy)" : "Boshlanishi"} htmlFor="rule_start" error={errors.start_date}>
            <Input id="rule_start" type="date" value={v.start_date} onChange={(e) => set("start_date", e.target.value)} />
          </Field>
          <Field
            label={NEEDS_END.includes(v.rule_type) ? "Tugashi" : "Tugashi (ixtiyoriy)"}
            htmlFor="rule_end"
            error={errors.end_date}
            hint={v.rule_type === "SPECIAL_DATE" ? "Bo'sh bo'lsa — faqat bitta kun" : undefined}
          >
            <Input id="rule_end" type="date" value={v.end_date} min={v.start_date || undefined} onChange={(e) => set("end_date", e.target.value)} />
          </Field>
        </div>
      )}

      <Field
        label={NEEDS_WEEKDAYS.includes(v.rule_type) ? "Hafta kunlari" : "Hafta kunlari (ixtiyoriy)"}
        htmlFor="rule_wd_0"
        error={errors.weekdays}
      >
        <div className="flex flex-wrap gap-1.5">
          {WEEKDAYS.map((label, i) => {
            const on = v.weekdays.includes(i);
            return (
              <button
                key={label}
                id={`rule_wd_${i}`}
                type="button"
                aria-pressed={on}
                onClick={() => set("weekdays", on ? v.weekdays.filter((d) => d !== i) : [...v.weekdays, i].sort())}
                className={cn(
                  "h-9 w-11 rounded-xl border text-sm font-semibold transition-colors",
                  on ? "border-transparent brand-gradient text-white" : "border-glass-border bg-muted/40 text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      </Field>

      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_140px]">
        {isDiscount ? (
          <div className="grid grid-cols-[120px_minmax(0,1fr)] gap-3">
            <Field label="Chegirma" htmlFor="rule_kind">
              <Select id="rule_kind" value={v.discount_kind} onChange={(e) => set("discount_kind", e.target.value as DiscountKind)}>
                <option value="PERCENT">Foiz</option>
                <option value="AMOUNT">Summa</option>
              </Select>
            </Field>
            <Field label={v.discount_kind === "PERCENT" ? "Foiz (%)" : "Summa (so'm)"} htmlFor="rule_amount" error={errors.amount ?? errors.discount_kind}>
              <Input id="rule_amount" inputMode="numeric" className="tabular-nums" value={spaced(v.amount)} onChange={(e) => set("amount", digits(e.target.value))} />
            </Field>
          </div>
        ) : (
          <Field
            label="Narx (so'm)"
            htmlFor="rule_amount"
            error={errors.amount}
            hint="Kishi boshiga narxli zallarda — bir mehmon narxi; qat'iy narxli zallarda — butun zal narxi"
          >
            <Input id="rule_amount" inputMode="numeric" className="tabular-nums" value={spaced(v.amount)} onChange={(e) => set("amount", digits(e.target.value))} />
          </Field>
        )}
        <Field label="Ustuvorlik" htmlFor="rule_priority" hint="Bir xil turdagi qoidalardan kattasi yutadi" error={errors.priority}>
          <Input id="rule_priority" type="number" min={-100} max={100} value={v.priority} onChange={(e) => set("priority", e.target.value)} />
        </Field>
      </div>

      <Button type="submit" loading={save.isPending}>
        {rule ? "Saqlash" : "Qo'shish"}
      </Button>
    </form>
  );
}

// ------------------------------------------------------------- calculator
function QuotePreview({ venue }: { venue: Venue }) {
  const [hall, setHall] = useState(venue.halls[0]?.id ?? "");
  const [session, setSession] = useState("");
  const [date, setDate] = useState(todayIso());
  const [guests, setGuests] = useState("");
  const perGuest = venue.halls.find((h) => h.id === hall)?.pricing_mode === "PER_GUEST";
  const sessions = useHallSessions(venue.id, hall || null);
  const quote = useQuote(
    venue.id,
    hall && date ? { hall, session: session || undefined, date, guests: perGuest && Number(guests) ? Number(guests) : undefined } : null,
  );

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-glass-border bg-muted/40 p-4">
      <p className="flex items-center gap-2 text-sm font-bold">
        <CalculatorIcon className="size-4" aria-hidden /> Narxni tekshirish
      </p>
      <div className={cn("grid gap-3", perGuest ? "sm:grid-cols-4" : "sm:grid-cols-3")}>
        <Field label="Zal" htmlFor="q_hall">
          <Select id="q_hall" value={hall} onChange={(e) => (setHall(e.target.value), setSession(""))}>
            {venue.halls.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Smena" htmlFor="q_session">
          <Select id="q_session" value={session} onChange={(e) => setSession(e.target.value)}>
            <option value="">Smenasiz (zal narxi)</option>
            {(sessions.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Sana" htmlFor="q_date">
          <Input id="q_date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        {perGuest && (
          <Field label="Mehmonlar" htmlFor="q_guests">
            <Input id="q_guests" inputMode="numeric" className="tabular-nums" value={guests} onChange={(e) => setGuests(e.target.value.replace(/\D/g, ""))} />
          </Field>
        )}
      </div>
      {quote.isPending && quote.fetchStatus !== "idle" ? (
        <Skeleton className="h-10" />
      ) : quote.error ? (
        <p className="text-sm text-danger">{errorText(quote.error, "Hisoblab bo'lmadi")}</p>
      ) : quote.data ? (
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-2xl font-extrabold tabular-nums">{formatMoney(quote.data.price)}</span>
          {quote.data.price !== quote.data.base_price && (
            <span className="text-sm text-muted-foreground line-through tabular-nums">{formatMoney(quote.data.base_price)}</span>
          )}
          <span className="text-xs text-muted-foreground">
            {quote.data.rules.length ? `Qo'llandi: ${quote.data.rules.map((r) => r.name).join(" + ")}` : "Qoida qo'llanmadi — asosiy narx"}
          </span>
          {quote.data.price_per_guest && (
            <span className="w-full text-xs text-muted-foreground tabular-nums">
              {formatMoney(quote.data.price_per_guest)} × {quote.data.billable_guests} kishi
            </span>
          )}
        </div>
      ) : null}
    </div>
  );
}

// ------------------------------------------------------------------- tab
export function PricingTab({ venue }: { venue: Venue }) {
  const manage = can(venue, "MANAGE_PRICING");
  const { data, error, isPending, refetch } = usePricingRules(venue.id);
  const save = useSaveRule(venue.id);
  const remove = useDeleteRule(venue.id);
  const [editing, setEditing] = useState<PricingRule | "new" | null>(null);
  const hallName = (id: string | null) => (id ? (venue.halls.find((h) => h.id === id)?.name ?? "Zal") : "Barcha zallar");

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Narxlar</h2>
          <p className="text-sm text-muted-foreground">
            Asosiy narx zal (yoki to&apos;yxona) narxidan olinadi. Qoidalar uni sanaga qarab o&apos;zgartiradi: maxsus sana &gt; bayram &gt; mavsum &gt; hafta
            kunlari, chegirma oxirida ayiriladi. Yuborilgan bron narxi keyin o&apos;zgarmaydi.
          </p>
        </div>
        {manage && (
          <Button size="sm" onClick={() => setEditing("new")}>
            <PlusIcon /> Qoida
          </Button>
        )}
      </div>

      {venue.halls.length > 0 && <QuotePreview venue={venue} />}

      {isPending ? (
        <Skeleton className="h-24" />
      ) : error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : data.length === 0 ? (
        <EmptyState title="Narx qoidasi yo'q" description="Hozir har kuni asosiy narx ishlatiladi." />
      ) : (
        <ul className="flex flex-col">
          {data.map((r) => (
            <li key={r.id} className={cn("flex flex-wrap items-center gap-3 border-t border-border/70 py-3 first:border-t-0", !r.is_active && "opacity-60")}>
              <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-cyan-500 text-white">
                <TagIcon className="size-4" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  <span className="truncate">{r.name}</span>
                  <Badge tone={r.rule_type === "DISCOUNT" ? "success" : "brand"}>{RULE_TYPES[r.rule_type].label}</Badge>
                  {!r.is_active && <Badge>Nofaol</Badge>}
                </p>
                <p className="text-xs text-muted-foreground">
                  {ruleWhen(r)} · {hallName(r.hall)}
                  {r.session ? " · bitta smena" : ""}
                  {r.priority ? ` · ustuvorlik ${r.priority}` : ""}
                </p>
              </div>
              <span className="font-bold tabular-nums">{ruleAmount(r)}</span>
              {manage && (
                <div className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={save.isPending && save.variables?.id === r.id}
                    onClick={() => save.mutate({ id: r.id, is_active: !r.is_active }, { onError: (e) => toast.error(errorText(e, "O'zgartirib bo'lmadi")) })}
                  >
                    {r.is_active ? "O'chirish" : "Yoqish"}
                  </Button>
                  <Button size="sm" variant="ghost" aria-label="Tahrirlash" onClick={() => setEditing(r)}>
                    <PencilIcon />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Butunlay o'chirish"
                    loading={remove.isPending && remove.variables === r.id}
                    onClick={() => {
                      if (window.confirm(`"${r.name}" qoidasini butunlay o'chirasizmi?`))
                        remove.mutate(r.id, { onSuccess: () => toast.success("O'chirildi"), onError: (e) => toast.error(errorText(e, "O'chirib bo'lmadi")) });
                    }}
                  >
                    <Trash2Icon />
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {!manage && <p className="text-xs text-muted-foreground">Narxlarni faqat egasi yoki menejer o&apos;zgartiradi.</p>}

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? "Yangi narx qoidasi" : "Qoidani tahrirlash"}>
        {editing !== null && <RuleForm venue={venue} rule={editing === "new" ? undefined : editing} onDone={() => setEditing(null)} />}
      </Modal>
    </Card>
  );
}
