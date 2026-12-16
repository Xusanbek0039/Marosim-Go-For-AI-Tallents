"use client";

import { CalendarHeartIcon, ImageIcon, MailIcon, UsersIcon, VideoIcon } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";

import { EmptyState, ErrorState, GlassCard, PageHeader, Pagination, RowsSkeleton } from "@/components/common";
import { ListToolbar } from "@/components/common/list-toolbar";
import { RequirePermission } from "@/components/layout/require-permission";
import { MotionDrawer } from "@/components/motion/motion-dialog";
import { PageTransition } from "@/components/motion/page-transition";
import { type AdminCeremonyDetail, CEREMONY_STATUS, type CeremonyStatus, ceremoniesResource, formatBytes, OWNER_TYPES, STATUS_WORDS } from "@/features/ceremonies/api";
import { useListState } from "@/features/use-list-state";
import { formatDate, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { listContainer, stagger } from "@/motion/tokens";

const FILTERS = [
  { key: "status", label: "Holat", options: (Object.keys(CEREMONY_STATUS) as CeremonyStatus[]).map((k) => ({ value: k, label: CEREMONY_STATUS[k] })) },
];
const ORDERING = [
  { value: "-event_date", label: "Marosim sanasi (yangi)" },
  { value: "event_date", label: "Marosim sanasi (eski)" },
  { value: "-created_at", label: "Yaratilgan (yangi)" },
];
const STATUS_TONE: Record<CeremonyStatus, string> = {
  DRAFT: "bg-slate-500/14 text-slate-700 dark:text-slate-300",
  UPLOADING: "bg-sky-500/14 text-sky-700 dark:text-sky-300",
  PROCESSING: "bg-amber-500/16 text-amber-700 dark:text-amber-300",
  READY: "bg-emerald-500/14 text-emerald-700 dark:text-emerald-300",
  ARCHIVED: "bg-slate-500/14 text-slate-600 dark:text-slate-400",
};

function StatusPill({ status }: { status: CeremonyStatus }) {
  return <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", STATUS_TONE[status])}>{CEREMONY_STATUS[status]}</span>;
}

function Counter({ icon: Icon, value, label }: { icon: typeof UsersIcon; value: string | number; label: string }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" title={label}>
      <Icon className="size-3.5" aria-hidden />
      <span className="font-semibold text-foreground tabular-nums">{value}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h4 className="text-sm font-bold">{title}</h4>
      {children}
    </section>
  );
}

function Row({ children, muted }: { children: React.ReactNode; muted?: boolean }) {
  return <div className={cn("flex items-center justify-between gap-3 rounded-2xl bg-muted/50 px-3.5 py-2.5 text-sm", muted && "opacity-60")}>{children}</div>;
}

function Detail({ data }: { data: AdminCeremonyDetail }) {
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill status={data.status} />
          <span className="text-xs text-muted-foreground">{data.studio.name}</span>
        </div>
        <h3 className="text-xl font-extrabold">{data.title}</h3>
        <p className="text-sm text-muted-foreground">{formatDate(data.event_date)}</p>
        {data.description && <p className="text-sm whitespace-pre-line text-muted-foreground">{data.description}</p>}
      </div>

      <div className="grid grid-cols-3 gap-2 text-center">
        {[
          ["Rasm", data.media.photos],
          ["Video", data.media.videos],
          ["Hajm", formatBytes(data.media.ready_bytes)],
          ["Yuklanmoqda", data.media.uploading],
          ["Xato", data.media.failed],
          ["O'chirilgan", data.media.deleted],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl bg-muted/50 px-2 py-2.5">
            <p className="text-base font-extrabold tabular-nums">{value}</p>
            <p className="text-[11px] text-muted-foreground">{label}</p>
          </div>
        ))}
      </div>

      <Section title="Egalar">
        {data.owners.length === 0 && <p className="text-sm text-muted-foreground">Hali ega yo&apos;q</p>}
        {data.owners.map((o) => (
          <Row key={o.id} muted={o.status !== "ACCEPTED"}>
            <div className="min-w-0">
              <p className="truncate font-semibold">{o.user.full_name || "—"}</p>
              <p className="text-xs text-muted-foreground tabular-nums">{o.user.phone_masked ?? "—"}</p>
            </div>
            <span className="text-right text-xs text-muted-foreground">
              {OWNER_TYPES[o.owner_type] ?? o.owner_type} · {STATUS_WORDS[o.status] ?? o.status}
            </span>
          </Row>
        ))}
      </Section>

      <Section title="Takliflar">
        {data.invitations.length === 0 && <p className="text-sm text-muted-foreground">Taklif yo&apos;q</p>}
        {data.invitations.map((i) => (
          <Row key={i.id} muted={i.status !== "PENDING"}>
            <div className="min-w-0">
              <p className="font-semibold tabular-nums">
                {i.identifier_type === "PINFL" ? "JSHSHIR" : "Telefon"} {i.recipient_hint}
              </p>
              <p className="text-xs text-muted-foreground">
                {i.requested_role === "OWNER" ? "Ega" : "Ko'ruvchi"} · {formatDateTime(i.created_at)} · {i.send_count}× yuborilgan
              </p>
            </div>
            <span className="text-xs text-muted-foreground">{STATUS_WORDS[i.status] ?? i.status}</span>
          </Row>
        ))}
      </Section>

      <Section title="Ko'ruvchilar">
        {data.viewers.length === 0 && <p className="text-sm text-muted-foreground">Ko&apos;ruvchi yo&apos;q</p>}
        {data.viewers.map((v) => (
          <Row key={v.id} muted={v.status !== "ACCEPTED"}>
            <div className="min-w-0">
              <p className="truncate font-semibold">{v.user.full_name || "—"}</p>
              <p className="text-xs text-muted-foreground tabular-nums">{v.user.phone_masked ?? "—"}</p>
            </div>
            <span className="text-right text-xs text-muted-foreground">
              {STATUS_WORDS[v.status] ?? v.status}
              {v.expires_at && ` · ${formatDate(v.expires_at)} gacha`}
            </span>
          </Row>
        ))}
      </Section>

      <Section title="Tarix (audit)">
        {data.history.length === 0 && <p className="text-sm text-muted-foreground">Yozuv yo&apos;q</p>}
        {data.history.map((h) => (
          <div key={h.id} className="flex items-baseline justify-between gap-3 border-b border-border/60 py-1.5 text-xs last:border-b-0">
            <span className="min-w-0">
              <b>{h.action}</b> · {h.target_type.split(".").pop()} · <span className="text-muted-foreground">{h.actor_label || "tizim"}</span>
            </span>
            <span className="shrink-0 text-muted-foreground tabular-nums">{formatDateTime(h.created_at)}</span>
          </div>
        ))}
      </Section>
    </>
  );
}

function CeremoniesContent() {
  const list = useListState({ ordering: "-event_date", pageSize: 20 });
  const { data, error, isPending, refetch } = ceremoniesResource.useList(list.params);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const detail = ceremoniesResource.useDetail(viewingId);

  return (
    <>
      <PageHeader title="Marosimlar" crumb="Boshqaruv / Marosimlar" />
      <GlassCard className="p-4 sm:p-5">
        <ListToolbar
          search={list.search}
          onSearch={list.setSearch}
          placeholder="Marosim nomi yoki studiya"
          filters={FILTERS}
          values={list.filters}
          onFilter={list.setFilter}
          ordering={{ value: list.ordering, options: ORDERING, onChange: list.setOrdering }}
        />
      </GlassCard>

      {isPending ? (
        <GlassCard>
          <RowsSkeleton />
        </GlassCard>
      ) : error ? (
        <GlassCard>
          <ErrorState error={error} onRetry={() => refetch()} />
        </GlassCard>
      ) : data.results.length === 0 ? (
        <GlassCard>
          <EmptyState title={list.hasQuery ? "Hech narsa topilmadi" : "Hali marosimlar yo'q"} description="Studiyalar marosim yaratganda shu yerda ko'rinadi." />
        </GlassCard>
      ) : (
        <motion.ul key={JSON.stringify(list.params)} variants={listContainer(stagger.cards)} initial="initial" animate="animate" className="flex flex-col gap-3">
          {data.results.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => setViewingId(c.id)} className="block w-full text-left">
                <GlassCard className="flex flex-col gap-2 p-4 transition hover:shadow-lg sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2 font-bold">
                      <CalendarHeartIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="truncate">{c.title}</span>
                      <StatusPill status={c.status} />
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">{formatDate(c.event_date)}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="text-xs text-muted-foreground">{c.studio.name}</span>
                    <Counter icon={UsersIcon} value={c.owners_count} label="Egalar" />
                    <Counter icon={MailIcon} value={c.pending_invitations} label="Kutilayotgan takliflar" />
                    <Counter icon={VideoIcon} value={c.viewers_count} label="Ko'ruvchilar" />
                    <Counter icon={ImageIcon} value={`${c.media_count} · ${formatBytes(c.media_bytes)}`} label="Media" />
                  </div>
                </GlassCard>
              </button>
            </li>
          ))}
        </motion.ul>
      )}

      {data && data.count > 0 && (
        <Pagination page={data.page} totalPages={data.total_pages} count={data.count} pageSize={data.page_size} onPage={list.setPage} />
      )}

      <MotionDrawer open={Boolean(viewingId)} onOpenChange={(o) => !o && setViewingId(null)} title="Marosim tafsiloti">
        {detail.isPending ? (
          <RowsSkeleton />
        ) : detail.error ? (
          <ErrorState error={detail.error} onRetry={() => detail.refetch()} />
        ) : (
          <Detail data={detail.data as unknown as AdminCeremonyDetail} />
        )}
      </MotionDrawer>
    </>
  );
}

export default function CeremoniesPage() {
  return (
    <RequirePermission requires="super">
      <PageTransition>
        <CeremoniesContent />
      </PageTransition>
    </RequirePermission>
  );
}
