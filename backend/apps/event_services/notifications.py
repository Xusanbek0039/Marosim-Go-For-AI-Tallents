"""In-app notifications for provider members (the whole kortej / decor team).

A couple's new request and the couple's cancellation reach every active member of the provider, so
the leader and all partners see the order. Stored as ``backup.Notification`` rows (the project's one
notification table) and read through ``/api/v1/service-provider/notifications/``.
Sent after the surrounding transaction commits, so a rolled-back booking never notifies anyone.
"""

from django.db import transaction

from apps.backup.models import NotificationKind
from apps.backup.services import notify

from .models import ProviderMembership, ServiceBooking


def _members(provider_id):
    return [
        m.user
        for m in ProviderMembership.objects.filter(
            provider_id=provider_id, is_active=True, user__is_active=True, user__deleted_at__isnull=True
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
