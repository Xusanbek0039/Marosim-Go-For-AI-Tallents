"""In-app notifications for provider members (the whole kortej / decor team).

A couple's new request and the couple's cancellation reach every active member of the provider, so
the leader and all partners see the order. Stored as ``backup.Notification`` rows (the project's one
notification table) and read through ``/api/v1/service-provider/notifications/``.
Sent after the surrounding transaction commits, so a rolled-back booking never notifies anyone.
"""

from django.db import transaction

from apps.backup.models import NotificationKind
from apps.backup.services import notify

from .models import JoinRequestStatus, MembershipRole, ProviderJoinRequest, ProviderMembership, ServiceBooking


def _members(provider_id, **only):
    return [
        m.user
        for m in ProviderMembership.objects.filter(
            provider_id=provider_id, is_active=True, user__is_active=True, user__deleted_at__isnull=True, **only
        ).select_related("user")
    ]


def _when(booking: ServiceBooking) -> str:
    text = booking.date.strftime("%d.%m.%Y")
    if booking.start_time:
        text += f" {booking.start_time.strftime('%H:%M')}"
    return text


def _send(booking: ServiceBooking, event: str, title: str, body: str) -> None:
    link = f"/providers/{booking.provider_id}?booking={booking.pk}"
    for user in _members(booking.provider_id):
        notify(user, NotificationKind.INFO, title, body[:600], link=link, key=f"svc-booking:{booking.pk}:{event}")


def booking_requested(booking: ServiceBooking) -> None:
    def run():
        body = f"{booking.contact_name or 'Mijoz'} — {_when(booking)}"
        if booking.address:
            body += f", {booking.address}"
        if booking.note:
            body += f". Izoh: {booking.note}"
        _send(booking, "requested", f"Yangi buyurtma: {booking.provider.name}", body)

    transaction.on_commit(run)


def booking_cancelled_by_requester(booking: ServiceBooking) -> None:
    def run():
        body = f"{booking.contact_name or 'Mijoz'} {_when(booking)} sanasidagi buyurtmani bekor qildi."
        _send(booking, "cancelled", f"Buyurtma bekor qilindi: {booking.provider.name}", body)

    transaction.on_commit(run)


# ------------------------------------------------------------- team membership
def join_requested(join: ProviderJoinRequest) -> None:
    def run():
        who = join.user.full_name or join.user.phone_number or "Foydalanuvchi"
        for owner in _members(join.provider_id, role=MembershipRole.OWNER):
            notify(
                owner,
                NotificationKind.INFO,
                f"Guruhga qo'shilish so'rovi: {join.provider.name}",
                f"{who} guruhingizga qo'shilmoqchi.",
                link=f"/providers/{join.provider_id}?tab=members",
                key=f"svc-join:{join.pk}:requested",
            )

    transaction.on_commit(run)


def join_decided(join: ProviderJoinRequest) -> None:
    approved = join.status == JoinRequestStatus.APPROVED

    def run():
        notify(
            join.user,
            NotificationKind.INFO,
            f"{join.provider.name}: so'rovingiz {'qabul qilindi' if approved else 'rad etildi'}",
            "Endi guruh buyurtmalarini ko'ra olasiz." if approved else "",
            link=f"/providers/{join.provider_id}" if approved else "",
            key=f"svc-join:{join.pk}:decided",
        )

    transaction.on_commit(run)


def ownership_transferred(provider, new_owner) -> None:
    def run():
        notify(
            new_owner,
            NotificationKind.INFO,
            f"Siz endi «{provider.name}» guruhining boshqaruvchisisiz",
            "Guruh boshqaruvi sizga o'tkazildi.",
            link=f"/providers/{provider.pk}",
        )

    transaction.on_commit(run)
