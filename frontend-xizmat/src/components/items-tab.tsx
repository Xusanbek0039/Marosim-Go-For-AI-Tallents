"use client";

import { CarFrontIcon, ImageUpIcon, PackageIcon, PencilIcon, PlusIcon, SparklesIcon, Trash2Icon, UserRoundIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { ApiError } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { can, MAX_IMAGE_BYTES, useCars, useDeleteCar, useDeletePackage, usePackages, useSaveCar, useSavePackage } from "@/lib/providers";
import type { KortejCar, PriceUnit, Provider, ServicePackage } from "@/lib/types";

import { digits, groupDigits } from "./provider-form";
import { Badge, Button, Card, cn, EmptyState, ErrorState, Field, Input, Modal, Select, Skeleton, Textarea } from "./ui";

const errorText = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

/** Pick an image file (checked locally for size); the save sends it as a second, multipart PATCH. */
function ImagePicker({ current, file, onFile }: { current: string | null; file: File | null; onFile: (f: File | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const local = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => void (local && URL.revokeObjectURL(local)), [local]);
  const preview = local ?? current;
  return (
    <div className="flex items-center gap-3">
      <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-muted">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- local preview or proxied media
          <img src={preview} alt="" className="size-full object-cover" />
        ) : (
          <ImageUpIcon className="size-6 text-muted-foreground" aria-hidden />
        )}
      </span>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          if (f.size > MAX_IMAGE_BYTES) return void toast.error("Rasm 5 MB dan oshmasin");
          onFile(f);
        }}
      />
      <Button type="button" size="sm" variant="outline" onClick={() => input.current?.click()}>
        <ImageUpIcon /> {preview ? "Rasmni almashtirish" : "Rasm tanlash"}
      </Button>
    </div>
  );
}

async function saveWithImage<T extends { id: string }>(
  save: (args: { id?: string; body: Partial<T> | FormData }) => Promise<T>,
  id: string | undefined,
  body: Partial<T>,
  image: File | null,
) {
  const row = await save({ id, body });
  if (image) {
    const form = new FormData();
    form.append("image", image);
    await save({ id: row.id, body: form });
  }
  return row;
}

// ================================================================ packages
function PackageForm({ provider, pkg, onDone }: { provider: Provider; pkg?: ServicePackage; onDone: () => void }) {
  const save = useSavePackage(provider.id);
  const [values, setValues] = useState({
    name: pkg?.name ?? "",
    description: pkg?.description ?? "",
    price: pkg ? String(Math.round(Number(pkg.price))) : "",
    price_unit: (pkg?.price_unit ?? "FIXED") as PriceUnit,
    min_hours: String(pkg?.min_hours ?? 1),
    includes: (pkg?.includes ?? []).join("\n"),
  });
  const [image, setImage] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (key: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setValues((v) => ({ ...v, [key]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!values.name.trim()) local.name = "Paket nomini kiriting";
    if (!digits(values.price)) local.price = "Narxni kiriting";
    setErrors(local);
    if (Object.keys(local).length) return;
    try {
      await saveWithImage(
        save.mutateAsync,
        pkg?.id,
        {
          name: values.name.trim(),
          description: values.description.trim(),
          price: digits(values.price),
          price_unit: values.price_unit,
          min_hours: values.price_unit === "HOURLY" ? Number(values.min_hours) || 1 : 1,
          includes: values.includes
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean),
        },
        image,
      );
      toast.success(pkg ? "Paket saqlandi" : "Paket qo'shildi");
      onDone();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else toast.error(errorText(err, "Saqlab bo'lmadi"));
    }
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Paket nomi" htmlFor="pkg_name" error={errors.name}>
        <Input id="pkg_name" value={values.name} onChange={set("name")} maxLength={150} placeholder="Masalan: Premium bezak" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Narx (so'm)" htmlFor="pkg_price" error={errors.price}>
          <Input
            id="pkg_price"
            inputMode="numeric"
            value={groupDigits(values.price)}
            onChange={(e) => setValues((v) => ({ ...v, price: digits(e.target.value) }))}
            className="tabular-nums"
          />
        </Field>
        <Field label="Narx turi" htmlFor="pkg_unit" error={errors.price_unit}>
          <Select id="pkg_unit" value={values.price_unit} onChange={set("price_unit")}>
            <option value="FIXED">Qat&apos;iy (butun xizmat)</option>
            <option value="HOURLY">Soatbay</option>
          </Select>
        </Field>
        {values.price_unit === "HOURLY" && (
          <Field label="Eng kam soat" htmlFor="pkg_min" error={errors.min_hours}>
            <Input id="pkg_min" type="number" min={1} max={24} value={values.min_hours} onChange={set("min_hours")} />
          </Field>
        )}
      </div>
      <Field label="Tarkibi (har qatorda bittadan)" htmlFor="pkg_includes" error={errors.includes} hint="Masalan: 200 ta shar, fotozona, gul kompozitsiyasi">
        <Textarea id="pkg_includes" value={values.includes} onChange={set("includes")} rows={4} />
      </Field>
      <Field label="Tavsif" htmlFor="pkg_desc" error={errors.description}>
        <Textarea id="pkg_desc" value={values.description} onChange={set("description")} maxLength={2000} />
      </Field>
      <Field label="Rasm" htmlFor="pkg_image" error={errors.image}>
        <ImagePicker current={pkg?.image ?? null} file={image} onFile={setImage} />
      </Field>
      <Button type="submit" loading={save.isPending}>
        {pkg ? "Saqlash" : "Qo'shish"}
      </Button>
    </form>
  );
}

export function PackagesTab({ provider }: { provider: Provider }) {
  const manage = can(provider, "MANAGE_PACKAGES");
  const packages = usePackages(provider.id);
  const save = useSavePackage(provider.id);
  const remove = useDeletePackage(provider.id);
  const [editing, setEditing] = useState<ServicePackage | "new" | null>(null);

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Paketlar</h2>
          <p className="text-sm text-muted-foreground">
            {provider.category === "KORTEJ"
              ? "Tayyor kortej to'plamlari (masalan: 5 ta oq Malibu + bezak). Mashinalarni alohida ham ijaraga berasiz."
              : "Mijoz katalogda shu paketlardan birini tanlab buyurtma beradi."}
          </p>
        </div>
        {manage && (
          <Button size="sm" onClick={() => setEditing("new")}>
            <PlusIcon /> Paket
          </Button>
        )}
      </div>
      {packages.isPending ? (
        <Skeleton className="h-32" />
      ) : packages.error ? (
        <ErrorState error={packages.error} onRetry={() => packages.refetch()} />
      ) : packages.data.length === 0 ? (
        <EmptyState title="Paket yo'q" description="Birinchi paketingizni qo'shing — usiz mijoz buyurtma bera olmaydi." />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          <AnimatePresence initial={false}>
            {packages.data.map((p) => (
              <motion.li
                key={p.id}
                layout
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className={cn("flex gap-3 rounded-2xl border border-glass-border bg-muted/40 p-4", !p.is_active && "opacity-60")}
              >
                <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-fuchsia-500 to-cyan-500 text-white">
                  {p.image ? (
                    // eslint-disable-next-line @next/next/no-img-element -- proxied media
                    <img src={p.image} alt="" className="size-full object-cover" />
                  ) : (
                    <PackageIcon className="size-6" aria-hidden />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 truncate font-bold">
                    {p.name} {!p.is_active && <Badge>Nofaol</Badge>}
                  </p>
                  <p className="text-sm font-semibold tabular-nums">
                    {formatMoney(p.price)}
                    {p.price_unit === "HOURLY" && <span className="font-normal text-muted-foreground"> / soat · kamida {p.min_hours} soat</span>}
                  </p>
                  {p.includes.length > 0 && <p className="line-clamp-2 text-xs text-muted-foreground">{p.includes.join(" · ")}</p>}
                  {manage && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setEditing(p)}>
                        <PencilIcon /> Tahrirlash
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => save.mutate({ id: p.id, body: { is_active: !p.is_active } }, { onError: (e) => toast.error(errorText(e, "O'zgartirib bo'lmadi")) })}
                      >
                        {p.is_active ? "O'chirish" : "Yoqish"}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label="Paketni o'chirib tashlash"
                        onClick={() => {
                          if (!window.confirm(`"${p.name}" paketini o'chirib tashlaysizmi?`)) return;
                          remove.mutate(p.id, { onSuccess: () => toast.success("O'chirildi"), onError: (e) => toast.error(errorText(e, "O'chirilmadi")) });
                        }}
                      >
                        <Trash2Icon />
                      </Button>
                    </div>
                  )}
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? "Yangi paket" : "Paketni tahrirlash"}>
        {editing !== null && <PackageForm provider={provider} pkg={editing === "new" ? undefined : editing} onDone={() => setEditing(null)} />}
      </Modal>
    </Card>
  );
}

// ==================================================================== cars
function CarForm({ provider, car, onDone }: { provider: Provider; car?: KortejCar; onDone: () => void }) {
  const save = useSaveCar(provider.id);
  const [values, setValues] = useState({
    brand: car?.brand ?? "",
    model: car?.model ?? "",
    color: car?.color ?? "",
    year: car?.year ? String(car.year) : "",
    seats: String(car?.seats ?? 4),
    hourly_price: car ? String(Math.round(Number(car.hourly_price))) : "",
    min_hours: String(car?.min_hours ?? 2),
    with_driver: car?.with_driver ?? true,
    decoration_included: car?.decoration_included ?? false,
  });
  const [image, setImage] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (key: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement>) => setValues((v) => ({ ...v, [key]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!values.brand.trim()) local.brand = "Markani kiriting";
    if (!values.model.trim()) local.model = "Modelni kiriting";
    if (!digits(values.hourly_price)) local.hourly_price = "Soatlik narxni kiriting";
    setErrors(local);
    if (Object.keys(local).length) return;
    try {
      await saveWithImage(
        save.mutateAsync,
        car?.id,
        {
          brand: values.brand.trim(),
          model: values.model.trim(),
          color: values.color.trim(),
          year: values.year ? Number(values.year) : null,
          seats: Number(values.seats) || 4,
          hourly_price: digits(values.hourly_price),
          min_hours: Number(values.min_hours) || 1,
          with_driver: values.with_driver,
          decoration_included: values.decoration_included,
        },
        image,
      );
      toast.success(car ? "Mashina saqlandi" : "Mashina qo'shildi");
      onDone();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else toast.error(errorText(err, "Saqlab bo'lmadi"));
    }
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Marka" htmlFor="car_brand" error={errors.brand}>
          <Input id="car_brand" value={values.brand} onChange={set("brand")} maxLength={60} placeholder="Chevrolet" />
        </Field>
        <Field label="Model" htmlFor="car_model" error={errors.model}>
          <Input id="car_model" value={values.model} onChange={set("model")} maxLength={60} placeholder="Malibu 2" />
        </Field>
        <Field label="Rangi" htmlFor="car_color" error={errors.color}>
          <Input id="car_color" value={values.color} onChange={set("color")} maxLength={40} placeholder="Oq" />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-4">
        <Field label="Yili" htmlFor="car_year" error={errors.year}>
          <Input id="car_year" type="number" inputMode="numeric" value={values.year} onChange={set("year")} placeholder="2023" />
        </Field>
        <Field label="O'rindiq" htmlFor="car_seats" error={errors.seats}>
          <Input id="car_seats" type="number" inputMode="numeric" min={1} max={60} value={values.seats} onChange={set("seats")} />
        </Field>
        <Field label="Soatiga (so'm)" htmlFor="car_price" error={errors.hourly_price}>
          <Input
            id="car_price"
            inputMode="numeric"
            value={groupDigits(values.hourly_price)}
            onChange={(e) => setValues((v) => ({ ...v, hourly_price: digits(e.target.value) }))}
            className="tabular-nums"
          />
        </Field>
        <Field label="Eng kam soat" htmlFor="car_min" error={errors.min_hours}>
          <Input id="car_min" type="number" min={1} max={24} value={values.min_hours} onChange={set("min_hours")} />
        </Field>
      </div>
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2 font-semibold">
          <input type="checkbox" checked={values.with_driver} onChange={(e) => setValues((v) => ({ ...v, with_driver: e.target.checked }))} />
          Haydovchi bilan
        </label>
        <label className="flex items-center gap-2 font-semibold">
          <input type="checkbox" checked={values.decoration_included} onChange={(e) => setValues((v) => ({ ...v, decoration_included: e.target.checked }))} />
          Bezak narxga kiradi
        </label>
      </div>
      <Field label="Rasm" htmlFor="car_image" error={errors.image}>
        <ImagePicker current={car?.image ?? null} file={image} onFile={setImage} />
      </Field>
      <Button type="submit" loading={save.isPending}>
        {car ? "Saqlash" : "Qo'shish"}
      </Button>
    </form>
  );
}

export function CarsTab({ provider }: { provider: Provider }) {
  const manage = can(provider, "MANAGE_PACKAGES");
  const cars = useCars(provider.id);
  const save = useSaveCar(provider.id);
  const remove = useDeleteCar(provider.id);
  const [editing, setEditing] = useState<KortejCar | "new" | null>(null);

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Mashinalar</h2>
          <p className="text-sm text-muted-foreground">Har bir mashina soatbay narxda. Bir mashina bir kunda faqat bitta buyurtmaga chiqadi.</p>
        </div>
        {manage && (
          <Button size="sm" onClick={() => setEditing("new")}>
            <PlusIcon /> Mashina
          </Button>
        )}
      </div>
      {cars.isPending ? (
        <Skeleton className="h-32" />
      ) : cars.error ? (
        <ErrorState error={cars.error} onRetry={() => cars.refetch()} />
      ) : cars.data.length === 0 ? (
        <EmptyState title="Mashina yo'q" description="Kortejdagi mashinalaringizni qo'shing: marka, rang, soatlik narx va rasm." />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          <AnimatePresence initial={false}>
            {cars.data.map((c) => (
              <motion.li
                key={c.id}
                layout
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className={cn("flex gap-3 rounded-2xl border border-glass-border bg-muted/40 p-4", !c.is_active && "opacity-60")}
              >
                <span className="flex h-16 w-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-slate-800 to-blue-600 text-white">
                  {c.image ? (
                    // eslint-disable-next-line @next/next/no-img-element -- proxied media
                    <img src={c.image} alt="" className="size-full object-cover" />
                  ) : (
                    <CarFrontIcon className="size-7" aria-hidden />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 truncate font-bold">
                    {c.brand} {c.model} {!c.is_active && <Badge>Nofaol</Badge>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {[c.color, c.year, `${c.seats} o'rin`].filter(Boolean).join(" · ")}
                  </p>
                  <p className="text-sm font-semibold tabular-nums">
                    {formatMoney(c.hourly_price)} <span className="font-normal text-muted-foreground">/ soat · kamida {c.min_hours} soat</span>
                  </p>
                  <p className="mt-1 flex flex-wrap gap-1.5">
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
                  </p>
                  {manage && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setEditing(c)}>
                        <PencilIcon /> Tahrirlash
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => save.mutate({ id: c.id, body: { is_active: !c.is_active } }, { onError: (e) => toast.error(errorText(e, "O'zgartirib bo'lmadi")) })}
                      >
                        {c.is_active ? "O'chirish" : "Yoqish"}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label="Mashinani o'chirib tashlash"
                        onClick={() => {
                          if (!window.confirm(`${c.brand} ${c.model} ni o'chirib tashlaysizmi?`)) return;
                          remove.mutate(c.id, { onSuccess: () => toast.success("O'chirildi"), onError: (e) => toast.error(errorText(e, "O'chirilmadi")) });
                        }}
                      >
                        <Trash2Icon />
                      </Button>
                    </div>
                  )}
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? "Yangi mashina" : "Mashinani tahrirlash"}>
        {editing !== null && <CarForm provider={provider} car={editing === "new" ? undefined : editing} onDone={() => setEditing(null)} />}
      </Modal>
    </Card>
  );
}
