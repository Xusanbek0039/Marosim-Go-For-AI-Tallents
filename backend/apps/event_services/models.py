"""Event services (xizmatlar): Kortej, kelin-kuyov uyi dekoratsiyasi, tug'ilgan kun dekoratsiyasi.

User decision 2026-12-12: these are businesses like venues — a SERVICE_PROVIDER account runs them
from its own cabinet (``frontend-xizmat``), the admin panel approves their publication, couples book
them for a date, and the business pays a mandatory monthly fee (``subscriptions``, audience SERVICE).

Dependency direction: event_services → venues (shared Region / PublicationStatus / money) → accounts.

* ``ServiceProvider`` — the business shown in the public catalog after admin approval. One provider
  offers one ``category``; a decorator may also offer the other decor kind (``extra_category``:
  wedding-home decor + birthday decor in one business). Kortej is never combined with decor —
  a company that does both opens two providers.
* ``ServicePackage`` — what is sold: a fixed-price package (decor) or an hourly one (kortej). A package
  of a two-kind decorator may name the kind it is for (``category``; blank = both).
* ``KortejCar`` — the cars of a kortej provider, each with its own hourly price and ``features``
  (sirena, migalka…). The provider's leader (OWNER / MANAGER) adds every car of the group.
* ``ProviderMembership`` — who works for the provider and what they may do there (``CAPABILITIES``).
* ``ProviderJoinRequest`` — a SERVICE_PROVIDER account asks to join a team by its 6-digit
  ``ServiceProvider.join_code``; an OWNER approves or rejects it.
* ``ServiceBooking`` — a couple's request for a date, the provider's own order or a closed day.
  A kortej group serves one order a day (user decision 2026-12-14): the couple says how many cars
  and which extras (``cars_needed``, ``required_features``); every member adds their own car.
  A provider serves at most ``daily_capacity`` orders a day (number of teams); a car can be in only
  one confirmed kortej a day.
"""

from decimal import Decimal

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import Q

from apps.accounts import phone as phone_utils
from apps.core.models import BaseModel, SoftDeleteModel
from apps.venues.models import MONEY, Currency, PublicationStatus, Region

__all__ = ["Currency", "PublicationStatus", "Region"]


class ServiceCategory(models.TextChoices):
    KORTEJ = "KORTEJ", "Kortej"
    HOME_DECOR = "HOME_DECOR", "Kelin-kuyov uyi dekoratsiyasi"
    BIRTHDAY_DECOR = "BIRTHDAY_DECOR", "Tug'ilgan kun dekoratsiyasi"


def provider_upload_to(instance, filename):
    return f"services/{filename}"


#: Decor kinds one business may combine (``ServiceProvider.extra_category``).
DECOR_CATEGORIES = (ServiceCategory.HOME_DECOR, ServiceCategory.BIRTHDAY_DECOR)
DECOR = ["HOME_DECOR", "BIRTHDAY_DECOR"]


class ServiceProvider(BaseModel, SoftDeleteModel):
    name = models.CharField(max_length=150)
    category = models.CharField(max_length=20, choices=ServiceCategory.choices)
    #: The second decor kind a decorator also offers ("" = none). Only HOME_DECOR + BIRTHDAY_DECOR combine.
    extra_category = models.CharField(max_length=20, choices=ServiceCategory.choices, blank=True, default="")
    description = models.TextField(max_length=4000, blank=True)
    address = models.CharField(max_length=255, blank=True)
    region = models.CharField(max_length=20, choices=Region.choices)
    district = models.CharField(max_length=100, blank=True)
    #: Public contact number of the business (E.164) — not a member's personal number.
    phone_number = models.CharField(max_length=16, blank=True, validators=[phone_utils.validate_e164])
    # Written only after ``core.uploads.process_image`` (re-encoded WEBP, metadata stripped).
    cover_image = models.ImageField(upload_to=provider_upload_to, null=True, blank=True)
    #: "from" price on the catalog card; the real quote comes from the chosen package / cars.
    base_price = models.DecimalField(**MONEY, validators=[MinValueValidator(Decimal("0"))])
    currency = models.CharField(max_length=3, choices=Currency.choices, default=Currency.UZS)
    #: How many orders the provider can serve on one day (teams / kortej sets).
    daily_capacity = models.PositiveSmallIntegerField(
        default=1, validators=[MinValueValidator(1), MaxValueValidator(50)]
    )
    #: Blocked by a (super) admin when False. Owners cannot change it.
    is_active = models.BooleanField(default=True)
    publication_status = models.CharField(
        max_length=20, choices=PublicationStatus.choices, default=PublicationStatus.PRIVATE
    )
    #: The team's 6-digit ID (100000–999999) partners type in to ask to join. Random, unique; the OWNER
    #: can issue a new one. Knowing it only lets one *ask* — an OWNER still has to approve.
    join_code = models.CharField(max_length=6, unique=True, null=True, blank=True, editable=False)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["category", "is_active", "publication_status"]),
            models.Index(fields=["region", "district"]),
            models.Index(fields=["base_price"]),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(category__in=["KORTEJ", "HOME_DECOR", "BIRTHDAY_DECOR"]),
                name="event_services_provider_category_valid",
            ),
            models.CheckConstraint(
                condition=Q(extra_category="")
                | (
                    Q(
                        category__in=["HOME_DECOR", "BIRTHDAY_DECOR"],
                        extra_category__in=["HOME_DECOR", "BIRTHDAY_DECOR"],
                    )
                    & ~Q(extra_category=models.F("category"))
                ),
                name="event_services_provider_extra_category_decor",
            ),
            models.CheckConstraint(condition=Q(base_price__gte=0), name="event_services_provider_price_non_negative"),
            models.CheckConstraint(condition=Q(currency="UZS"), name="event_services_provider_currency_uzs"),
            models.CheckConstraint(
                condition=Q(daily_capacity__gte=1, daily_capacity__lte=50),
                name="event_services_provider_capacity_range",
            ),
            models.CheckConstraint(
                condition=Q(phone_number="") | Q(phone_number__startswith="+"),
                name="event_services_provider_phone_e164",
            ),
            models.CheckConstraint(
                condition=Q(publication_status__in=[s.value for s in PublicationStatus]),
                name="event_services_provider_publication_valid",
            ),
        ]

    def save(self, *args, **kwargs):
        # User decision 2026-12-14: a kortej group rides in one order at a time (one order a day).
        if self.category == ServiceCategory.KORTEJ:
            self.daily_capacity = 1
        super().save(*args, **kwargs)

    @property
    def categories(self) -> list[str]:
        """Every kind this business offers: ``category`` first, then ``extra_category``."""
        return [self.category, self.extra_category] if self.extra_category else [self.category]

    def __str__(self) -> str:
        return self.name


class ProviderImage(BaseModel):
    """Gallery image of a provider (ordered). Processed like every other upload."""

    provider = models.ForeignKey(ServiceProvider, on_delete=models.CASCADE, related_name="images")
    image = models.ImageField(upload_to=provider_upload_to)
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["position", "created_at"]
        indexes = [models.Index(fields=["provider", "position"])]

    def __str__(self) -> str:
        return f"{self.provider_id} #{self.position}"


class PriceUnit(models.TextChoices):
    FIXED = "FIXED", "Paket narxi"
    HOURLY = "HOURLY", "Soatbay"


class ServicePackage(BaseModel, SoftDeleteModel):
    """A sellable offer. HOURLY: ``price`` is per hour and at least ``min_hours`` are charged."""

    provider = models.ForeignKey(ServiceProvider, on_delete=models.CASCADE, related_name="packages")
    name = models.CharField(max_length=120)
    description = models.TextField(max_length=2000, blank=True)
    price = models.DecimalField(**MONEY, validators=[MinValueValidator(Decimal("0"))])
    price_unit = models.CharField(max_length=10, choices=PriceUnit.choices, default=PriceUnit.FIXED)
    min_hours = models.PositiveSmallIntegerField(default=1, validators=[MinValueValidator(1), MaxValueValidator(24)])
    #: What the package includes, one line each (shown as a checklist).
    includes = models.JSONField(default=list, blank=True)
    image = models.ImageField(upload_to=provider_upload_to, null=True, blank=True)
    is_active = models.BooleanField(default=True)
    position = models.PositiveSmallIntegerField(default=0)
    #: Which of the provider's kinds this package is for ("" = every kind the provider offers).
    category = models.CharField(max_length=20, choices=ServiceCategory.choices, blank=True, default="")

    class Meta:
        ordering = ["position", "created_at"]
        indexes = [models.Index(fields=["provider", "is_active"])]
        constraints = [
            models.CheckConstraint(condition=Q(price__gte=0), name="event_services_package_price_non_negative"),
            models.CheckConstraint(
                condition=Q(min_hours__gte=1, min_hours__lte=24), name="event_services_package_min_hours_range"
            ),
            models.CheckConstraint(
                condition=Q(price_unit__in=["FIXED", "HOURLY"]), name="event_services_package_unit_valid"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.provider} · {self.name}"


class CarFeature(models.TextChoices):
    """Extras a kortej car carries (``KortejCar.features``)."""

    SIREN = "SIREN", "Sirena"
    BEACON = "BEACON", "Migalka"
    LOUDSPEAKER = "LOUDSPEAKER", "Karnay (ovoz kuchaytirgich)"
    SUNROOF = "SUNROOF", "Lyuk"
    CONVERTIBLE = "CONVERTIBLE", "Ochiq tom (kabriolet)"
    LED_LIGHTS = "LED_LIGHTS", "LED chiroqlar"
    FLAGS = "FLAGS", "Bayroqchalar"
    CAMERA = "CAMERA", "Videoga olish (kamera)"


class KortejCar(BaseModel, SoftDeleteModel):
    """One car of a kortej provider. Booked by the hour (at least ``min_hours``)."""

    provider = models.ForeignKey(ServiceProvider, on_delete=models.CASCADE, related_name="cars")
    #: The group member whose car it is (each member adds their own car; the leader may edit all).
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="kortej_cars"
    )
    brand = models.CharField(max_length=60)
    model = models.CharField(max_length=60)
    color = models.CharField(max_length=40, blank=True)
    year = models.PositiveSmallIntegerField(
        null=True, blank=True, validators=[MinValueValidator(1950), MaxValueValidator(2100)]
    )
    seats = models.PositiveSmallIntegerField(default=4, validators=[MinValueValidator(1), MaxValueValidator(60)])
    hourly_price = models.DecimalField(**MONEY, validators=[MinValueValidator(Decimal("0"))])
    min_hours = models.PositiveSmallIntegerField(default=2, validators=[MinValueValidator(1), MaxValueValidator(24)])
    with_driver = models.BooleanField(default=True, help_text="Narxga haydovchi kiradi")
    decoration_included = models.BooleanField(default=False, help_text="Narxga mashina bezagi kiradi")
    #: ``CarFeature`` codes, e.g. ["SIREN", "BEACON"].
    features = models.JSONField(default=list, blank=True)
    image = models.ImageField(upload_to=provider_upload_to, null=True, blank=True)
    is_active = models.BooleanField(default=True)
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["position", "created_at"]
        indexes = [models.Index(fields=["provider", "is_active"])]
        constraints = [
            models.CheckConstraint(condition=Q(hourly_price__gte=0), name="event_services_car_price_non_negative"),
            models.CheckConstraint(
                condition=Q(min_hours__gte=1, min_hours__lte=24), name="event_services_car_min_hours_range"
            ),
            models.CheckConstraint(condition=Q(seats__gte=1), name="event_services_car_seats_positive"),
        ]

    def __str__(self) -> str:
        return f"{self.brand} {self.model}".strip()


class Capability(models.TextChoices):
    """What a provider member may do inside *their* provider. Checked by ``services.ensure_capability``."""

    VIEW = "VIEW", "Ko'rish"
    EDIT_PROFILE = "EDIT_PROFILE", "Profilni tahrirlash"
    MANAGE_PACKAGES = "MANAGE_PACKAGES", "Paketlar va mashinalarni boshqarish"
    MANAGE_BOOKINGS = "MANAGE_BOOKINGS", "Buyurtmalarni boshqarish (tasdiqlash / bekor qilish)"
    MANAGE_SCHEDULE = "MANAGE_SCHEDULE", "Kalendarni boshqarish (yopiq kunlar)"
    MANAGE_MEMBERS = "MANAGE_MEMBERS", "A'zolarni boshqarish"


class MembershipRole(models.TextChoices):
    OWNER = "OWNER", "Egasi"
    MANAGER = "MANAGER", "Menejer"
    VIEWER = "VIEWER", "Kuzatuvchi"


_C = Capability
#: Single source of the membership → capability matrix.
CAPABILITIES: dict[str, frozenset[str]] = {
    MembershipRole.OWNER: frozenset(_C.values),
    MembershipRole.MANAGER: frozenset(
        {_C.VIEW, _C.EDIT_PROFILE, _C.MANAGE_PACKAGES, _C.MANAGE_BOOKINGS, _C.MANAGE_SCHEDULE}
    ),
    MembershipRole.VIEWER: frozenset({_C.VIEW}),
}


class ProviderMembership(BaseModel):
    provider = models.ForeignKey(ServiceProvider, on_delete=models.CASCADE, related_name="memberships")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="provider_memberships")
    role = models.CharField(max_length=20, choices=MembershipRole.choices)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["created_at"]
        indexes = [models.Index(fields=["user", "is_active"]), models.Index(fields=["provider", "is_active"])]
        constraints = [
            models.UniqueConstraint(fields=["provider", "user"], name="event_services_membership_unique"),
            models.CheckConstraint(
                condition=Q(role__in=["OWNER", "MANAGER", "VIEWER"]), name="event_services_membership_role_valid"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.provider} · {self.user} ({self.role})"

    @property
    def capabilities(self) -> frozenset[str]:
        return CAPABILITIES.get(self.role, frozenset()) if self.is_active else frozenset()


# ------------------------------------------------------------------ bookings
class ServiceEventType(models.TextChoices):
    WEDDING = "WEDDING", "Nikoh to'yi"
    ENGAGEMENT = "ENGAGEMENT", "Fotiha / unashtiruv"
    KELIN_SALOM = "KELIN_SALOM", "Kelin salom"
    BIRTHDAY = "BIRTHDAY", "Tug'ilgan kun"
    ANNIVERSARY = "ANNIVERSARY", "Yubiley"
    OTHER = "OTHER", "Boshqa"


class BookingStatus(models.TextChoices):
    REQUESTED = "REQUESTED", "So'rov yuborilgan"
    CONFIRMED = "CONFIRMED", "Tasdiqlangan"
    BLOCKED = "BLOCKED", "Yopiq kun"
    REJECTED = "REJECTED", "Rad etilgan"
    CANCELLED = "CANCELLED", "Bekor qilingan"


#: Statuses that use the provider's day. REQUESTED does not: the provider confirms as many as it can.
OCCUPYING_STATUSES = (BookingStatus.CONFIRMED, BookingStatus.BLOCKED)
OPEN_STATUSES = (BookingStatus.REQUESTED, *OCCUPYING_STATUSES)


class BookingSource(models.TextChoices):
    USER = "USER", "Foydalanuvchi so'rovi"
    PROVIDER = "PROVIDER", "Xizmat kiritgan"


class ServiceBooking(BaseModel):
    """One order on one date — a couple's request, a confirmed order or a closed day (BLOCKED)."""

    provider = models.ForeignKey(ServiceProvider, on_delete=models.PROTECT, related_name="bookings")
    package = models.ForeignKey(
        ServicePackage, on_delete=models.PROTECT, null=True, blank=True, related_name="bookings"
    )
    cars = models.ManyToManyField(KortejCar, blank=True, related_name="bookings")
    date = models.DateField()
    start_time = models.TimeField(null=True, blank=True)
    #: Ordered hours (HOURLY packages and kortej cars); ``None`` for fixed-price orders.
    hours = models.PositiveSmallIntegerField(
        null=True, blank=True, validators=[MinValueValidator(1), MaxValueValidator(24)]
    )
    #: Kortej: how many cars the couple needs (the group decides which ones ride) and the extras wanted.
    cars_needed = models.PositiveSmallIntegerField(
        null=True, blank=True, validators=[MinValueValidator(1), MaxValueValidator(60)]
    )
    #: ``CarFeature`` codes the couple asked for, e.g. ["SIREN", "BEACON"].
    required_features = models.JSONField(default=list, blank=True)
    status = models.CharField(max_length=12, choices=BookingStatus.choices)
    source = models.CharField(max_length=10, choices=BookingSource.choices)
    event_type = models.CharField(max_length=20, choices=ServiceEventType.choices, default=ServiceEventType.WEDDING)
    #: The couple's account (USER source). Provider-entered orders have only the contact fields.
    requester = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, blank=True, related_name="service_bookings"
    )
    contact_name = models.CharField(max_length=150, blank=True)
    contact_phone = models.CharField(max_length=16, blank=True)
    #: Where to decorate / where the kortej starts.
    address = models.CharField(max_length=255, blank=True)
    #: Written by the requester, visible to the provider.
    note = models.CharField(max_length=1000, blank=True)
    #: Provider-internal; never shown to the requester.
    provider_note = models.CharField(max_length=1000, blank=True)
    #: Server-side quote at request time; later price changes don't move it.
    quoted_price = models.DecimalField(**MONEY, null=True, blank=True)
    currency = models.CharField(max_length=3, choices=Currency.choices, default=Currency.UZS)
    decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    decided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["date", "start_time", "created_at"]
        indexes = [
            models.Index(fields=["provider", "date"]),
            models.Index(fields=["date", "status"]),
            models.Index(fields=["requester", "status"]),
        ]
        constraints = [
            # A closed day is one row per provider and date.
            models.UniqueConstraint(
                fields=["provider", "date"],
                condition=Q(status="BLOCKED"),
                name="event_services_booking_one_block_per_day",
            ),
            models.UniqueConstraint(
                fields=["provider", "date", "requester"],
                condition=Q(status="REQUESTED"),
                name="event_services_booking_one_request_per_user_day",
            ),
            models.CheckConstraint(
                condition=Q(status__in=[s.value for s in BookingStatus]), name="event_services_booking_status_valid"
            ),
            models.CheckConstraint(
                condition=Q(hours__isnull=True) | Q(hours__gte=1, hours__lte=24),
                name="event_services_booking_hours_range",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.provider} · {self.date} ({self.status})"


class JoinRequestStatus(models.TextChoices):
    PENDING = "PENDING", "Kutilmoqda"
    APPROVED = "APPROVED", "Qabul qilindi"
    REJECTED = "REJECTED", "Rad etildi"
    CANCELLED = "CANCELLED", "Bekor qilindi"


class ProviderJoinRequest(BaseModel):
    """A SERVICE_PROVIDER account asks to join a provider's team (by ``join_code``)."""

    provider = models.ForeignKey(ServiceProvider, on_delete=models.CASCADE, related_name="join_requests")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="provider_join_requests")
    status = models.CharField(max_length=10, choices=JoinRequestStatus.choices, default=JoinRequestStatus.PENDING)
    #: The role given on approval (set by the approving OWNER).
    role = models.CharField(max_length=20, choices=MembershipRole.choices, blank=True, default="")
    decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    decided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["provider", "status"]), models.Index(fields=["user", "status"])]
        constraints = [
            models.UniqueConstraint(
                fields=["provider", "user"],
                condition=Q(status="PENDING"),
                name="event_services_join_request_one_pending",
            ),
            models.CheckConstraint(
                condition=Q(status__in=["PENDING", "APPROVED", "REJECTED", "CANCELLED"]),
                name="event_services_join_request_status_valid",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.user} → {self.provider} ({self.status})"
