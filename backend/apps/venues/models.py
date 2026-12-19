"""Venues (to'yxonalar), their halls and the people who run them.

Dependency direction: venues → accounts / core. Scheduling, pricing and bookings (Phases C–G)
will depend on this app, never the other way round.

* ``Venue`` — the business listed to the public (after admin approval, Phase E).
* ``VenueHall`` — a bookable room. Availability is kept per hall, so one hall being busy never
  blocks another hall of the same venue. Every venue gets a default hall on creation.
* ``VenueMembership`` — who works for the venue and what they may do there. A VENUE_OWNER account
  may be a member of several venues with different roles; ``User.role`` is only the account-type
  gate, the membership decides the data scope and the actions (``CAPABILITIES``).
"""

from decimal import Decimal

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import F, Q

from apps.accounts import phone as phone_utils
from apps.core.models import BaseModel, SoftDeleteModel

#: Money: Uzbek so'm, stored exactly (never float). 14 digits ≈ up to 999 billion so'm.
MONEY = {"max_digits": 14, "decimal_places": 2}


class Currency(models.TextChoices):
    UZS = "UZS", "O'zbek so'mi"


class Region(models.TextChoices):
    """Top-level administrative divisions of Uzbekistan (district stays free text)."""

    TASHKENT_CITY = "TASHKENT_CITY", "Toshkent shahri"
    TASHKENT = "TASHKENT", "Toshkent viloyati"
    ANDIJAN = "ANDIJAN", "Andijon viloyati"
    BUKHARA = "BUKHARA", "Buxoro viloyati"
    FERGANA = "FERGANA", "Farg'ona viloyati"
    JIZZAKH = "JIZZAKH", "Jizzax viloyati"
    KHOREZM = "KHOREZM", "Xorazm viloyati"
    NAMANGAN = "NAMANGAN", "Namangan viloyati"
    NAVOI = "NAVOI", "Navoiy viloyati"
    KASHKADARYA = "KASHKADARYA", "Qashqadaryo viloyati"
    KARAKALPAKSTAN = "KARAKALPAKSTAN", "Qoraqalpog'iston Respublikasi"
    SAMARKAND = "SAMARKAND", "Samarqand viloyati"
    SIRDARYO = "SIRDARYO", "Sirdaryo viloyati"
    SURKHANDARYA = "SURKHANDARYA", "Surxondaryo viloyati"


class VenueType(models.TextChoices):
    """``venue_type`` filter of the date search (Phase F)."""

    BANQUET_HALL = "BANQUET_HALL", "To'yxona"
    RESTAURANT = "RESTAURANT", "Restoran"
    CAFE = "CAFE", "Kafe"
    OUTDOOR = "OUTDOOR", "Ochiq maydon"
    OTHER = "OTHER", "Boshqa"


class PublicationStatus(models.TextChoices):
    """Whether the venue's calendar may be shown to the public. Changed only by the workflow (Phase E)."""

    PRIVATE = "PRIVATE", "Yopiq"
    PENDING_APPROVAL = "PENDING_APPROVAL", "Tasdiq kutilmoqda"
    APPROVED = "APPROVED", "Tasdiqlangan"
    REJECTED = "REJECTED", "Rad etilgan"
    SUSPENDED = "SUSPENDED", "To'xtatilgan"


def venue_upload_to(instance, filename):
    return f"venues/{filename}"


class Venue(BaseModel, SoftDeleteModel):
    name = models.CharField(max_length=150)
    description = models.TextField(max_length=4000, blank=True)
    venue_type = models.CharField(max_length=20, choices=VenueType.choices, default=VenueType.BANQUET_HALL)
    address = models.CharField(max_length=255)
    region = models.CharField(max_length=20, choices=Region.choices)
    district = models.CharField(max_length=100, blank=True)
    latitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        null=True,
        blank=True,
        validators=[MinValueValidator(Decimal("-90")), MaxValueValidator(Decimal("90"))],
    )
    longitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        null=True,
        blank=True,
        validators=[MinValueValidator(Decimal("-180")), MaxValueValidator(Decimal("180"))],
    )
    #: Public contact number of the business (E.164) — not a member's personal number.
    phone_number = models.CharField(max_length=16, blank=True, validators=[phone_utils.validate_e164])
    # Written only after ``core.uploads.process_image`` (re-encoded WEBP, metadata stripped).
    cover_image = models.ImageField(upload_to=venue_upload_to, null=True, blank=True)
    capacity_min = models.PositiveIntegerField(default=0)
    capacity_max = models.PositiveIntegerField()
    #: Starting price shown on the venue card; the real quote comes from the pricing engine (Phase D).
    base_price = models.DecimalField(**MONEY, validators=[MinValueValidator(Decimal("0"))])
    currency = models.CharField(max_length=3, choices=Currency.choices, default=Currency.UZS)
    #: Blocked by a (super) admin when False. Owners cannot change it.
    is_active = models.BooleanField(default=True)
    publication_status = models.CharField(
        max_length=20, choices=PublicationStatus.choices, default=PublicationStatus.PRIVATE
    )

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["is_active", "publication_status"]),
            models.Index(fields=["region", "district"]),
            models.Index(fields=["base_price"]),
        ]
        constraints = [
            models.CheckConstraint(condition=Q(capacity_max__gte=1), name="venues_venue_capacity_max_positive"),
            models.CheckConstraint(
                condition=Q(capacity_min__lte=F("capacity_max")), name="venues_venue_capacity_range"
            ),
            models.CheckConstraint(condition=Q(base_price__gte=0), name="venues_venue_base_price_non_negative"),
            models.CheckConstraint(condition=Q(currency="UZS"), name="venues_venue_currency_uzs"),
            models.CheckConstraint(
                condition=Q(latitude__isnull=True) | Q(latitude__gte=-90, latitude__lte=90),
                name="venues_venue_latitude_range",
            ),
            models.CheckConstraint(
                condition=Q(longitude__isnull=True) | Q(longitude__gte=-180, longitude__lte=180),
                name="venues_venue_longitude_range",
            ),
            models.CheckConstraint(
                condition=Q(phone_number="") | Q(phone_number__startswith="+"), name="venues_venue_phone_e164"
            ),
            models.CheckConstraint(
                condition=Q(publication_status__in=[s.value for s in PublicationStatus]),
                name="venues_venue_publication_status_valid",
            ),
        ]

    def __str__(self) -> str:
        return self.name


class VenueImage(BaseModel):
    """Gallery image of a venue (ordered). Processed like every other upload."""

    venue = models.ForeignKey(Venue, on_delete=models.CASCADE, related_name="images")
    image = models.ImageField(upload_to=venue_upload_to)
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["position", "created_at"]
        indexes = [models.Index(fields=["venue", "position"])]

    def __str__(self) -> str:
        return f"{self.venue_id} #{self.position}"


class HallPricingMode(models.TextChoices):
    """How a hall is priced (``apps/venues/pricing.py``)."""

    FIXED = "FIXED", "Butun zal uchun qat'iy narx"
    PER_GUEST = "PER_GUEST", "Kishi boshiga narx"


class VenueHall(BaseModel, SoftDeleteModel):
    """A bookable banquet hall. Scheduling (Phase C) attaches calendar entries to halls, not venues.

    Pricing: FIXED = a package price (``base_price``, else the venue's) for ``price_guests`` people (empty =
    ``capacity``); a party of N pays ``package × max(N, min_guests) / price_guests`` ("400 kishiga 13 mln" →
    300 kishi = 9,75 mln). PER_GUEST = ``rental_fee + price_per_guest × max(guests, min_guests)``.
    ``min_guests`` is also the smallest party a couple may request the hall for, in both modes.
    """

    venue = models.ForeignKey(Venue, on_delete=models.CASCADE, related_name="halls")
    name = models.CharField(max_length=100)
    capacity = models.PositiveIntegerField()
    #: Smallest guest count the hall can be booked for; 0 = no minimum.
    min_guests = models.PositiveIntegerField(default=0)
    pricing_mode = models.CharField(max_length=10, choices=HallPricingMode.choices, default=HallPricingMode.FIXED)
    #: FIXED only: how many guests ``base_price`` is for; ``None`` = the hall's ``capacity``.
    price_guests = models.PositiveIntegerField(null=True, blank=True)
    #: FIXED only. ``None`` = use the venue's ``base_price`` (the pricing engine resolves it, Phase D).
    base_price = models.DecimalField(**MONEY, null=True, blank=True, validators=[MinValueValidator(Decimal("0"))])
    #: PER_GUEST only: price per guest (menu + service); required in that mode.
    price_per_guest = models.DecimalField(**MONEY, null=True, blank=True, validators=[MinValueValidator(Decimal("0"))])
    #: PER_GUEST only: a flat hall fee added on top of the per-guest total (0 = none).
    rental_fee = models.DecimalField(**MONEY, default=Decimal("0"), validators=[MinValueValidator(Decimal("0"))])
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["created_at"]
        indexes = [models.Index(fields=["venue", "is_active"])]
        constraints = [
            models.UniqueConstraint(
                fields=["venue", "name"],
                condition=Q(deleted_at__isnull=True),
                name="venues_hall_name_unique_per_venue",
            ),
            models.CheckConstraint(condition=Q(capacity__gte=1), name="venues_hall_capacity_positive"),
            models.CheckConstraint(
                condition=Q(base_price__isnull=True) | Q(base_price__gte=0), name="venues_hall_base_price_non_negative"
            ),
            models.CheckConstraint(
                condition=Q(min_guests__lte=F("capacity")), name="venues_hall_min_guests_within_capacity"
            ),
            models.CheckConstraint(
                condition=Q(pricing_mode__in=["FIXED", "PER_GUEST"]), name="venues_hall_pricing_mode_valid"
            ),
            models.CheckConstraint(
                condition=~Q(pricing_mode="PER_GUEST") | Q(price_per_guest__isnull=False),
                name="venues_hall_per_guest_needs_price",
            ),
            models.CheckConstraint(
                condition=Q(price_per_guest__isnull=True) | Q(price_per_guest__gte=0),
                name="venues_hall_price_per_guest_non_negative",
            ),
            models.CheckConstraint(condition=Q(rental_fee__gte=0), name="venues_hall_rental_fee_non_negative"),
            models.CheckConstraint(
                condition=Q(price_guests__isnull=True) | Q(price_guests__gte=1),
                name="venues_hall_price_guests_positive",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.venue} · {self.name}"

    @property
    def is_per_guest(self) -> bool:
        return self.pricing_mode == HallPricingMode.PER_GUEST

    @property
    def package_guests(self) -> int:
        """FIXED: the guest count the hall's price is for (``price_guests``, else ``capacity``)."""
        return self.price_guests or self.capacity or 1

    @property
    def effective_base_price(self) -> Decimal:
        return self.base_price if self.base_price is not None else self.venue.base_price


class Capability(models.TextChoices):
    """What a venue member may do inside *their* venue. Checked by ``services.ensure_capability``."""

    VIEW = "VIEW", "Ko'rish"
    EDIT_PROFILE = "EDIT_PROFILE", "Profilni tahrirlash"
    MANAGE_HALLS = "MANAGE_HALLS", "Zallarni boshqarish"
    MANAGE_SCHEDULE = "MANAGE_SCHEDULE", "Kalendarni boshqarish"
    MANAGE_PRICING = "MANAGE_PRICING", "Narxlarni boshqarish"
    MANAGE_BOOKINGS = "MANAGE_BOOKINGS", "Bronlarni boshqarish (tasdiqlash / bekor qilish)"
    REQUEST_PUBLICATION = "REQUEST_PUBLICATION", "Ommaga chiqarish so'rovi"
    MANAGE_MEMBERS = "MANAGE_MEMBERS", "A'zolarni boshqarish"


class MembershipRole(models.TextChoices):
    OWNER = "OWNER", "Egasi"
    MANAGER = "MANAGER", "Menejer"
    SCHEDULER = "SCHEDULER", "Jadval yurituvchi"
    VIEWER = "VIEWER", "Kuzatuvchi"


_C = Capability
#: Single source of the membership → capability matrix (documented in docs/VENUE_AVAILABILITY.md).
CAPABILITIES: dict[str, frozenset[str]] = {
    MembershipRole.OWNER: frozenset(_C.values),
    MembershipRole.MANAGER: frozenset(
        {_C.VIEW, _C.EDIT_PROFILE, _C.MANAGE_HALLS, _C.MANAGE_SCHEDULE, _C.MANAGE_PRICING, _C.MANAGE_BOOKINGS}
    ),
    MembershipRole.SCHEDULER: frozenset({_C.VIEW, _C.MANAGE_SCHEDULE}),
    MembershipRole.VIEWER: frozenset({_C.VIEW}),
}


class VenueMembership(BaseModel):
    venue = models.ForeignKey(Venue, on_delete=models.CASCADE, related_name="memberships")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="venue_memberships")
    role = models.CharField(max_length=20, choices=MembershipRole.choices)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["created_at"]
        indexes = [models.Index(fields=["user", "is_active"]), models.Index(fields=["venue", "is_active"])]
        constraints = [
            models.UniqueConstraint(fields=["venue", "user"], name="venues_membership_unique"),
            models.CheckConstraint(
                condition=Q(role__in=[r.value for r in MembershipRole]), name="venues_membership_role_valid"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.venue} · {self.user} ({self.role})"

    @property
    def capabilities(self) -> frozenset[str]:
        return CAPABILITIES.get(self.role, frozenset()) if self.is_active else frozenset()


# --------------------------------------------------------------------- schedule
# User decision 2026-11-08: a hall's day is split into fixed *sessions* (smenalar) defined by the
# venue (default: Nahor / Kunduzgi / Kechki). A booking takes one session on one calendar date
# (Asia/Tashkent), so availability is a simple "is this (session, date) taken?" question.


class HallSession(BaseModel):
    """A recurring time slot of a hall (e.g. "Kechki" 18:00–23:00). Deactivated, never deleted."""

    hall = models.ForeignKey(VenueHall, on_delete=models.CASCADE, related_name="sessions")
    name = models.CharField(max_length=50)
    starts_at = models.TimeField()
    ends_at = models.TimeField()
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["starts_at", "created_at"]
        indexes = [models.Index(fields=["hall", "is_active"])]
        constraints = [
            models.CheckConstraint(condition=Q(ends_at__gt=F("starts_at")), name="venues_session_time_order"),
        ]

    def __str__(self) -> str:
        return f"{self.hall} · {self.name}"


#: Created for every new hall (and back-filled for existing ones by migration 0002).
DEFAULT_SESSIONS = (
    ("Nahor", "06:00", "10:00"),
    ("Kunduzgi", "12:00", "16:00"),
    ("Kechki", "18:00", "23:00"),
)


class BookingEventType(models.TextChoices):
    WEDDING = "WEDDING", "Nikoh to'yi"
    NAHOR = "NAHOR", "Nahorgi osh"
    ENGAGEMENT = "ENGAGEMENT", "Fotiha / unashtiruv"
    SUNNAT = "SUNNAT", "Sunnat to'yi"
    BESHIK = "BESHIK", "Beshik to'yi"
    BIRTHDAY = "BIRTHDAY", "Tug'ilgan kun"
    ANNIVERSARY = "ANNIVERSARY", "Yubiley"
    CORPORATE = "CORPORATE", "Korporativ"
    OTHER = "OTHER", "Boshqa"


class BookingStatus(models.TextChoices):
    REQUESTED = "REQUESTED", "So'rov yuborilgan"
    CONFIRMED = "CONFIRMED", "Tasdiqlangan"
    BLOCKED = "BLOCKED", "Yopiq (to'yxona)"
    REJECTED = "REJECTED", "Rad etilgan"
    CANCELLED = "CANCELLED", "Bekor qilingan"


#: Statuses that take the slot. REQUESTED does not: several couples may ask for the same evening,
#: the venue confirms one and the others are rejected automatically.
OCCUPYING_STATUSES = (BookingStatus.CONFIRMED, BookingStatus.BLOCKED)
OPEN_STATUSES = (BookingStatus.REQUESTED, *OCCUPYING_STATUSES)


class BookingSource(models.TextChoices):
    USER = "USER", "Foydalanuvchi so'rovi"
    VENUE = "VENUE", "To'yxona kiritgan"


class HallBooking(BaseModel):
    """One session of one hall on one date — a couple's request, a confirmed event or a closed slot."""

    hall = models.ForeignKey(VenueHall, on_delete=models.PROTECT, related_name="bookings")
    session = models.ForeignKey(HallSession, on_delete=models.PROTECT, related_name="bookings")
    date = models.DateField()
    status = models.CharField(max_length=12, choices=BookingStatus.choices)
    source = models.CharField(max_length=8, choices=BookingSource.choices)
    event_type = models.CharField(max_length=20, choices=BookingEventType.choices, default=BookingEventType.WEDDING)
    guest_count = models.PositiveIntegerField(null=True, blank=True)
    #: The couple's account (USER source). Venue-entered events have only the contact fields.
    requester = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, blank=True, related_name="hall_bookings"
    )
    contact_name = models.CharField(max_length=150, blank=True)
    contact_phone = models.CharField(max_length=16, blank=True)
    #: Written by the requester, visible to the venue.
    note = models.CharField(max_length=1000, blank=True)
    #: Venue-internal; never shown to the requester.
    venue_note = models.CharField(max_length=1000, blank=True)
    #: Server-side quote at request time (``pricing.quote``); later rule changes don't move it.
    quoted_price = models.DecimalField(**MONEY, null=True, blank=True)
    #: How ``quoted_price`` was reached: base price and the rules applied (ids, types, amounts).
    pricing_snapshot = models.JSONField(default=dict, blank=True)
    currency = models.CharField(max_length=3, choices=Currency.choices, default=Currency.UZS)
    decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    decided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["date", "session__starts_at"]
        indexes = [
            models.Index(fields=["hall", "date"]),
            models.Index(fields=["date", "status"]),
            models.Index(fields=["requester", "status"]),
        ]
        constraints = [
            # The double-booking guard: one occupying booking per (session, date), enforced by the DB.
            models.UniqueConstraint(
                fields=["session", "date"],
                condition=Q(status__in=["CONFIRMED", "BLOCKED"]),
                name="venues_booking_one_per_slot",
            ),
            models.UniqueConstraint(
                fields=["session", "date", "requester"],
                condition=Q(status="REQUESTED"),
                name="venues_booking_one_request_per_user_slot",
            ),
            models.CheckConstraint(
                condition=Q(status__in=[s.value for s in BookingStatus]), name="venues_booking_status_valid"
            ),
            models.CheckConstraint(
                condition=Q(guest_count__isnull=True) | Q(guest_count__gte=1), name="venues_booking_guests_positive"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.hall} · {self.date} · {self.session.name} ({self.status})"


# --------------------------------------------------------------------- pricing (Phase D)
# docs/VENUE_AVAILABILITY.md "Dinamik narx". The engine is ``apps/venues/pricing.py``.


class PricingRuleType(models.TextChoices):
    SPECIAL_DATE = "SPECIAL_DATE", "Maxsus sana"
    HOLIDAY = "HOLIDAY", "Bayram kunlari"
    SEASONAL = "SEASONAL", "Mavsum"
    WEEKEND = "WEEKEND", "Dam olish kunlari"
    WEEKDAY = "WEEKDAY", "Ish kunlari"
    DISCOUNT = "DISCOUNT", "Chegirma"


class DiscountKind(models.TextChoices):
    PERCENT = "PERCENT", "Foiz"
    AMOUNT = "AMOUNT", "Summa"


class VenuePricingRule(BaseModel):
    """A price for some dates (and optionally one hall / one session), or a discount on top of it."""

    venue = models.ForeignKey(Venue, on_delete=models.CASCADE, related_name="pricing_rules")
    #: ``None`` = every hall of the venue.
    hall = models.ForeignKey(VenueHall, on_delete=models.CASCADE, null=True, blank=True, related_name="pricing_rules")
    #: ``None`` = every session of the hall(s). Needs ``hall``.
    session = models.ForeignKey(
        HallSession, on_delete=models.CASCADE, null=True, blank=True, related_name="pricing_rules"
    )
    name = models.CharField(max_length=100)
    rule_type = models.CharField(max_length=16, choices=PricingRuleType.choices)
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    #: Days of the week the rule applies to (0 = Monday … 6 = Sunday); empty = every day.
    weekdays = models.JSONField(default=list, blank=True)
    #: The price itself, or for DISCOUNT the percent / sum taken off.
    amount = models.DecimalField(**MONEY, validators=[MinValueValidator(Decimal("0"))])
    discount_kind = models.CharField(max_length=8, choices=DiscountKind.choices, blank=True)
    priority = models.SmallIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["-priority", "-created_at"]
        indexes = [models.Index(fields=["venue", "is_active"])]
        constraints = [
            models.CheckConstraint(condition=Q(amount__gte=0), name="venues_pricing_amount_non_negative"),
            models.CheckConstraint(
                condition=Q(rule_type__in=[t.value for t in PricingRuleType]), name="venues_pricing_type_valid"
            ),
            models.CheckConstraint(
                condition=Q(start_date__isnull=True) | Q(end_date__isnull=True) | Q(end_date__gte=F("start_date")),
                name="venues_pricing_date_order",
            ),
            models.CheckConstraint(
                condition=Q(session__isnull=True) | Q(hall__isnull=False), name="venues_pricing_session_needs_hall"
            ),
            models.CheckConstraint(
                condition=(Q(rule_type="DISCOUNT") & ~Q(discount_kind=""))
                | (~Q(rule_type="DISCOUNT") & Q(discount_kind="")),
                name="venues_pricing_discount_kind",
            ),
            models.CheckConstraint(
                condition=~Q(discount_kind="PERCENT") | Q(amount__lte=100), name="venues_pricing_percent_max"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.venue} · {self.name} ({self.rule_type})"


# --------------------------------------------------------------- publication (Phase E)
class PublicationRequestStatus(models.TextChoices):
    PENDING = "PENDING", "Ko'rib chiqilmoqda"
    APPROVED = "APPROVED", "Tasdiqlandi"
    REJECTED = "REJECTED", "Rad etildi"
    WITHDRAWN = "WITHDRAWN", "Qaytarib olindi"


class VenuePublicationRequest(BaseModel):
    """One "show my venue to the public" request and the admin's decision (history is kept)."""

    venue = models.ForeignKey(Venue, on_delete=models.CASCADE, related_name="publication_requests")
    #: ``None`` = opened automatically (an approved venue changed its public profile).
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    note = models.CharField(max_length=1000, blank=True)
    #: Public fields that changed, for an automatic re-approval request.
    changed_fields = models.JSONField(default=list, blank=True)
    status = models.CharField(
        max_length=10, choices=PublicationRequestStatus.choices, default=PublicationRequestStatus.PENDING
    )
    decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    decided_at = models.DateTimeField(null=True, blank=True)
    decision_note = models.CharField(max_length=1000, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["venue", "status"])]
        constraints = [
            models.UniqueConstraint(
                fields=["venue"], condition=Q(status="PENDING"), name="venues_one_pending_publication_request"
            ),
            models.CheckConstraint(
                condition=Q(status__in=[s.value for s in PublicationRequestStatus]),
                name="venues_publication_request_status_valid",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.venue} · {self.status}"
