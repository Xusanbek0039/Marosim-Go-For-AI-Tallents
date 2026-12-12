"use client";

import { CalendarDaysIcon, CheckIcon, InboxIcon, LockIcon, PhoneIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ErrorState } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { BOOKING_STATUS, hhmm, isoDate } from "@/features/schedule/api";
import { MonthGrid, MonthNav, useMonth } from "@/features/schedule/month-grid";
import { ApiError } from "@/lib/api/client";
import type { ServiceBooking } from "@/lib/api/types";
import { formatPhone } from "@/lib/format";
import { cn } from "@/lib/utils";

import { EVENT_TYPE_LABELS, useServiceBlockDay, useServiceBookingAction, useServiceCalendar, useServiceRequests } from "./api";

const fail = (e: unknown) => toast.error(e instanceof ApiError ? e.message : "Amal bajarilmadi");

function StatusPill({ status }: { status: ServiceBooking["status"] }) {
  return <span className={cn("inline-flex h-5 items-center rounded-full px-2 text-[11px] font-bold", BOOKING_STATUS[status].className)}>{BOOKING_STATUS[status].label}</span>;
}

function What({ b }: { b: ServiceBooking }) {
  const items = [b.package?.name, ...b.cars.map((c) => `${c.brand} ${c.model}`)].filter(Boolean).join(", ");
  const name = b.requester?.full_name || b.contact_name || (b.status === "BLOCKED" ? "Kun yopilgan" : "—");
  const phone = b.contact_phone || b.requester?.phone_number;
  return (
    <span className="min-w-0 truncate text-xs text-muted-foreground">
      {EVENT_TYPE_LABELS[b.event_type] ?? b.event_type}
      {b.start_time && ` · ${hhmm(b.start_time)}`}
      {items && ` · ${items}`} · {name}
      {phone && (
        <>
          {" · "}
          <PhoneIcon className="inline size-3" aria-hidden /> <span className="tabular-nums">{formatPhone(phone)}</span>
        </>
      )}
    </span>
  );
}

/** Panel view of one provider's orders: pending requests + month calendar (N orders a day). */
export function ServiceSchedule({ providerId, canManage }: { providerId: string; canManage: boolean }) {
  const month = useMonth();
  const calendar = useServiceCalendar(providerId, month.from, month.to);
  const requests = useServiceRequests(providerId);
  const act = useServiceBookingAction(providerId);
  const block = useServiceBlockDay(providerId);
  const [day, setDay] = useState<string | null>(null);

  const run = (id: string, action: "confirm" | "reject" | "cancel") =>
    act.mutate(
      { id, action },
      { onSuccess: () => toast.success(action === "confirm" ? "Tasdiqlandi" : action === "reject" ? "Rad etildi" : "Bekor qilindi"), onError: fail },
    );

  const data = calendar.data;
  const capacity = data?.daily_capacity ?? 1;
  const byDate = new Map<string, ServiceBooking[]>();
  for (const b of data?.bookings ?? []) byDate.set(b.date, [...(byDate.get(b.date) ?? []), b]);
  const today = isoDate(new Date());
  const dayRows = day ? (byDate.get(day) ?? []) : [];
  const dayBlocked = dayRows.some((b) => b.status === "BLOCKED");
  const dayConfirmed = dayRows.filter((b) => b.status === "CONFIRMED").length;

  return (
    <section className="flex flex-col gap-4">
      <h4 className="flex items-center gap-1.5 text-sm font-bold">
        <CalendarDaysIcon className="size-4" aria-hidden /> Buyurtmalar kalendari <span className="font-normal text-muted-foreground">(kuniga {capacity} ta)</span>
      </h4>

      <div className="flex flex-col gap-2 rounded-2xl border border-glass-border bg-muted/30 p-3">
        <p className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground uppercase">
          <InboxIcon className="size-3.5" aria-hidden /> Kutilayotgan so&apos;rovlar {requests.data ? `(${requests.data.length})` : ""}
        </p>
        {requests.isPending ? (
          <Skeleton className="h-12 rounded-xl" />
        ) : requests.error ? (
          <ErrorState error={requests.error} onRetry={() => requests.refetch()} />
        ) : requests.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">So&apos;rov yo&apos;q.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {requests.data.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-background/60 px-3 py-2 text-sm">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="font-semibold tabular-nums">{b.date}</span>
                  <What b={b} />
                </div>
                {canManage && (
                  <div className="flex gap-1">
                    <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => run(b.id, "reject")} aria-label="Rad etish">
                      <XIcon />
                    </Button>
                    <Button size="sm" disabled={act.isPending} onClick={() => run(b.id, "confirm")}>
                      <CheckIcon /> Tasdiqlash
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground">Kun ustiga bosing — buyurtmalar</span>
        <MonthNav month={month} />
      </div>
      {calendar.error ? (
        <ErrorState error={calendar.error} onRetry={() => calendar.refetch()} />
      ) : !data ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : (
        <MonthGrid
          month={month}
          selected={day}
          onSelect={setDay}
          dim={calendar.isFetching}
          render={(iso) => {
            const rows = byDate.get(iso) ?? [];
            const blocked = rows.some((b) => b.status === "BLOCKED");
            const taken = rows.filter((b) => b.status === "CONFIRMED").length;
            const asked = rows.filter((b) => b.status === "REQUESTED").length;
            const tone =
              iso < today
                ? "text-muted-foreground/50"
                : blocked || taken >= capacity
                  ? "bg-slate-500/20 text-muted-foreground"
                  : taken
                    ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                    : "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300";
            return { tone, caption: blocked ? "Yopiq" : taken ? `${taken}/${capacity}` : asked ? `${asked} so'rov` : undefined };
          }}
        />
      )}

      {day && data && (
        <div className="flex flex-col gap-2 rounded-2xl border border-glass-border p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-bold tabular-nums">{day}</p>
            {canManage && day >= today && !dayBlocked && dayConfirmed === 0 && (
              <Button size="sm" variant="ghost" disabled={block.isPending} onClick={() => block.mutate(day, { onSuccess: () => toast.success("Kun yopildi"), onError: fail })}>
                <LockIcon /> Kunni yopish
              </Button>
            )}
          </div>
          {dayRows.filter((b) => b.status !== "REJECTED" && b.status !== "CANCELLED").length === 0 ? (
            <p className="text-sm text-emerald-600 dark:text-emerald-300">Bo&apos;sh kun</p>
          ) : (
            dayRows
              .filter((b) => b.status !== "REJECTED" && b.status !== "CANCELLED")
              .map((b) => (
                <div key={b.id} className="flex items-center justify-between gap-2 rounded-xl bg-muted/50 px-3 py-2 text-sm">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <StatusPill status={b.status} />
                    <What b={b} />
                  </span>
                  {canManage && (
                    <span className="flex gap-1">
                      {b.status === "REQUESTED" ? (
                        <>
                          <Button size="sm" variant="ghost" disabled={act.isPending} onClick={() => run(b.id, "reject")}>
                            Rad etish
                          </Button>
                          <Button size="sm" variant="ghost" disabled={act.isPending} onClick={() => run(b.id, "confirm")}>
                            <CheckIcon /> Tasdiqlash
                          </Button>
                        </>
                      ) : (
                        <Button size="sm" variant="ghost" disabled={act.isPending} onClick={() => run(b.id, "cancel")}>
                          {b.status === "BLOCKED" ? "Ochish" : "Bekor qilish"}
                        </Button>
                      )}
                    </span>
                  )}
                </div>
              ))
          )}
        </div>
      )}
    </section>
  );
}
