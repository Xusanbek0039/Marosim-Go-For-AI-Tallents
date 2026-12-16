"""Publication workflow (Phase E, docs/VENUE_AVAILABILITY.md).

PRIVATE / REJECTED ──(member with REQUEST_PUBLICATION: ``request``)──► PENDING_APPROVAL
PENDING_APPROVAL ──(``withdraw``)──► PRIVATE
PENDING_APPROVAL ──(admin with ``venues.publish``: ``decide``)──► APPROVED / REJECTED
APPROVED ──(admin)──► SUSPENDED;  SUSPENDED ──(admin)──► APPROVED
APPROVED ──(a member changes a public field: ``reapprove_if_needed``)──► PENDING_APPROVAL

Every request and decision is a ``VenuePublicationRequest`` row (history) plus an audit entry.
"""

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.audit.services import AuditAction, record

from .models import PublicationRequestStatus, PublicationStatus, Venue, VenuePublicationRequest

PS, RS = PublicationStatus, PublicationRequestStatus
#: Fields the public sees on the card / search; changing one sends an approved venue back to review
#: (user decision 2026-11-07). Calendar, halls' sessions and bookings never do.
PUBLIC_FIELDS = (
    "name",
    "address",
    "region",
    "district",
    "base_price",
    "capacity_min",
    "capacity_max",
    "venue_type",
    "latitude",
    "longitude",
    "cover_image",
)
REQUESTABLE = (PS.PRIVATE, PS.REJECTED)


def _set_status(venue: Venue, value: str) -> None:
    venue.publication_status = value
    Venue.objects.filter(pk=venue.pk).update(publication_status=value, updated_at=timezone.now())


def missing_requirements(venue: Venue) -> list[str]:
    """What a venue still needs before an admin can review it (shown to the owner as is)."""
    missing = []
    if not venue.phone_number:
        missing.append("Aloqa telefon raqamini kiriting.")
    if not venue.halls.filter(deleted_at__isnull=True, is_active=True).exists():
        missing.append("Kamida bitta faol zal bo'lishi kerak.")
    if not venue.cover_image and not venue.images.exists():
        missing.append("Muqova yoki kamida bitta rasm yuklang.")
    return missing


@transaction.atomic
def request(http_request, user, venue: Venue, note: str = "") -> VenuePublicationRequest:
    venue = Venue.objects.select_for_update().get(pk=venue.pk)
    if venue.publication_status not in REQUESTABLE:
        raise ValidationError(
            {"publication_status": [f"Hozirgi holatda ({venue.get_publication_status_display()}) so'rov yuborilmaydi."]}
        )
    missing = missing_requirements(venue)
    if missing:
        raise ValidationError({"requirements": missing})
    before = venue.publication_status
    row = VenuePublicationRequest.objects.create(venue=venue, requested_by=user, note=note)
    _set_status(venue, PS.PENDING_APPROVAL)
    record(http_request, AuditAction.UPDATE, venue, changes={"publication_status": [before, PS.PENDING_APPROVAL]})
    return row


@transaction.atomic
def withdraw(http_request, venue: Venue) -> Venue:
    venue = Venue.objects.select_for_update().get(pk=venue.pk)
    if venue.publication_status != PS.PENDING_APPROVAL:
        raise ValidationError({"publication_status": ["Faqat ko'rib chiqilayotgan so'rovni qaytarib olish mumkin."]})
    VenuePublicationRequest.objects.filter(venue=venue, status=RS.PENDING).update(
        status=RS.WITHDRAWN, decided_at=timezone.now(), updated_at=timezone.now()
    )
    _set_status(venue, PS.PRIVATE)
    record(http_request, AuditAction.UPDATE, venue, changes={"publication_status": [PS.PENDING_APPROVAL, PS.PRIVATE]})
    return venue


def close_pending(http_request, venue: Venue, new_status: str, note: str = "") -> None:
    """An admin changed the status: the open request (if any) gets the decision.

    A rejection or suspension without an open request still gets a history row, so the owner
    can read the reason.
    """
    if new_status == PS.PENDING_APPROVAL:
        return
    outcome = {PS.APPROVED: RS.APPROVED, PS.REJECTED: RS.REJECTED}.get(new_status, RS.WITHDRAWN)
    admin, now = getattr(http_request, "user", None), timezone.now()
    closed = VenuePublicationRequest.objects.filter(venue=venue, status=RS.PENDING).update(
        status=outcome, decided_by=admin, decided_at=now, decision_note=note, updated_at=now
    )
    if not closed and new_status in (PS.REJECTED, PS.SUSPENDED):
        VenuePublicationRequest.objects.create(
            venue=venue,
            status=RS.REJECTED,
            decided_by=admin,
            decided_at=now,
            decision_note=note or ("To'xtatildi." if new_status == PS.SUSPENDED else ""),
        )


def reapprove_if_needed(http_request, venue: Venue, changes: dict) -> bool:
    """Called after a member edit: an approved venue whose public profile changed goes back to review."""
    changed = sorted(field for field in changes if field in PUBLIC_FIELDS)
    if venue.publication_status != PS.APPROVED or not changed:
        return False
    VenuePublicationRequest.objects.create(
        venue=venue, requested_by=None, changed_fields=changed, note="Ommaviy ma'lumot o'zgardi — qayta tasdiq."
    )
    _set_status(venue, PS.PENDING_APPROVAL)
    record(
        http_request,
        AuditAction.UPDATE,
        venue,
        changes={"publication_status": [PS.APPROVED, PS.PENDING_APPROVAL], "reason": changed},
    )
    return True
