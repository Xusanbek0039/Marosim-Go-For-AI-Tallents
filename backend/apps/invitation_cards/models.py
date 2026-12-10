"""Digital invitation cards (e-taklifnoma) with guest RSVP.

A USER designs a card (one of the designs in ``designs.py``), publishes it and shares the
public link ``/t/<slug>/``. Guests open it without an account and answer (RSVP); the owner
sees the answers in the cabinet / mobile app. A draft is visible only through its
``preview_token`` link, which the owner alone receives.
"""

import secrets

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

from apps.ceremonies.models import EventType
from apps.core.models import BaseModel

from .designs import DESIGN_CHOICES

#: Events whose card names a couple (groom & bride); the rest name one celebrant / family.
COUPLE_EVENTS = frozenset({EventType.WEDDING, EventType.ENGAGEMENT})
MAX_CARDS_PER_USER = 20
MAX_RSVPS_PER_CARD = 1000


def cover_upload_to(instance, filename):
    return f"invitation_cards/covers/{filename}"


def new_preview_token() -> str:
    return secrets.token_urlsafe(18)


class CardStatus(models.TextChoices):
    DRAFT = "DRAFT", "Qoralama"
    PUBLISHED = "PUBLISHED", "E'lon qilingan"


class InvitationCard(BaseModel):
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="invitation_cards")
    design = models.CharField(max_length=20, choices=DESIGN_CHOICES)
    event_type = models.CharField(max_length=20, choices=EventType.choices, default=EventType.WEDDING)
    groom_name = models.CharField(max_length=60, blank=True)
    bride_name = models.CharField(max_length=60, blank=True)
    celebrant_name = models.CharField(max_length=60, blank=True)
    event_date = models.DateField()
    event_time = models.TimeField(null=True, blank=True)
    venue_name = models.CharField(max_length=160, blank=True)
    venue_address = models.CharField(max_length=255, blank=True)
    map_url = models.URLField(max_length=500, blank=True)
    message = models.TextField(max_length=1500, blank=True)
    hosts = models.CharField(max_length=160, blank=True, help_text="Masalan: Hurmat bilan, Karimovlar oilasi")
    # Written only after ``core.uploads.process_image`` (re-encoded WEBP, metadata stripped).
    cover_image = models.ImageField(upload_to=cover_upload_to, null=True, blank=True)
    show_countdown = models.BooleanField(default=True)
    rsvp_enabled = models.BooleanField(default=True)
    status = models.CharField(max_length=10, choices=CardStatus.choices, default=CardStatus.DRAFT)
    slug = models.SlugField(max_length=80, unique=True, editable=False)
    preview_token = models.CharField(max_length=32, default=new_preview_token, editable=False)
    view_count = models.PositiveIntegerField(default=0, editable=False)
    published_at = models.DateTimeField(null=True, blank=True, editable=False)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["owner", "-created_at"])]

    def __str__(self) -> str:
        return f"{self.display_names} ({self.event_date})"

    @property
    def is_couple(self) -> bool:
        return self.event_type in COUPLE_EVENTS

    @property
    def display_names(self) -> str:
        if self.is_couple:
            return " & ".join(n for n in (self.groom_name, self.bride_name) if n)
        return self.celebrant_name

    @property
    def is_published(self) -> bool:
        return self.status == CardStatus.PUBLISHED


class Attendance(models.TextChoices):
    YES = "YES", "Qatnashaman"
    NO = "NO", "Qatnasha olmayman"
    MAYBE = "MAYBE", "Hali aniq emas"


class InvitationRsvp(BaseModel):
    card = models.ForeignKey(InvitationCard, on_delete=models.CASCADE, related_name="rsvps")
    guest_name = models.CharField(max_length=80)
    phone_number = models.CharField(max_length=20, blank=True)
    attendance = models.CharField(max_length=5, choices=Attendance.choices)
    guests_count = models.PositiveSmallIntegerField(default=1, validators=[MinValueValidator(1), MaxValueValidator(10)])
    note = models.TextField(max_length=500, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.guest_name}: {self.attendance}"
