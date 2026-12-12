"""Paid subscriptions of couples (USER accounts) — sold by hand for now, approved in the admin panel.

User decisions 2026-11-08:
* Without a subscription: media is shown with the MarosimGo logo and cannot be downloaded; an owner
  may share with 5 people (``CEREMONY_MAX_VIEWERS_PER_OWNER``).
* With an active subscription the owner sees originals without the logo, may download them and may
  share with the plan's ``max_viewers`` people. Viewers never download.
* Plans (prices editable by the Super Admin / permitted admins): 1 month 25 000, 3 months 60 000,
  1 year 100 000, 5 years 300 000 so'm; viewers 10 / 20 / 30 / 50.
* Payment is not automated: the couple sends a request, an admin records the payment and approves.

User decisions 2026-11-26 (prices computed from real AI costs, see ``pricing.py``):
* USER Premium also carries monthly AI try-on quotas (video / photo). Without Premium: 3 AI photos a
  month and no AI video (one Kling video costs the platform ≈ 8 300 so'm).
* Businesses pay a mandatory monthly fee (venue 300 000, studio 150 000 so'm) which is their Premium
  (galichka). Unpaid businesses disappear from the public catalog after a 7-day grace (``billing.py``).
* The admin panel keeps income (subscription payments) and expenses (AI usage + manual) — ``finance.py``.

Dependency direction: subscriptions → accounts / core. Media and ceremonies ask
``services.active_subscription(user)``; this app never imports them.
"""

from decimal import Decimal

from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Q

from apps.core.models import BaseModel

MONEY = {"max_digits": 14, "decimal_places": 2}


class PlanAudience(models.TextChoices):
    USER = "USER", "Foydalanuvchi obunasi"
    STUDIO = "STUDIO", "Studiya galichkasi"
    VENUE = "VENUE", "To'yxona galichkasi"
    SERVICE = "SERVICE", "Xizmat galichkasi"


class SubscriptionPlan(BaseModel):
    audience = models.CharField(max_length=10, choices=PlanAudience.choices, default=PlanAudience.USER)
    code = models.CharField(max_length=20, unique=True)
    name = models.CharField(max_length=60)
    duration_months = models.PositiveSmallIntegerField(validators=[MinValueValidator(1)])
    price = models.DecimalField(**MONEY, validators=[MinValueValidator(Decimal("0"))])
    currency = models.CharField(max_length=3, default="UZS")
    #: How many people an owner with this plan may share a ceremony with at once.
    max_viewers = models.PositiveSmallIntegerField(validators=[MinValueValidator(1)])
    #: AI try-on quota per calendar month while the subscription runs (USER plans).
    ai_video_per_month = models.PositiveSmallIntegerField(default=0)
    ai_photo_per_month = models.PositiveSmallIntegerField(default=0)
    #: What the plan includes, one line each — shown on the purchase page.
    perks = models.JSONField(default=list, blank=True)
    is_active = models.BooleanField(default=True)
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["position", "duration_months"]
        constraints = [
            models.CheckConstraint(condition=Q(price__gte=0), name="subscriptions_plan_price_non_negative"),
            models.CheckConstraint(condition=Q(duration_months__gte=1), name="subscriptions_plan_duration_positive"),
            models.CheckConstraint(condition=Q(max_viewers__gte=1), name="subscriptions_plan_viewers_positive"),
        ]

    def __str__(self) -> str:
        return self.name


class SubscriptionStatus(models.TextChoices):
    PENDING = "PENDING", "To'lov tasdig'i kutilmoqda"
    ACTIVE = "ACTIVE", "Faol"  # still check ends_at: an ACTIVE row past its end is expired
    REJECTED = "REJECTED", "Rad etilgan"
    CANCELLED = "CANCELLED", "Bekor qilingan"


class PaymentMethod(models.TextChoices):
    CARD_TRANSFER = "CARD_TRANSFER", "Kartadan kartaga"
    CASH = "CASH", "Naqd"
    CLICK = "CLICK", "Click"
    PAYME = "PAYME", "Payme"
    BANK = "BANK", "Bank o'tkazmasi"
    OTHER = "OTHER", "Boshqa"


class Subscription(BaseModel):
    """One purchase. Plan terms are copied at request time so a later price change never moves it."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="subscriptions")
    studio = models.ForeignKey(
        "studios.Studio", on_delete=models.PROTECT, null=True, blank=True, related_name="subscriptions"
    )
    venue = models.ForeignKey(
        "venues.Venue", on_delete=models.PROTECT, null=True, blank=True, related_name="subscriptions"
    )
    provider = models.ForeignKey(
        "event_services.ServiceProvider",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="subscriptions",
    )
    plan = models.ForeignKey(SubscriptionPlan, on_delete=models.PROTECT, related_name="subscriptions")
    status = models.CharField(max_length=10, choices=SubscriptionStatus.choices, default=SubscriptionStatus.PENDING)
    price = models.DecimalField(**MONEY)
    currency = models.CharField(max_length=3, default="UZS")
    duration_months = models.PositiveSmallIntegerField()
    max_viewers = models.PositiveSmallIntegerField()
    ai_video_per_month = models.PositiveSmallIntegerField(default=0)
    ai_photo_per_month = models.PositiveSmallIntegerField(default=0)
    starts_at = models.DateTimeField(null=True, blank=True)
    ends_at = models.DateTimeField(null=True, blank=True)
    #: Written by the couple ("Click orqali to'ladim, chek …").
    user_note = models.CharField(max_length=500, blank=True)
    # Payment, recorded by the admin who approves.
    payment_method = models.CharField(max_length=20, choices=PaymentMethod.choices, blank=True)
    paid_amount = models.DecimalField(**MONEY, null=True, blank=True)
    payment_reference = models.CharField(max_length=120, blank=True)
    paid_at = models.DateTimeField(null=True, blank=True)
    admin_note = models.CharField(max_length=500, blank=True)
    decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    decided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["user", "status", "ends_at"]),
            models.Index(fields=["status", "created_at"]),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["user"],
                condition=Q(status="PENDING", studio__isnull=True, venue__isnull=True, provider__isnull=True),
                name="subscriptions_one_pending_per_user",
            ),
            models.UniqueConstraint(
                fields=["studio"],
                condition=Q(status="PENDING", studio__isnull=False),
                name="subscriptions_one_pending_per_studio",
            ),
            models.UniqueConstraint(
                fields=["venue"],
                condition=Q(status="PENDING", venue__isnull=False),
                name="subscriptions_one_pending_per_venue",
            ),
            models.UniqueConstraint(
                fields=["provider"],
                condition=Q(status="PENDING", provider__isnull=False),
                name="subscriptions_one_pending_per_provider",
            ),
            models.CheckConstraint(
                condition=(
                    Q(studio__isnull=True, venue__isnull=True)
                    | Q(studio__isnull=True, provider__isnull=True)
                    | Q(venue__isnull=True, provider__isnull=True)
                ),
                name="subscriptions_single_target",
            ),
            models.CheckConstraint(
                condition=Q(status__in=[s.value for s in SubscriptionStatus]), name="subscriptions_status_valid"
            ),
            models.CheckConstraint(
                condition=~Q(status="ACTIVE") | Q(starts_at__isnull=False, ends_at__isnull=False),
                name="subscriptions_active_has_period",
            ),
            models.CheckConstraint(
                condition=Q(paid_amount__isnull=True) | Q(paid_amount__gte=0), name="subscriptions_paid_non_negative"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.user} · {self.plan} ({self.status})"


class SubscriptionSettings(models.Model):
    """Singleton (pk=1): what the couple is told about paying (card number, recipient, phone)."""

    payment_instructions = models.TextField(max_length=2000, blank=True)
    #: So'm per 1 USD, used to turn AI provider costs (billed in USD) into so'm in the finance report.
    usd_rate = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("12024"))
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self) -> str:
        return "Obuna to'lov ma'lumotlari"

    @classmethod
    def load(cls) -> "SubscriptionSettings":
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj


class ExpenseCategory(models.TextChoices):
    AI = "AI", "AI xizmatlari (qo'lda)"
    SERVER = "SERVER", "Server / hosting"
    STORAGE = "STORAGE", "Bulutli xotira (Google Drive)"
    SMS = "SMS", "SMS / aloqa"
    MARKETING = "MARKETING", "Reklama"
    SALARY = "SALARY", "Ish haqi"
    OTHER = "OTHER", "Boshqa"


class Expense(BaseModel):
    """A platform cost entered by an admin. AI usage costs are computed, not entered (see ``finance``)."""

    category = models.CharField(max_length=12, choices=ExpenseCategory.choices)
    title = models.CharField(max_length=120)
    amount = models.DecimalField(**MONEY, validators=[MinValueValidator(Decimal("0"))])
    spent_on = models.DateField()
    note = models.CharField(max_length=500, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )

    class Meta:
        ordering = ["-spent_on", "-created_at"]
        indexes = [models.Index(fields=["spent_on"])]
        constraints = [
            models.CheckConstraint(condition=Q(amount__gte=0), name="subscriptions_expense_amount_non_negative"),
        ]

    def __str__(self) -> str:
        return f"{self.title} · {self.amount}"
