"""Mandatory monthly fee of event-service providers (kortej, dekoratsiya) — user decision 2026-12-12.

Mirrors the studio fee: 150 000 so'm a month, 12 months = −10 %. Staff can edit or disable the plans
in the admin panel ("Obunalar" → tariflar); ``BUSINESS_SERVICE_MONTHLY_FEE`` sets the fee used for
receivables in the finance report.
"""

import uuid
from decimal import Decimal

from django.db import migrations

SERVICE_PERKS = [
    "Galichka — tasdiqlangan xizmat belgisi",
    "Ommaviy katalogda ko'rinish (kortej, dekoratsiya)",
    "Onlayn buyurtma va bandlik kalendari",
]

PLANS = (
    ("SERVICE_M1", "Xizmat Premium — 1 oy", 1, "150000", 12),
    ("SERVICE_Y1", "Xizmat Premium — 12 oy", 12, "1620000", 13),
)


def seed(apps, schema_editor):
    plan_model = apps.get_model("subscriptions", "SubscriptionPlan")
    for code, name, months, price, position in PLANS:
        plan_model.objects.get_or_create(
            code=code,
            defaults={
                "id": uuid.uuid4(),
                "name": name,
                "audience": "SERVICE",
                "duration_months": months,
                "price": Decimal(price),
                "max_viewers": 1,
                "perks": SERVICE_PERKS,
                "position": position,
            },
        )


def unseed(apps, schema_editor):
    plan_model = apps.get_model("subscriptions", "SubscriptionPlan")
    plan_model.objects.filter(code__in=[p[0] for p in PLANS], subscriptions__isnull=True).delete()


class Migration(migrations.Migration):
    dependencies = [("subscriptions", "0007_subscription_provider")]
    operations = [migrations.RunPython(seed, unseed)]
