"""Development-only demo data for event services: the ``load_services`` catalog plus public demo phone numbers,
a kortej partner, a pending join request and customer orders.

Every phone number is a demo number (+998 91 5xx xx xx); every account uses ``--password``.
Idempotent: a business that already exists (by name) is skipped.
    python manage.py seed_services [--password ...]
"""

import datetime

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.accounts.models import Role
from apps.event_services import booking, catalog_data, services
from apps.event_services.management.commands.load_services import demo_user
from apps.event_services.models import MembershipRole, ProviderJoinRequest, ServiceEventType, ServiceProvider

APPLICANT = ("+998915000012", "Akmal", "Ergashev")  # asks to join "Oq Limuzin Kortej"
CUSTOMER = ("+998915000099", "Aziza", "Mirzayeva")


def by_name(name):
    return ServiceProvider.objects.filter(name=name, deleted_at__isnull=True).first()


class Command(BaseCommand):
    help = "Create approved demo kortej teams and decorators with photos, team and orders (DEBUG only)."

    def add_arguments(self, parser):
        parser.add_argument("--password", default="Marosim-2026", help="Password for every seeded account")

    @transaction.atomic
    def handle(self, *args, password, **options):
        if not settings.DEBUG:
            raise CommandError("seed_services only runs with DJANGO_DEBUG=true.")
        customer = demo_user(*CUSTOMER, Role.USER, password)
        made = []
        for spec in catalog_data.PROVIDERS:
            if catalog_data.existing(spec):
                continue
            phone = catalog_data.OWNERS[spec["key"]][0]
            owner = demo_user(*catalog_data.OWNERS[spec["key"]], Role.SERVICE_PROVIDER, password)
            if services.in_a_team(owner):
                continue
            made.append(catalog_data.build_provider(spec, owner, public_phone=phone))

        # Kortej team: Bobur is already a partner of "Oq Limuzin", Akmal has asked to join.
        oq = by_name("Oq Limuzin Kortej")
        if oq:
            bobur = demo_user(*catalog_data.PARTNER, Role.SERVICE_PROVIDER, password)
            if not services.in_a_team(bobur):
                services.add_member(None, oq, bobur, MembershipRole.VIEWER)
            akmal = demo_user(*APPLICANT, Role.SERVICE_PROVIDER, password)
            if not ProviderJoinRequest.objects.filter(provider=oq, user=akmal).exists():
                ProviderJoinRequest.objects.create(provider=oq, user=akmal)
            # two customer orders waiting for the leader's answer
            if not oq.bookings.exists():
                cars = list(oq.cars.order_by("position")[:2])
                for days, car_set, note in ((5, cars[:1], "Nikoh to'yi, ZAGS dan to'yxonagacha"), (9, cars, "")):
                    booking.request_booking(
                        None,
                        customer,
                        oq,
                        booking.today() + datetime.timedelta(days=days),
                        cars=[c.pk for c in car_set],
                        hours=3,
                        address="Yunusobod, 4-kvartal",
                        note=note,
                        event_type=ServiceEventType.WEDDING,
                    )
        gulzor = by_name("Gulzor Dekor")
        if gulzor and not gulzor.bookings.exists():
            pkg = gulzor.packages.filter(category="BIRTHDAY_DECOR").first()
            booking.request_booking(
                None,
                customer,
                gulzor,
                booking.today() + datetime.timedelta(days=4),
                package=pkg.pk,
                address="Mirzo Ulug'bek, 12-uy",
                note="Yozuv: «Jannatim onam», pushti va oq ranglar",
                event_type=ServiceEventType.BIRTHDAY,
            )

        self.stdout.write(self.style.SUCCESS(f"{len(made)} ta xizmat yaratildi (parol: {password})"))
        for p in made:
            self.stdout.write(f"  {p.name:<22} {p.get_category_display():<32} ID {p.join_code}  tel {p.phone_number}")
        self.stdout.write(
            "  Kortej boshliqlari: +998915000001..03; sherik: +998915000011 (a'zo), +998915000012 (so'rov kutmoqda)\n"
            "  Dekoratorlar: +998915000021..25; mijoz: +998915000099"
        )
