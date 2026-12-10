"""Business rules of invitation cards: slugs, limits, publishing, RSVP and the public link."""

import secrets
import string

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Count, F, Q, Sum
from django.utils import timezone
from django.utils.text import slugify
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from apps.audit.services import AuditAction, record

from .models import MAX_CARDS_PER_USER, MAX_RSVPS_PER_CARD, Attendance, CardStatus, InvitationCard, InvitationRsvp

SLUG_ALPHABET = string.ascii_lowercase + string.digits
# Uzbek letters slugify would drop or mangle: o' / g' (any apostrophe), sh / ch stay as typed.
_APOSTROPHES = str.maketrans({c: "" for c in "'`ʻʼ‘’"})


def _slug_base(card: InvitationCard) -> str:
    names = [card.groom_name, card.bride_name] if card.is_couple else [card.celebrant_name]
    base = slugify("-".join(n.translate(_APOSTROPHES) for n in names if n))[:50].strip("-")
    return base or "taklifnoma"


def assign_slug(card: InvitationCard) -> None:
    """``<names>-<6 random chars>``: readable, unguessable enough, collision-checked."""
    base = _slug_base(card)
    for _ in range(8):
        slug = f"{base}-{''.join(secrets.choice(SLUG_ALPHABET) for _ in range(6))}"
        if not InvitationCard.objects.filter(slug=slug).exists():
            card.slug = slug
            return
    raise ValidationError("Havola yaratib bo'lmadi, qaytadan urinib ko'ring.")


def create_card(request, owner, data: dict) -> InvitationCard:
    if InvitationCard.objects.filter(owner=owner).count() >= MAX_CARDS_PER_USER:
        raise ValidationError(f"Ko'pi bilan {MAX_CARDS_PER_USER} ta taklifnoma yaratish mumkin.")
    card = InvitationCard(owner=owner, **data)
    for attempt in range(3):
        assign_slug(card)
        try:
            with transaction.atomic():
                card.save()
            break
        except IntegrityError:  # two requests drew the same slug at once
            if attempt == 2:
                raise
    record(request, AuditAction.CREATE, card, changes={"design": card.design, "event_date": str(card.event_date)})
    return card


def set_published(request, card: InvitationCard, published: bool) -> InvitationCard:
    new = CardStatus.PUBLISHED if published else CardStatus.DRAFT
    if card.status != new:
        old = card.status
        card.status = new
        if published and card.published_at is None:
            card.published_at = timezone.now()
        card.save(update_fields=["status", "published_at", "updated_at"])
        record(request, AuditAction.UPDATE, card, changes={"status": [old, new]})
    return card


def delete_card(request, card: InvitationCard) -> None:
    label = str(card)
    if card.cover_image:
        card.cover_image.delete(save=False)
    record(request, AuditAction.DELETE, card, target_label=label)
    card.delete()


def public_card(slug: str) -> InvitationCard:
    card = InvitationCard.objects.filter(slug=slug, status=CardStatus.PUBLISHED).first()
    if card is None:
        raise NotFound("Taklifnoma topilmadi yoki hali e'lon qilinmagan.")
    return card


def add_rsvp(card: InvitationCard, data: dict) -> InvitationRsvp:
    if not card.rsvp_enabled:
        raise PermissionDenied("Bu taklifnomada javob yuborish o'chirilgan.")
    if card.rsvps.count() >= MAX_RSVPS_PER_CARD:
        raise PermissionDenied("Bu taklifnomaga javoblar soni chegaraga yetdi.")
    if data.get("attendance") == Attendance.NO:
        data["guests_count"] = 1
    return InvitationRsvp.objects.create(card=card, **data)


def count_view(card: InvitationCard) -> None:
    InvitationCard.objects.filter(pk=card.pk).update(view_count=F("view_count") + 1)


def rsvp_summary(card: InvitationCard) -> dict:
    agg = card.rsvps.aggregate(
        yes=Count("id", filter=Q(attendance=Attendance.YES)),
        no=Count("id", filter=Q(attendance=Attendance.NO)),
        maybe=Count("id", filter=Q(attendance=Attendance.MAYBE)),
        guests=Sum("guests_count", filter=Q(attendance=Attendance.YES)),
    )
    return {**agg, "guests": agg["guests"] or 0}


def public_path(card: InvitationCard) -> str:
    return f"/t/{card.slug}/"


def absolute_url(request, path: str) -> str:
    base = getattr(settings, "INVITATION_PUBLIC_BASE_URL", "")
    if base:
        return f"{base}{path}"
    return request.build_absolute_uri(path) if request is not None else path
