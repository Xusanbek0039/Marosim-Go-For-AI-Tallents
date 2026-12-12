"use client";

import {
  CakeIcon,
  CarFrontIcon,
  HomeIcon,
  ImagePlusIcon,
  Loader2Icon,
  MapPinIcon,
  MoreHorizontalIcon,
  PackageIcon,
  PencilIcon,
  PhoneIcon,
  PlusIcon,
  PowerIcon,
  Trash2Icon,
  UsersIcon,
  XIcon,
  type LucideIcon,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { CardsSkeleton, EmptyState, ErrorState, GlassCard, PageHeader, Pagination, StatusBadge } from "@/components/common";
import { ListToolbar } from "@/components/common/list-toolbar";
import { RequirePermission } from "@/components/layout/require-permission";
import { ConfirmDialog } from "@/components/motion/confirm-dialog";
import { MotionDrawer } from "@/components/motion/motion-dialog";
import { PageTransition } from "@/components/motion/page-transition";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useCan } from "@/features/auth/hooks";
import {
  CATEGORY_LABELS,
  MEMBER_ROLE_LABELS,
  servicesResource,
  useCars,
  useDeleteImage,
  useItemWrite,
  usePackages,
  useUploadImage,
} from "@/features/services/api";
import { ServiceFormDialog } from "@/features/services/service-form-dialog";
import { ServiceSchedule } from "@/features/services/service-schedule";
import { STATUS_FILTER, useListState } from "@/features/use-list-state";
import { formatMoney, MAX_GALLERY_IMAGES, MAX_IMAGE_BYTES, PUBLICATION, REGION_LABELS } from "@/features/venues/api";
import { ApiError } from "@/lib/api/client";
import type { AdminServiceProvider, PublicationStatus, ServiceCategory, VenueRegion } from "@/lib/api/types";
import { avatarGradient, formatDate, formatPhone } from "@/lib/format";
import { cn } from "@/lib/utils";
import { listContainer, stagger } from "@/motion/tokens";

const CATEGORY_ICON: Record<ServiceCategory, LucideIcon> = { KORTEJ: CarFrontIcon, HOME_DECOR: HomeIcon, BIRTHDAY_DECOR: CakeIcon };

const ORDERING = [
  { value: "-created_at", label: "Eng yangilari" },
  { value: "name", label: "Nomi (A–Z)" },
  { value: "base_price", label: "Arzonroq" },
];
const FILTERS = [
  STATUS_FILTER,
  { key: "category", label: "Yo'nalish", options: (Object.keys(CATEGORY_LABELS) as ServiceCategory[]).map((k) => ({ value: k, label: CATEGORY_LABELS[k] })) },
  {
    key: "publication_status",
    label: "Ommaga chiqish",
    options: (Object.keys(PUBLICATION) as PublicationStatus[]).map((k) => ({ value: k, label: PUBLICATION[k].label })),
  },
  { key: "region", label: "Hudud", options: (Object.keys(REGION_LABELS) as VenueRegion[]).map((k) => ({ value: k, label: REGION_LABELS[k] })) },
];

const errorText = (e: unknown, fallback: string) => (e instanceof ApiError ? (e.fieldErrors.image ?? e.fieldErrors.name ?? e.message) : fallback);
const digits = (v: string) => v.replace(/\D/g, "");

function PublicationBadge({ status }: { status: PublicationStatus }) {
  return <span className={cn("inline-flex h-6 items-center rounded-full px-2.5 text-xs font-bold", PUBLICATION[status].className)}>{PUBLICATION[status].label}</span>;
}

function Cover({ provider, className }: { provider: AdminServiceProvider; className?: string }) {
  const src = provider.cover_image ?? provider.images[0]?.image;
  const Icon = CATEGORY_ICON[provider.category];
  return (
    <div className={cn("relative overflow-hidden bg-gradient-to-br", avatarGradient(provider.id), className)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- backend media, re-encoded server-side
        <img src={src} alt="" className="size-full object-cover" />
      ) : (
        <div className="flex size-full items-center justify-center text-white/85">
          <Icon className="size-9" aria-hidden />
        </div>
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/45 to-transparent" aria-hidden />
    </div>
  );
}

// ------------------------------------------------------------------ gallery
function Gallery({ provider, editable }: { provider: AdminServiceProvider; editable: boolean }) {
  const upload = useUploadImage(provider.id);
  const remove = useDeleteImage(provider.id);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const left = MAX_GALLERY_IMAGES - provider.images.length;

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    const list = Array.from(files);
    const tooBig = list.filter((f) => f.size > MAX_IMAGE_BYTES);
    if (tooBig.length) toast.error(`${tooBig.length} ta rasm 5 MB dan katta, o'tkazib yuborildi`);
    const ok = list.filter((f) => f.size <= MAX_IMAGE_BYTES).slice(0, left);
    setBusy(true);
    let done = 0;
    for (const file of ok) {
      try {
        await upload.mutateAsync(file);
        done += 1;
      } catch (e) {
        toast.error(`${file.name}: ${errorText(e, "yuklanmadi")}`);
      }
    }
    setBusy(false);
    if (done) toast.success(`${done} ta rasm yuklandi`);
  };

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-bold">
          Galereya <span className="font-medium text-muted-foreground tabular-nums">{provider.images.length}/{MAX_GALLERY_IMAGES}</span>
        </h4>
        {editable && left > 0 && (
          <>
            <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={(e) => (add(e.target.files), (e.target.value = ""))} />
            <Button size="sm" variant="outline" onClick={() => input.current?.click()} disabled={busy}>
              {busy ? <Loader2Icon className="animate-spin" /> : <ImagePlusIcon />} Rasm qo&apos;shish
            </Button>
          </>
        )}
      </div>
      {provider.images.length === 0 ? (
        <p className="rounded-2xl bg-muted/50 p-4 text-center text-sm text-muted-foreground">Rasm yo&apos;q. JPG, PNG yoki WEBP, har biri 5 MB gacha.</p>
      ) : (
        <ul className="grid grid-cols-3 gap-2">
          <AnimatePresence initial={false}>
            {provider.images.map((img) => (
              <motion.li key={img.id} layout initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} className="group relative aspect-square overflow-hidden rounded-xl">
                {/* eslint-disable-next-line @next/next/no-img-element -- backend media */}
                <img src={img.image} alt="" className="size-full object-cover" />
                {editable && (
                  <button
                    type="button"
                    aria-label="Rasmni o'chirish"
                    onClick={() => remove.mutate(img.id, { onError: (e) => toast.error(errorText(e, "O'chirilmadi")) })}
                    className="absolute top-1.5 right-1.5 inline-flex size-7 items-center justify-center rounded-full bg-slate-950/70 text-white opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100"
                  >
                    <XIcon className="size-4" />
                  </button>
                )}
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </section>
  );
}

// ------------------------------------------------------- packages and cars
function ItemRow({
  title,
  subtitle,
  active,
  editable,
  onToggle,
  onDelete,
}: {
  title: string;
  subtitle: string;
  active: boolean;
  editable: boolean;
  onToggle: () => void;
  onDelete: () => void;
}) {
  return (
    <li className={cn("flex items-center gap-3 rounded-2xl bg-muted/50 px-3.5 py-2.5 text-sm", !active && "opacity-60")}>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{title}</p>
        <p className="truncate text-xs text-muted-foreground tabular-nums">{subtitle}</p>
      </div>
      {editable && (
        <>
          <Button size="sm" variant="ghost" onClick={onToggle}>
            {active ? "O'chirish" : "Yoqish"}
          </Button>
          <Button size="icon-sm" variant="ghost" aria-label="O'chirib tashlash" onClick={onDelete}>
            <Trash2Icon />
          </Button>
        </>
      )}
    </li>
  );
}

function Packages({ provider, editable }: { provider: AdminServiceProvider; editable: boolean }) {
  const list = usePackages(provider.id);
  const write = useItemWrite(provider.id, "packages");
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [hourly, setHourly] = useState(false);
  const onError = (e: unknown) => toast.error(errorText(e, "Bajarilmadi"));
  return (
    <section className="flex flex-col gap-3">
      <h4 className="flex items-center gap-1.5 text-sm font-bold">
        <PackageIcon className="size-4" aria-hidden /> Paketlar
      </h4>
      {list.error ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : (
        <ul className="flex flex-col gap-2">
          {list.data?.length === 0 && <p className="text-sm text-muted-foreground">Paket yo&apos;q.</p>}
          {list.data?.map((p) => (
            <ItemRow
              key={p.id}
              title={p.name}
              subtitle={`${formatMoney(p.price)}${p.price_unit === "HOURLY" ? ` / soat · kamida ${p.min_hours} soat` : ""}${p.includes.length ? ` · ${p.includes.join(", ")}` : ""}`}
              active={p.is_active}
              editable={editable}
              onToggle={() => write.mutate({ id: p.id, body: { is_active: !p.is_active } }, { onError })}
              onDelete={() => window.confirm(`"${p.name}" paketini o'chirasizmi?`) && write.mutate({ id: p.id, remove: true }, { onError })}
            />
          ))}
        </ul>
      )}
      {editable && (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim() || !digits(price)) return toast.error("Paket nomi va narxini kiriting");
            write.mutate(
              { body: { name: name.trim(), price: digits(price), price_unit: hourly ? "HOURLY" : "FIXED" } },
              { onSuccess: () => (setName(""), setPrice(""), toast.success("Paket qo'shildi")), onError },
            );
          }}
        >
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Yangi paket nomi" aria-label="Paket nomi" className="h-9 min-w-40 flex-1" />
          <Input value={price} onChange={(e) => setPrice(digits(e.target.value))} placeholder="Narx" aria-label="Narx" inputMode="numeric" className="h-9 w-28" />
          <label className="flex items-center gap-1.5 text-xs font-semibold">
            <input type="checkbox" checked={hourly} onChange={(e) => setHourly(e.target.checked)} /> Soatbay
          </label>
          <Button type="submit" size="sm" disabled={write.isPending} aria-label="Paket qo'shish">
            <PlusIcon />
          </Button>
        </form>
      )}
    </section>
  );
}

function Cars({ provider, editable }: { provider: AdminServiceProvider; editable: boolean }) {
  const list = useCars(provider.id, true);
  const write = useItemWrite(provider.id, "cars");
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [price, setPrice] = useState("");
  const onError = (e: unknown) => toast.error(errorText(e, "Bajarilmadi"));
  return (
    <section className="flex flex-col gap-3">
      <h4 className="flex items-center gap-1.5 text-sm font-bold">
        <CarFrontIcon className="size-4" aria-hidden /> Mashinalar
      </h4>
      {list.error ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : (
        <ul className="flex flex-col gap-2">
          {list.data?.length === 0 && <p className="text-sm text-muted-foreground">Mashina yo&apos;q.</p>}
          {list.data?.map((c) => (
            <ItemRow
              key={c.id}
              title={`${c.brand} ${c.model}${c.color ? ` · ${c.color}` : ""}`}
              subtitle={[
                `${formatMoney(c.hourly_price)} / soat`,
                `kamida ${c.min_hours} soat`,
                `${c.seats} o'rin`,
                c.with_driver && "haydovchi bilan",
                c.decoration_included && "bezak bilan",
              ]
                .filter(Boolean)
                .join(" · ")}
              active={c.is_active}
              editable={editable}
              onToggle={() => write.mutate({ id: c.id, body: { is_active: !c.is_active } }, { onError })}
              onDelete={() => window.confirm(`${c.brand} ${c.model} ni o'chirasizmi?`) && write.mutate({ id: c.id, remove: true }, { onError })}
            />
          ))}
        </ul>
      )}
      {editable && (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!brand.trim() || !model.trim() || !digits(price)) return toast.error("Marka, model va soatlik narxni kiriting");
            write.mutate(
              { body: { brand: brand.trim(), model: model.trim(), hourly_price: digits(price) } },
              { onSuccess: () => (setBrand(""), setModel(""), setPrice(""), toast.success("Mashina qo'shildi")), onError },
            );
          }}
        >
          <Input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Marka" aria-label="Marka" className="h-9 w-28" />
          <Input value={model} onChange={(e) => setModel(e.target.value)} placeholder="Model" aria-label="Model" className="h-9 min-w-28 flex-1" />
          <Input value={price} onChange={(e) => setPrice(digits(e.target.value))} placeholder="Soatiga" aria-label="Soatlik narx" inputMode="numeric" className="h-9 w-28" />
          <Button type="submit" size="sm" disabled={write.isPending} aria-label="Mashina qo'shish">
            <PlusIcon />
          </Button>
        </form>
      )}
    </section>
  );
}

type Confirm = { type: "delete" | "toggle"; provider: AdminServiceProvider } | null;

function ServicesContent() {
  const can = useCan();
  const list = useListState({ ordering: "-created_at", pageSize: 12 });
  const { data, error, isPending, refetch } = servicesResource.useList(list.params);
  const update = servicesResource.useUpdate();
  const remove = servicesResource.useDelete();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminServiceProvider | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const detail = servicesResource.useDetail(viewingId);
  const viewing = detail.data ?? data?.results.find((v) => v.id === viewingId) ?? null;

  const openEdit = (provider: AdminServiceProvider) => {
    setViewingId(null);
    setEditing(provider);
    setFormOpen(true);
  };

  const runConfirm = () => {
    if (!confirm) return;
    const { provider, type } = confirm;
    const onError = (e: Error) => toast.error(e instanceof ApiError ? e.message : "Amal bajarilmadi");
    const close = () => {
      setConfirm(null);
      setViewingId(null);
    };
    if (type === "delete") remove.mutate(provider.id, { onSuccess: () => (toast.success("Xizmat o'chirildi"), close()), onError });
    else
      update.mutate(
        { id: provider.id, values: { is_active: !provider.is_active } },
        { onSuccess: (v) => (toast.success(v.is_active ? "Faollashtirildi" : "Bloklandi"), close()), onError },
      );
  };

  return (
    <>
      <PageHeader
        title="Xizmatlar"
        crumb="Boshqaruv / Xizmatlar (kortej, dekoratsiya)"
        actions={
          can("services.create") && (
            <Button
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <PlusIcon /> Xizmat qo&apos;shish
            </Button>
          )
        }
      />

      <GlassCard className="p-4 sm:p-5">
        <ListToolbar
          search={list.search}
          onSearch={list.setSearch}
          placeholder="Nomi, manzili, tumani yoki telefoni"
          filters={FILTERS}
          values={list.filters}
          onFilter={list.setFilter}
          ordering={{ value: list.ordering, options: ORDERING, onChange: list.setOrdering }}
        />
      </GlassCard>

      {isPending ? (
        <CardsSkeleton />
      ) : error ? (
        <GlassCard>
          <ErrorState error={error} onRetry={() => refetch()} />
        </GlassCard>
      ) : data.results.length === 0 ? (
        <GlassCard>
          <EmptyState
            title={list.hasQuery ? "Hech narsa topilmadi" : "Hali xizmatlar yo'q"}
            description={list.hasQuery ? "Qidiruv yoki filtrni o'zgartiring." : "Avval 'Xizmat' rolidagi foydalanuvchi yarating, so'ng kortej yoki dekoratsiya xizmatini qo'shing."}
          />
        </GlassCard>
      ) : (
        <motion.section
          key={JSON.stringify(list.params)}
          variants={listContainer(stagger.cards)}
          initial="initial"
          animate="animate"
          className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-5"
        >
          {data.results.map((provider) => {
            const owner = provider.members.find((m) => m.role === "OWNER");
            return (
              <GlassCard key={provider.id} interactive className="flex flex-col overflow-hidden p-0 sm:p-0">
                <button type="button" onClick={() => setViewingId(provider.id)} className="relative text-left" aria-label={`${provider.name}: batafsil`}>
                  <Cover provider={provider} className="h-32" />
                  <span className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                    <span className="inline-flex h-6 items-center rounded-full bg-white/85 px-2.5 text-xs font-bold text-slate-800">{CATEGORY_LABELS[provider.category]}</span>
                    <PublicationBadge status={provider.publication_status} />
                  </span>
                </button>
                <div className="flex flex-col gap-3 p-5">
                  <div className="flex items-start justify-between gap-2">
                    <button type="button" onClick={() => setViewingId(provider.id)} className="min-w-0 text-left">
                      <h3 className="truncate font-bold">{provider.name}</h3>
                      <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted-foreground">
                        <MapPinIcon className="size-3.5 shrink-0" aria-hidden />
                        {REGION_LABELS[provider.region]}
                        {provider.district ? `, ${provider.district}` : ""}
                      </p>
                    </button>
                    {(can("services.update") || can("services.delete")) && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label={`${provider.name}: amallar`}>
                            <MoreHorizontalIcon />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48">
                          {can("services.update") && (
                            <>
                              <DropdownMenuItem onSelect={() => openEdit(provider)}>
                                <PencilIcon /> Tahrirlash
                              </DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => setConfirm({ type: "toggle", provider })}>
                                <PowerIcon /> {provider.is_active ? "Bloklash" : "Faollashtirish"}
                              </DropdownMenuItem>
                            </>
                          )}
                          {can("services.delete") && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem variant="destructive" onSelect={() => setConfirm({ type: "delete", provider })}>
                                <Trash2Icon /> O&apos;chirish
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                  <dl className="grid grid-cols-3 gap-2 text-center">
                    {[
                      provider.category === "KORTEJ" ? ["Mashina", String(provider.car_count)] : ["Paket", String(provider.package_count)],
                      ["Kuniga", String(provider.daily_capacity)],
                      ["Narx", formatMoney(provider.base_price).replace(" so'm", "")],
                    ].map(([k, v]) => (
                      <div key={k} className="rounded-xl bg-muted/60 px-2 py-1.5">
                        <dt className="text-[10px] font-bold text-muted-foreground uppercase">{k}</dt>
                        <dd className="truncate text-[13px] font-bold tabular-nums">{v}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge active={provider.is_active} />
                    <span className="truncate text-xs text-muted-foreground">{owner?.full_name || "—"}</span>
                  </div>
                </div>
              </GlassCard>
            );
          })}
        </motion.section>
      )}

      {data && data.count > 0 && (
        <Pagination page={data.page} totalPages={data.total_pages} count={data.count} pageSize={data.page_size} onPage={list.setPage} />
      )}

      <ServiceFormDialog open={formOpen} onOpenChange={setFormOpen} provider={editing} />

      <MotionDrawer
        open={Boolean(viewingId)}
        onOpenChange={(o) => !o && setViewingId(null)}
        title="Xizmat tafsiloti"
        footer={
          viewing && can("services.update") ? (
            <>
              <Button variant="outline" className="h-11 flex-1" onClick={() => setConfirm({ type: "toggle", provider: viewing })}>
                {viewing.is_active ? "Bloklash" : "Faollashtirish"}
              </Button>
              <Button className="h-11 flex-1" onClick={() => openEdit(viewing)}>
                Tahrirlash
              </Button>
            </>
          ) : undefined
        }
      >
        {viewing && (
          <>
            <Cover provider={viewing} className="h-40 shrink-0 rounded-3xl" />
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap gap-1.5">
                <PublicationBadge status={viewing.publication_status} />
                <StatusBadge active={viewing.is_active} />
              </div>
              <h3 className="text-xl font-extrabold">{viewing.name}</h3>
              <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <MapPinIcon className="size-4 shrink-0" aria-hidden /> {viewing.address}
              </p>
              {viewing.phone_number && (
                <a href={`tel:${viewing.phone_number}`} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
                  <PhoneIcon className="size-4" aria-hidden /> <span className="tabular-nums">{formatPhone(viewing.phone_number)}</span>
                </a>
              )}
            </div>
            <div className="rounded-2xl border border-glass-border bg-muted/40 px-4">
              {[
                ["Yo'nalish", CATEGORY_LABELS[viewing.category]],
                ["Hudud", `${REGION_LABELS[viewing.region]}${viewing.district ? `, ${viewing.district}` : ""}`],
                ["Kuniga buyurtma", String(viewing.daily_capacity)],
                ["Narx", `${formatMoney(viewing.base_price)} dan`],
                ["Galichka", viewing.is_verified ? "Faol" : "Yo'q"],
                ["Yaratilgan", formatDate(viewing.created_at)],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-4 border-b border-border/70 py-3 text-sm last:border-b-0">
                  <span className="text-muted-foreground">{label}</span>
                  <span className="text-right font-medium tabular-nums">{value}</span>
                </div>
              ))}
            </div>
            {viewing.description && <p className="text-sm leading-relaxed whitespace-pre-line text-muted-foreground">{viewing.description}</p>}
            <ServiceSchedule providerId={viewing.id} canManage={can("services.schedule")} />
            {viewing.category === "KORTEJ" && <Cars provider={viewing} editable={can("services.update")} />}
            <Packages provider={viewing} editable={can("services.update")} />
            <Gallery provider={viewing} editable={can("services.update")} />
            <section className="flex flex-col gap-2">
              <h4 className="flex items-center gap-1.5 text-sm font-bold">
                <UsersIcon className="size-4" aria-hidden /> Jamoa
              </h4>
              {viewing.members.map((m) => (
                <div key={m.membership_id} className={cn("flex items-center justify-between rounded-2xl bg-muted/50 px-3.5 py-2.5 text-sm", !m.is_active && "opacity-60")}>
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{m.full_name || "—"}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">{formatPhone(m.phone_number)}</p>
                  </div>
                  <span className="text-xs font-semibold text-muted-foreground">{MEMBER_ROLE_LABELS[m.role]}</span>
                </div>
              ))}
            </section>
          </>
        )}
      </MotionDrawer>

      <ConfirmDialog
        open={Boolean(confirm)}
        onOpenChange={(o) => !o && setConfirm(null)}
        pending={update.isPending || remove.isPending}
        onConfirm={runConfirm}
        tone={confirm?.type === "delete" ? "danger" : "warning"}
        title={confirm?.type === "delete" ? "Xizmatni o'chirasizmi?" : confirm?.provider.is_active ? "Xizmatni bloklaysizmi?" : "Faollashtirasizmi?"}
        confirmLabel={confirm?.type === "delete" ? "O'chirish" : confirm?.provider.is_active ? "Bloklash" : "Faollashtirish"}
        description={
          <>
            <b className="text-foreground">{confirm?.provider.name}</b>{" "}
            {confirm?.type === "delete"
              ? "ro'yxatdan yashiriladi. Ma'lumotlar audit uchun saqlanadi."
              : confirm?.provider.is_active
                ? "bloklanadi: egasi faqat ko'ra oladi, katalogdan yashiriladi."
                : "yana faol bo'ladi."}
          </>
        }
      />
    </>
  );
}

export default function ServicesPage() {
  return (
    <RequirePermission requires="services.view">
      <PageTransition>
        <ServicesContent />
      </PageTransition>
    </RequirePermission>
  );
}
