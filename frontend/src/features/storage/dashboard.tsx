"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { ErrorState, GlassCard, Pagination, RowsSkeleton } from "@/components/common";
import { Skeleton } from "@/components/ui/skeleton";
import { formatBytes } from "@/features/ceremonies/api";
import { api } from "@/lib/api/client";
import type { Paginated } from "@/lib/api/types";
import { formatDate, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

interface StorageStats {
  totals: { ready_files: number; ready_bytes: number; photos: number; videos: number; uploading: number; failed: number; expired: number; deleted: number };
  failed_last_7_days: number;
  trend: { date: string; files: number; bytes: number }[];
  top_studios: { id: string; name: string; files: number; bytes: number }[];
  watermark: { pending: number; processing: number; failed: number };
}

interface QueueItem {
  id: string;
  kind: "PHOTO" | "VIDEO";
  status: "UPLOADING" | "FAILED" | "EXPIRED";
  original_name: string;
  size_bytes: number;
  ceremony: { id: string; name: string };
  studio: { id: string; name: string };
  uploaded_by: string | null;
  error_code: string;
  session_expires_at: string | null;
  created_at: string;
}

const QUEUE_STATUS: Record<QueueItem["status"], { label: string; className: string }> = {
  UPLOADING: { label: "Yuklanmoqda", className: "bg-sky-500/14 text-sky-700 dark:text-sky-300" },
  FAILED: { label: "Xato", className: "bg-red-500/14 text-red-700 dark:text-red-300" },
  EXPIRED: { label: "Muddati o'tgan", className: "bg-amber-500/16 text-amber-700 dark:text-amber-300" },
};

function Tile({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-2xl bg-muted/50 px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-xl font-extrabold tabular-nums">{value}</p>
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** 14 days of completed uploads: one series, one hue, hover tooltip per bar, table for screen readers. */
function Trend({ days }: { days: StorageStats["trend"] }) {
  const max = Math.max(1, ...days.map((d) => d.files));
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-bold">Oxirgi 14 kunda yuklangan fayllar</p>
      <div className="flex h-28 items-end gap-[2px]" aria-hidden>
        {days.map((d) => (
          <div key={d.date} className="group relative flex h-full flex-1 items-end">
            <div
              className="w-full rounded-t-[4px] bg-primary/80 transition-colors group-hover:bg-primary"
              style={{ height: d.files ? `${Math.max(4, (d.files / max) * 100)}%` : "2px", opacity: d.files ? 1 : 0.25 }}
            />
            <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 rounded-lg bg-popover px-2 py-1 text-[11px] whitespace-nowrap text-popover-foreground shadow group-hover:block">
              {formatDate(d.date)}: <b className="tabular-nums">{d.files}</b> fayl · {formatBytes(d.bytes)}
            </div>
          </div>
        ))}
      </div>
      <div className="flex justify-between text-[11px] text-muted-foreground tabular-nums">
        <span>{formatDate(days[0]?.date)}</span>
        <span>{formatDate(days[days.length - 1]?.date)}</span>
      </div>
      <table className="sr-only">
        <caption>Kunlik yuklashlar</caption>
        <thead>
          <tr>
            <th>Sana</th>
            <th>Fayllar</th>
            <th>Hajm</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.date}>
              <td>{formatDate(d.date)}</td>
              <td>{d.files}</td>
              <td>{formatBytes(d.bytes)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function StorageDashboard() {
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ["storage", "stats"],
    queryFn: ({ signal }) => api.get<StorageStats>("/admin/storage/stats/", undefined, signal),
  });
  if (isPending) return <Skeleton className="h-64 rounded-3xl" />;
  if (error)
    return (
      <GlassCard>
        <ErrorState error={error} onRetry={() => refetch()} />
      </GlassCard>
    );
  const t = data.totals;
  return (
    <GlassCard className="flex flex-col gap-5 p-5 sm:p-6">
      <div>
        <h2 className="text-lg font-bold">Saqlash statistikasi</h2>
        <p className="text-sm text-muted-foreground">Ma&apos;lumotlar bazasidagi hisob: Drive&apos;ga yakunlangan yuklashlar hajmi.</p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile label="Jami hajm" value={formatBytes(t.ready_bytes)} hint={`${t.ready_files} fayl`} />
        <Tile label="Rasm / video" value={`${t.photos} / ${t.videos}`} />
        <Tile label="Yuklanmoqda" value={t.uploading} />
        <Tile label="Xato (7 kun)" value={data.failed_last_7_days} hint={`Jami xato ${t.failed}, muddati o'tgan ${t.expired}`} />
      </div>
      <Trend days={data.trend} />
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="flex flex-col gap-2">
          <p className="text-sm font-bold">Eng ko&apos;p joy egallagan studiyalar</p>
          {data.top_studios.length === 0 && <p className="text-sm text-muted-foreground">Hali yuklangan fayl yo&apos;q</p>}
          {data.top_studios.map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-3 rounded-2xl bg-muted/50 px-3.5 py-2 text-sm">
              <span className="truncate font-semibold">{s.name}</span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {s.files} fayl · <b className="text-foreground">{formatBytes(s.bytes)}</b>
              </span>
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-sm font-bold">Video logo (watermark) navbati</p>
          <div className="grid grid-cols-3 gap-2">
            <Tile label="Navbatda" value={data.watermark.pending} />
            <Tile label="Tayyorlanmoqda" value={data.watermark.processing} />
            <Tile label="Xato" value={data.watermark.failed} />
          </div>
        </div>
      </div>
    </GlassCard>
  );
}

export function UploadQueue() {
  const [status, setStatus] = useState<QueueItem["status"] | "">("");
  const [page, setPage] = useState(1);
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ["storage", "uploads", status, page],
    queryFn: ({ signal }) => api.get<Paginated<QueueItem>>("/admin/storage/uploads/", { status, page, page_size: 20 }, signal),
    placeholderData: keepPreviousData,
  });
  return (
    <GlassCard className="flex flex-col gap-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Yuklash navbati</h2>
          <p className="text-sm text-muted-foreground">Ochiq, xato bilan tugagan va sessiyasi o&apos;tgan yuklashlar.</p>
        </div>
        <div className="flex gap-1" role="group" aria-label="Holat bo'yicha">
          {(["", "UPLOADING", "FAILED", "EXPIRED"] as const).map((s) => (
            <button
              key={s || "all"}
              type="button"
              aria-pressed={status === s}
              onClick={() => (setStatus(s), setPage(1))}
              className={cn(
                "rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors",
                status === s ? "bg-primary text-primary-foreground" : "bg-muted/60 text-muted-foreground hover:text-foreground",
              )}
            >
              {s ? QUEUE_STATUS[s].label : "Hammasi"}
            </button>
          ))}
        </div>
      </div>
      {isPending ? (
        <RowsSkeleton rows={4} />
      ) : error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : data.results.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Navbat bo&apos;sh</p>
      ) : (
        <ul className="flex flex-col">
          {data.results.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-3 border-t border-border/60 py-2.5 text-sm first:border-t-0">
              <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", QUEUE_STATUS[m.status].className)}>{QUEUE_STATUS[m.status].label}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{m.original_name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {m.studio.name} · {m.ceremony.name}
                  {m.uploaded_by && ` · ${m.uploaded_by}`}
                  {m.error_code && ` · ${m.error_code}`}
                </p>
              </div>
              <span className="text-right text-xs text-muted-foreground tabular-nums">
                {formatBytes(m.size_bytes)}
                <br />
                {formatDateTime(m.created_at)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {data && data.count > 0 && (
        <Pagination page={data.page} totalPages={data.total_pages} count={data.count} pageSize={data.page_size} onPage={setPage} />
      )}
    </GlassCard>
  );
}
