"use client";

import { useState } from "react";

import type { Provider, Region, ServiceCategory } from "@/lib/types";
import { CATEGORY, REGION_LABELS, type ProviderWrite } from "@/lib/providers";

import { PhoneInput } from "@/components/phone-input";
import { Button, Field, Input, Select, Textarea } from "./ui";

export interface ProviderFormValues {
  name: string;
  category: ServiceCategory;
  region: Region;
  district: string;
  address: string;
  phone_number: string;
  base_price: string;
  daily_capacity: string;
  description: string;
}

export const EMPTY_PROVIDER: ProviderFormValues = {
  name: "",
  category: "KORTEJ",
  region: "TASHKENT_CITY",
  district: "",
  address: "",
  phone_number: "",
  base_price: "",
  daily_capacity: "1",
  description: "",
};

export const providerToForm = (p: Provider): ProviderFormValues => ({
  name: p.name,
  category: p.category,
  region: p.region,
  district: p.district,
  address: p.address,
  phone_number: p.phone_number,
  base_price: String(Math.round(Number(p.base_price))),
  daily_capacity: String(p.daily_capacity),
  description: p.description,
});

/** Digits only, so "1 500 000" and "1500000" both work; the API takes a decimal string. */
export const digits = (s: string) => s.replace(/\D/g, "");
export const groupDigits = (s: string) => digits(s).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

export function ProviderForm({
  initial,
  errors: serverErrors,
  pending,
  submitLabel,
  onSubmit,
  onCancel,
  categoryLocked = false,
}: {
  initial: ProviderFormValues;
  errors: Record<string, string>;
  pending: boolean;
  submitLabel: string;
  onSubmit: (payload: ProviderWrite) => void;
  onCancel?: () => void;
  /** Kortej cars hang off the category, so it is fixed once the business exists. */
  categoryLocked?: boolean;
}) {
  const [values, setValues] = useState(initial);
  const [local, setLocal] = useState<Record<string, string>>({});
  const errors = { ...serverErrors, ...local };
  const set = (key: keyof ProviderFormValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setValues((v) => ({ ...v, [key]: e.target.value }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const capacity = Number(digits(values.daily_capacity));
    if (!values.name.trim()) errs.name = "Nomini kiriting";
    if (!values.address.trim()) errs.address = "Manzilni kiriting";
    if (!capacity || capacity > 50) errs.daily_capacity = "1 dan 50 gacha";
    if (!digits(values.base_price)) errs.base_price = "Boshlang'ich narxni kiriting";
    if (values.phone_number && !/^\+998\d{9}$/.test(values.phone_number)) errs.phone_number = "Raqam +998 dan keyin 9 ta raqam";
    setLocal(errs);
    if (Object.keys(errs).length) return;
    const payload: ProviderWrite = {
      name: values.name.trim(),
      region: values.region,
      district: values.district.trim(),
      address: values.address.trim(),
      base_price: digits(values.base_price),
      daily_capacity: capacity,
      description: values.description.trim(),
    };
    if (!categoryLocked) payload.category = values.category;
    // Blank phone on create = "not set"; on edit an empty string clears it.
    if (values.phone_number.trim() || initial.phone_number) payload.phone_number = values.phone_number.trim();
    onSubmit(payload);
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Nomi" htmlFor="name" error={errors.name}>
        <Input id="name" value={values.name} onChange={set("name")} maxLength={150} placeholder="Masalan: Oq Kortej" aria-invalid={Boolean(errors.name)} />
      </Field>
      <Field label="Yo'nalish" htmlFor="category" error={errors.category} hint={CATEGORY[values.category].hint}>
        <Select id="category" value={values.category} onChange={set("category")} disabled={categoryLocked}>
          {Object.entries(CATEGORY).map(([k, c]) => (
            <option key={k} value={k}>
              {c.label}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Hudud" htmlFor="region" error={errors.region}>
          <Select id="region" value={values.region} onChange={set("region")}>
            {Object.entries(REGION_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Tuman" htmlFor="district" error={errors.district}>
          <Input id="district" value={values.district} onChange={set("district")} maxLength={100} placeholder="Masalan: Chilonzor" />
        </Field>
      </div>
      <Field label="Manzil" htmlFor="address" error={errors.address}>
        <Input id="address" value={values.address} onChange={set("address")} maxLength={255} placeholder="Ofis yoki garaj manzili" aria-invalid={Boolean(errors.address)} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Aloqa telefoni" htmlFor="phone_number" error={errors.phone_number}>
          <PhoneInput id="phone_number" value={values.phone_number} onChange={(phone_number) => setValues((v) => ({ ...v, phone_number }))} />
        </Field>
        <Field label="Narx (so'mdan)" htmlFor="base_price" error={errors.base_price}>
          <Input
            id="base_price"
            inputMode="numeric"
            value={groupDigits(values.base_price)}
            onChange={(e) => setValues((v) => ({ ...v, base_price: digits(e.target.value) }))}
            placeholder="1 500 000"
            className="tabular-nums"
            aria-invalid={Boolean(errors.base_price)}
          />
        </Field>
        <Field label="Kuniga buyurtma" htmlFor="daily_capacity" error={errors.daily_capacity} hint="Bir kunda nechta buyurtma olasiz">
          <Input id="daily_capacity" inputMode="numeric" value={values.daily_capacity} onChange={set("daily_capacity")} className="tabular-nums" />
        </Field>
      </div>
      <Field label="Tavsif" htmlFor="description" error={errors.description} hint="Xizmat tarkibi, ish tartibi, qo'shimcha shartlar">
        <Textarea id="description" value={values.description} onChange={set("description")} maxLength={4000} />
      </Field>
      <div className="flex gap-3">
        {onCancel && (
          <Button type="button" variant="outline" className="flex-1" onClick={onCancel}>
            Bekor qilish
          </Button>
        )}
        <Button type="submit" className="flex-1" loading={pending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
