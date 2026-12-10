"use client";

import {
  ArrowLeftIcon,
  CheckIcon,
  CopyIcon,
  EyeIcon,
  ImagePlusIcon,
  MailOpenIcon,
  PencilIcon,
  PlusIcon,
  SendIcon,
  Trash2Icon,
  UsersIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { PageTitle } from "@/components/shell";
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Modal, Select, Skeleton, Textarea, cn } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { formatDateTime, formatEventDate, formatPhone } from "@/lib/format";
import {
  ATTENDANCE,
  CARD_EVENT_TYPES,
  COUPLE_EVENTS,
  EMPTY_FORM,
  formFromCard,
  sameOriginPath,
  useCards,
  useDeleteCard,
  useDesigns,
  usePublishCard,
  useRsvps,
  useSaveCard,
  type CardDesign,
  type CardEventType,
  type CardForm,
  type InvitationCard,
} from "@/lib/invitation-cards";

const MAX_COVER_BYTES = 6 * 1024 * 1024;

export default function InvitationCardsPage() {
  const cards = useCards();
  const [editing, setEditing] = useState<InvitationCard | "new" | null>(null);
  const [answersOf, setAnswersOf] = useState<InvitationCard | null>(null);

  if (editing) {
    const card = editing === "new" ? null : (cards.data?.find((c) => c.id === editing.id) ?? editing);
    return <Editor card={card} onSaved={(c) => setEditing(c)} onClose={() => setEditing(null)} />;
  }

  return (
    <>
      <PageTitle
        title="Taklifnomalar"
        subtitle="Raqamli taklifnoma yarating, havolani mehmonlarga yuboring va javoblarini kuzating"
        actions={
          <Button onClick={() => setEditing("new")}>
            <PlusIcon /> Yangi taklifnoma
          </Button>
        }
      />
      {cards.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-64 rounded-3xl" />
          <Skeleton className="h-64 rounded-3xl" />
        </div>
      ) : cards.error ? (
        <Card>
          <ErrorState error={cards.error} onRetry={() => cards.refetch()} />
        </Card>
      ) : cards.data.length === 0 ? (
        <Card>
          <EmptyState
            title="Hali taklifnoma yo'q"
            description="Dizayn tanlang, ism va sanani yozing — bir daqiqada chiroyli taklifnoma tayyor bo'ladi. Mehmonlar havola orqali ochib, kelish-kelmasligini bildiradi."
            action={
              <Button onClick={() => setEditing("new")}>
                <PlusIcon /> Birinchi taklifnomani yaratish
              </Button>
            }
          />
        </Card>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cards.data.map((c) => (
            <CardTile key={c.id} card={c} onEdit={() => setEditing(c)} onAnswers={() => setAnswersOf(c)} />
          ))}
        </ul>
      )}
      <AnswersModal card={answersOf} onClose={() => setAnswersOf(null)} />
    </>
  );
}

// ------------------------------------------------------------------ list
function useDesignMap() {
  const designs = useDesigns();
  return useMemo(() => new Map((designs.data ?? []).map((d) => [d.code, d])), [designs.data]);
}

function Swatch({ design, className }: { design?: CardDesign; className?: string }) {
  const [bg, accent, third] = design?.colors ?? ["#f3eadc", "#6e2c32", "#c4a15a"];
  return (
    <div
      aria-hidden
      className={cn("relative overflow-hidden", className)}
      style={{ background: `radial-gradient(circle at 80% 20%, ${third}55, transparent 45%), ${bg}` }}
    >
      <div className="absolute inset-3 rounded-2xl border" style={{ borderColor: `${accent}55` }} />
      <div className="absolute inset-x-0 bottom-0 h-1.5" style={{ background: accent }} />
    </div>
  );
}

function copyLink(url: string) {
  navigator.clipboard.writeText(url).then(
    () => toast.success("Havola nusxalandi"),
    () => toast.error("Nusxalab bo'lmadi"),
  );
}

function CardTile({ card: c, onEdit, onAnswers }: { card: InvitationCard; onEdit: () => void; onAnswers: () => void }) {
  const designs = useDesignMap();
  const published = c.status === "PUBLISHED";
  const s = c.rsvp_summary;
  return (
    <li className="glass flex flex-col overflow-hidden rounded-3xl">
      <div className="relative h-36">
        {c.cover_url ? (
          // eslint-disable-next-line @next/next/no-img-element -- same-origin media, re-encoded server-side
          <img src={sameOriginPath(c.cover_url)} alt="" className="size-full object-cover" />
        ) : (
          <Swatch design={designs.get(c.design)} className="size-full" />
        )}
        <div className="absolute left-3 top-3">
          <Badge tone={published ? "success" : "neutral"}>{published ? "E'lon qilingan" : "Qoralama"}</Badge>
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div>
          <h2 className="truncate text-lg font-bold">{c.display_names}</h2>
          <p className="text-sm text-muted-foreground">
            {c.event_type_label} · {formatEventDate(c.event_date)}
            {c.event_time ? `, ${c.event_time.slice(0, 5)}` : ""}
          </p>
          <p className="text-xs text-muted-foreground">Dizayn: {c.design_name}</p>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <Stat value={s.yes} label="Keladi" />
          <Stat value={s.guests} label="Mehmon" />
          <Stat value={c.view_count} label="Ko'rildi" />
        </div>
        <div className="mt-auto flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={onEdit}>
            <PencilIcon /> Tahrirlash
          </Button>
          <Button size="sm" variant="outline" onClick={onAnswers}>
            <UsersIcon /> Javoblar
          </Button>
          {published && (
            <Button size="sm" variant="ghost" onClick={() => copyLink(c.public_url)} aria-label="Havolani nusxalash">
              <CopyIcon /> Havola
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="rounded-2xl bg-muted/60 px-2 py-2">
      <div className="text-lg font-extrabold tabular-nums">{value}</div>
      <div className="text-[11px] font-semibold text-muted-foreground">{label}</div>
    </div>
  );
}

// --------------------------------------------------------------- answers
function AnswersModal({ card, onClose }: { card: InvitationCard | null; onClose: () => void }) {
  const rsvps = useRsvps(card?.id ?? null);
  const s = card?.rsvp_summary;
  return (
    <Modal open={Boolean(card)} onClose={onClose} title={card ? `Javoblar — ${card.display_names}` : "Javoblar"}>
      {s && (
        <div className="mb-4 grid grid-cols-4 gap-2 text-center">
          <Stat value={s.yes} label="Keladi" />
          <Stat value={s.maybe} label="Aniq emas" />
          <Stat value={s.no} label="Kelmaydi" />
          <Stat value={s.guests} label="Mehmon" />
        </div>
      )}
      {rsvps.isPending ? (
        <Skeleton className="h-32" />
      ) : rsvps.error ? (
        <ErrorState error={rsvps.error} onRetry={() => rsvps.refetch()} />
      ) : rsvps.data.length === 0 ? (
        <EmptyState
          title="Hali javob yo'q"
          description={
            card?.status === "PUBLISHED"
              ? "Havolani mehmonlarga yuboring — ular taklifnomani ochib javob berishadi."
              : "Avval taklifnomani e'lon qiling, keyin havolani mehmonlarga yuboring."
          }
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {rsvps.data.map((r) => (
            <li key={r.id} className="rounded-2xl border border-border/60 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold">{r.guest_name}</span>
                <Badge tone={ATTENDANCE[r.attendance].tone}>
                  {ATTENDANCE[r.attendance].label}
                  {r.attendance !== "NO" && r.guests_count > 1 ? ` · ${r.guests_count} kishi` : ""}
                </Badge>
              </div>
              {r.phone_number && (
                <a href={`tel:${r.phone_number}`} className="text-sm text-muted-foreground hover:underline">
                  {formatPhone(r.phone_number)}
                </a>
              )}
              {r.note && <p className="mt-1 text-sm">&ldquo;{r.note}&rdquo;</p>}
              <p className="mt-1 text-xs text-muted-foreground">{formatDateTime(r.created_at)}</p>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------- editor
function Editor({
  card,
  onSaved,
  onClose,
}: {
  card: InvitationCard | null;
  onSaved: (card: InvitationCard) => void;
  onClose: () => void;
}) {
  const designs = useDesigns();
  const save = useSaveCard();
  const publish = usePublishCard();
  const remove = useDeleteCard();
  const [form, setForm] = useState<CardForm>(() => (card ? formFromCard(card) : EMPTY_FORM));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [cover, setCover] = useState<File | null>(null);
  const [removeCover, setRemoveCover] = useState(false);
  const [previewKey, setPreviewKey] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const coverPreview = useMemo(() => (cover ? URL.createObjectURL(cover) : null), [cover]);
  useEffect(() => () => void (coverPreview && URL.revokeObjectURL(coverPreview)), [coverPreview]);

  const couple = COUPLE_EVENTS.has(form.event_type);
  const set = <K extends keyof CardForm>(key: K, value: CardForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: "" }));
  };
  const text = (key: keyof CardForm) => ({
    id: `f-${key}`,
    value: form[key] as string,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(key, e.target.value as never),
    "aria-invalid": Boolean(errors[key]) || undefined,
  });

  const onPickCover = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_COVER_BYTES) return toast.error("Rasm hajmi 6 MB dan oshmasin");
    setCover(file);
    setRemoveCover(false);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (couple) {
      if (!form.groom_name.trim()) local.groom_name = "Kuyov ismini kiriting";
      if (!form.bride_name.trim()) local.bride_name = "Kelin ismini kiriting";
    } else if (!form.celebrant_name.trim()) local.celebrant_name = "Ismni kiriting";
    if (!form.event_date) local.event_date = "Sanani tanlang";
    if (Object.keys(local).length) return setErrors(local);

    save.mutate(
      { id: card?.id, form, cover, removeCover },
      {
        onSuccess: (saved) => {
          toast.success(card ? "Saqlandi" : "Taklifnoma yaratildi");
          setCover(null);
          setRemoveCover(false);
          setPreviewKey((k) => k + 1);
          onSaved(saved);
        },
        onError: (err) => {
          if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
          toast.error(err instanceof ApiError ? err.message : "Saqlab bo'lmadi");
        },
      },
    );
  };

  const togglePublish = () => {
    if (!card) return;
    const next = card.status !== "PUBLISHED";
    publish.mutate(
      { id: card.id, publish: next },
      {
        onSuccess: (c) => {
          toast.success(next ? "E'lon qilindi — havolani mehmonlarga yuboring" : "Qoralamaga qaytarildi");
          onSaved(c);
        },
        onError: (err) => toast.error(err instanceof ApiError ? err.message : "Bajarilmadi"),
      },
    );
  };

  const onDelete = () => {
    if (!card || !window.confirm("Taklifnoma va unga kelgan barcha javoblar o'chiriladi. Davom etasizmi?")) return;
    remove.mutate(card.id, {
      onSuccess: () => {
        toast.success("O'chirildi");
        onClose();
      },
      onError: (err) => toast.error(err instanceof ApiError ? err.message : "O'chirib bo'lmadi"),
    });
  };

  const currentCover = coverPreview ?? (removeCover ? null : sameOriginPath(card?.cover_url));
  const published = card?.status === "PUBLISHED";

  return (
    <>
      <PageTitle
        title={card ? card.display_names : "Yangi taklifnoma"}
        subtitle={card ? (published ? "E'lon qilingan — mehmonlar havola orqali ochadi" : "Qoralama — faqat siz ko'rasiz") : "Dizayn va ma'lumotlarni kiriting"}
        actions={
          <Button variant="outline" onClick={onClose}>
            <ArrowLeftIcon /> Ro&apos;yxatga qaytish
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
          <Card className="flex flex-col gap-4">
            <h2 className="text-base font-bold">Dizayn</h2>
            {designs.isPending ? (
              <Skeleton className="h-28" />
            ) : (
              <div role="radiogroup" aria-label="Dizayn" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {(designs.data ?? []).map((d) => {
                  const on = form.design === d.code;
                  return (
                    <button
                      key={d.code}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => set("design", d.code)}
                      className={cn(
                        "group overflow-hidden rounded-2xl border text-left transition",
                        on ? "border-brand ring-4 ring-brand/20" : "border-border/60 hover:border-brand/40",
                      )}
                    >
                      <Swatch design={d} className="h-16" />
                      <div className="flex items-center justify-between gap-1 p-2.5">
                        <span className="text-[13px] font-bold">{d.name}</span>
                        {on && <CheckIcon className="size-4 text-brand" aria-hidden />}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </Card>

          <Card className="grid gap-4 sm:grid-cols-2">
            <h2 className="text-base font-bold sm:col-span-2">Marosim</h2>
            <Field label="Marosim turi" htmlFor="f-event_type">
              <Select id="f-event_type" value={form.event_type} onChange={(e) => set("event_type", e.target.value as CardEventType)}>
                {Object.entries(CARD_EVENT_TYPES).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            {couple ? (
              <>
                <div className="hidden sm:block" />
                <Field label="Kuyov ismi" htmlFor="f-groom_name" error={errors.groom_name}>
                  <Input {...text("groom_name")} maxLength={60} placeholder="Jasur" />
                </Field>
                <Field label="Kelin ismi" htmlFor="f-bride_name" error={errors.bride_name}>
                  <Input {...text("bride_name")} maxLength={60} placeholder="Malika" />
                </Field>
              </>
            ) : (
              <Field label="Kimning tantanasi" htmlFor="f-celebrant_name" error={errors.celebrant_name} hint="Masalan: Muhammadali yoki Karimovlar oilasi">
                <Input {...text("celebrant_name")} maxLength={60} />
              </Field>
            )}
            <Field label="Sana" htmlFor="f-event_date" error={errors.event_date}>
              <Input type="date" {...text("event_date")} />
            </Field>
            <Field label="Vaqt" htmlFor="f-event_time" error={errors.event_time}>
              <Input type="time" {...text("event_time")} />
            </Field>
            <Field label="To'yxona / joy nomi" htmlFor="f-venue_name" error={errors.venue_name}>
              <Input {...text("venue_name")} maxLength={160} placeholder="Navro'z to'yxonasi" />
            </Field>
            <Field label="Manzil" htmlFor="f-venue_address" error={errors.venue_address}>
              <Input {...text("venue_address")} maxLength={255} placeholder="Toshkent, Chilonzor tumani" />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Xarita havolasi (ixtiyoriy)" htmlFor="f-map_url" error={errors.map_url} hint="Google yoki Yandex xaritadan nusxalang. Bo'sh qolsa, manzil bo'yicha qidiriladi.">
                <Input {...text("map_url")} type="url" inputMode="url" placeholder="https://maps.app.goo.gl/..." />
              </Field>
            </div>
          </Card>

          <Card className="flex flex-col gap-4">
            <h2 className="text-base font-bold">Matn va surat</h2>
            <Field label="Taklif matni (ixtiyoriy)" htmlFor="f-message" error={errors.message} hint="Bo'sh qoldirsangiz, chiroyli standart matn qo'yiladi.">
              <Textarea {...text("message")} maxLength={1500} rows={4} />
            </Field>
            <Field label="Imzo (ixtiyoriy)" htmlFor="f-hosts" error={errors.hosts}>
              <Input {...text("hosts")} maxLength={160} placeholder="Hurmat bilan, Karimovlar oilasi" />
            </Field>
            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-semibold text-foreground/85">Muqova surati (ixtiyoriy)</span>
              <div className="flex flex-wrap items-center gap-3">
                {currentCover ? (
                  // eslint-disable-next-line @next/next/no-img-element -- local preview or same-origin media
                  <img src={currentCover} alt="" className="h-20 w-32 rounded-xl object-cover" />
                ) : (
                  <div className="flex h-20 w-32 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                    <ImagePlusIcon className="size-6" aria-hidden />
                  </div>
                )}
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => onPickCover(e.target.files?.[0])} />
                <Button type="button" size="sm" variant="outline" onClick={() => fileRef.current?.click()}>
                  <ImagePlusIcon /> {currentCover ? "Almashtirish" : "Surat tanlash"}
                </Button>
                {currentCover && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setCover(null);
                      setRemoveCover(Boolean(card?.cover_url));
                      if (fileRef.current) fileRef.current.value = "";
                    }}
                  >
                    <Trash2Icon /> Olib tashlash
                  </Button>
                )}
              </div>
              {errors.cover_image && <p className="text-xs font-medium text-danger">{errors.cover_image}</p>}
            </div>
            <label className="flex items-center gap-3 text-sm">
              <input type="checkbox" className="size-4 accent-rose-600" checked={form.show_countdown} onChange={(e) => set("show_countdown", e.target.checked)} />
              Tantanagacha qolgan vaqtni ko&apos;rsatish
            </label>
            <label className="flex items-center gap-3 text-sm">
              <input type="checkbox" className="size-4 accent-rose-600" checked={form.rsvp_enabled} onChange={(e) => set("rsvp_enabled", e.target.checked)} />
              Mehmonlar javob yubora olsin (keladi / kelmaydi)
            </label>
          </Card>

          <div className="flex flex-wrap gap-3">
            <Button type="submit" size="lg" loading={save.isPending}>
              {card ? "Saqlash" : "Yaratish"}
            </Button>
            {card && (
              <Button type="button" size="lg" variant={published ? "outline" : "primary"} onClick={togglePublish} loading={publish.isPending}>
                {published ? (
                  "E'londan olish"
                ) : (
                  <>
                    <SendIcon /> E&apos;lon qilish
                  </>
                )}
              </Button>
            )}
            {card && (
              <Button type="button" size="lg" variant="danger" onClick={onDelete} loading={remove.isPending} className="sm:ml-auto">
                <Trash2Icon /> O&apos;chirish
              </Button>
            )}
          </div>
        </form>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-6 lg:self-start">
          {card ? (
            <>
              <Card className="flex flex-col gap-3 p-4 sm:p-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold">Ko&apos;rinishi</h2>
                  <a href={sameOriginPath(card.preview_url)} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline">
                    <EyeIcon className="size-3.5" aria-hidden /> To&apos;liq ochish
                  </a>
                </div>
                <div className="overflow-hidden rounded-2xl border border-border/60 bg-white">
                  <iframe
                    key={previewKey}
                    title="Taklifnoma ko'rinishi"
                    src={sameOriginPath(card.preview_url)}
                    className="h-[560px] w-full"
                    sandbox="allow-scripts allow-same-origin allow-popups"
                  />
                </div>
                <p className="text-xs text-muted-foreground">O&apos;zgarishlar &laquo;Saqlash&raquo;dan keyin ko&apos;rinadi.</p>
              </Card>
              {published && (
                <Card className="flex flex-col gap-3 p-4 sm:p-4">
                  <h2 className="flex items-center gap-2 text-sm font-bold">
                    <MailOpenIcon className="size-4 text-brand" aria-hidden /> Mehmonlarga havola
                  </h2>
                  <code className="break-all rounded-xl bg-muted px-3 py-2 text-xs">{card.public_url}</code>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => copyLink(card.public_url)}>
                      <CopyIcon /> Nusxalash
                    </Button>
                    <a
                      className="glass inline-flex h-9 items-center gap-1.5 rounded-2xl px-3.5 text-[13px] font-semibold"
                      href={`https://t.me/share/url?url=${encodeURIComponent(card.public_url)}&text=${encodeURIComponent(`${card.display_names}: taklifnoma`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <SendIcon className="size-4" aria-hidden /> Telegram
                    </a>
                  </div>
                </Card>
              )}
            </>
          ) : (
            <Card className="p-5 text-sm text-muted-foreground">
              Saqlagandan so&apos;ng shu yerda taklifnomaning jonli ko&apos;rinishi chiqadi. Keyin uni e&apos;lon qilib, havolani mehmonlarga
              yuborasiz.
            </Card>
          )}
        </aside>
      </div>
    </>
  );
}
