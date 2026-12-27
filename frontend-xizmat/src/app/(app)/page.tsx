"use client";

import { CalendarCheckIcon, CarFrontIcon, ChevronRightIcon, PackageIcon, PlusIcon, SearchIcon, WalletIcon } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { CATEGORY_ICON } from "@/components/category-icon";
import { EMPTY_PROVIDER, ProviderForm } from "@/components/provider-form";
import { PageTitle } from "@/components/shell";
import { Badge, Button, Card, cn, EmptyState, ErrorState, Input, Modal, Skeleton } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { CATEGORY, MEMBER_ROLES, PUBLICATION, REGION_LABELS, useCreateProvider, useMyProviders } from "@/lib/providers";
import type { Provider } from "@/lib/types";

function CreateProviderForm({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const create = useCreateProvider();
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <ProviderForm
      initial={EMPTY_PROVIDER}
      errors={errors}
      pending={create.isPending}
      submitLabel="Yaratish"
      onCancel={onClose}
      onSubmit={(payload) =>
        create.mutate(payload, {
          onSuccess: (p) => {
            toast.success(p.category === "KORTEJ" ? "Yaratildi. Endi mashinalaringizni qo'shing" : "Yaratildi. Endi paketlaringizni qo'shing");
            onClose();
            router.push(`/providers/${p.id}`);
          },
          onError: (err) => {
            if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
            else toast.error(err instanceof ApiError ? err.message : "Yaratib bo'lmadi");
          },
        })
      }
    />
  );
}

function ProviderCard({ provider, index }: { provider: Provider; index: number }) {
  const pub = PUBLICATION[provider.publication_status];
  const cat = CATEGORY[provider.category];
  const Icon = CATEGORY_ICON[provider.category];
  const stats = [
    provider.category === "KORTEJ"
      ? { icon: CarFrontIcon, label: "Mashina", value: String(provider.car_count) }
      : { icon: PackageIcon, label: "Paket", value: String(provider.package_count) },
    { icon: CalendarCheckIcon, label: "Kuniga", value: String(provider.daily_capacity) },
    { icon: WalletIcon, label: "Narx", value: formatMoney(provider.base_price).replace(" so'm", "") },
  ];
  return (
    <motion.li initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0, transition: { delay: index * 0.04 } }}>
      <Link
        href={`/providers/${provider.id}`}
        className="glass group flex h-full flex-col overflow-hidden rounded-3xl transition hover:-translate-y-0.5 hover:border-brand/40"
      >
        <div className={cn("relative h-32 w-full overflow-hidden bg-gradient-to-br", cat.gradient)}>
          {provider.cover_image ? (
            // eslint-disable-next-line @next/next/no-img-element -- proxied media, re-encoded server-side
            <img src={provider.cover_image} alt="" className="size-full object-cover transition duration-500 group-hover:scale-105" />
          ) : (
            <Icon className="absolute right-4 bottom-3 size-16 text-white/25" aria-hidden />
          )}
          <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
            <Badge onPhoto tone="brand">{cat.short}</Badge>
            <Badge onPhoto tone={pub.tone}>{pub.label}</Badge>
            {!provider.is_active && <Badge onPhoto tone="danger">Bloklangan</Badge>}
          </div>
        </div>
        <div className="flex flex-1 flex-col gap-3 p-5">
          <div>
            <p className="truncate text-lg font-bold">{provider.name}</p>
            <p className="truncate text-sm text-muted-foreground">
              {REGION_LABELS[provider.region]}
              {provider.district ? `, ${provider.district}` : ""}
            </p>
          </div>
          <dl className="grid grid-cols-3 gap-2 text-center">
            {stats.map((s) => (
              <div key={s.label} className="rounded-2xl bg-muted/60 px-2 py-2">
                <dt className="flex items-center justify-center gap-1 text-[11px] font-semibold text-muted-foreground uppercase">
                  <s.icon className="size-3" aria-hidden /> {s.label}
                </dt>
                <dd className="truncate text-sm font-bold tabular-nums">{s.value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-auto flex items-center justify-between text-sm">
            <span className="text-muted-foreground">{provider.membership_role ? MEMBER_ROLES[provider.membership_role].label : ""}</span>
            <span className="flex items-center gap-1 font-semibold text-brand">
              Boshqarish <ChevronRightIcon className="size-4 transition group-hover:translate-x-0.5" />
            </span>
          </div>
        </div>
      </Link>
    </motion.li>
  );
}

export default function ProvidersPage() {
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const providers = useMyProviders(search || undefined);

  useEffect(() => {
    const t = setTimeout(() => setSearch(draft.trim()), 350);
    return () => clearTimeout(t);
  }, [draft]);

  const total = providers.data?.count ?? 0;

  return (
    <>
      <PageTitle
        title="Xizmatlarim"
        subtitle="Kortej, kelin-kuyov uyi va tug'ilgan kun dekoratsiyasi: paketlar, mashinalar, buyurtmalar va kalendar"
        actions={
          <Button onClick={() => setCreating(true)}>
            <PlusIcon /> Yangi xizmat
          </Button>
        }
      />

      {(total > 3 || search) && (
        <label className="relative">
          <span className="sr-only">Qidirish</span>
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Nomi, manzili yoki tumani bo'yicha" className="pl-10" />
        </label>
      )}

      {providers.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-72 rounded-3xl" />
          ))}
        </div>
      ) : providers.error ? (
        <Card>
          <ErrorState error={providers.error} onRetry={() => providers.refetch()} />
        </Card>
      ) : providers.data.results.length === 0 ? (
        <Card>
          <EmptyState
            title={search ? "Hech narsa topilmadi" : "Hali xizmat yo'q"}
            description={
              search
                ? "Qidiruvni o'zgartiring."
                : "Birinchi xizmatingizni qo'shing: kortej, uy dekoratsiyasi yoki tug'ilgan kun bezagi. U avval yopiq bo'ladi, administrator tasdiqlagach mijozlarga ko'rinadi."
            }
            action={
              !search && (
                <Button onClick={() => setCreating(true)}>
                  <PlusIcon /> Xizmat qo&apos;shish
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <ul className={cn("grid gap-4 transition-opacity sm:grid-cols-2 lg:grid-cols-3", providers.isFetching && "opacity-70")}>
          {providers.data.results.map((p, i) => (
            <ProviderCard key={p.id} provider={p} index={i} />
          ))}
        </ul>
      )}

      <Modal open={creating} onClose={() => setCreating(false)} title="Yangi xizmat">
        <CreateProviderForm onClose={() => setCreating(false)} />
      </Modal>
    </>
  );
}
