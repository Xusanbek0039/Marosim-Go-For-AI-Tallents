"""Development-only demo data for event services: kortej teams and decorators, with photos and numbers.

Photos come from ``backend/catalog_assets/services`` (+ ``gallery`` for home decor), CC0 / public domain —
see SOURCES.txt. Every phone number is a demo number (+998 91 5xx xx xx); every account uses ``--password``.
Idempotent: a business that already exists (by name) is skipped.
    python manage.py seed_services [--password ...]
"""

import datetime
from decimal import Decimal
from pathlib import Path

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.accounts.models import Role, User
from apps.event_services import booking, services
from apps.event_services.models import (
    KortejCar,
    MembershipRole,
    PriceUnit,
    ProviderImage,
    ProviderJoinRequest,
    PublicationStatus,
    Region,
    ServiceEventType,
    ServicePackage,
    ServiceProvider,
)

ASSETS = Path(settings.BASE_DIR) / "catalog_assets"
M = Decimal

# phone, first name, last name
LEADERS = {
    "oq": ("+998915000001", "Jasur", "Karimov"),
    "shohona": ("+998915000002", "Sherzod", "Aliyev"),
    "gulzor": ("+998915000021", "Malika", "Yusupova"),
    "bayram": ("+998915000022", "Dilnoza", "Rahimova"),
    "kelin": ("+998915000023", "Nodira", "Saidova"),
}
PARTNERS = [("+998915000011", "Bobur", "Toshmatov"), ("+998915000012", "Akmal", "Ergashev")]
CUSTOMER = ("+998915000099", "Aziza", "Mirzayeva")

PROVIDERS = [
    {
        "key": "oq",
        "name": "Oq Limuzin Kortej",
        "category": "KORTEJ",
        "region": Region.TASHKENT_CITY,
        "district": "Yunusobod",
        "address": "Amir Temur shoh ko'chasi, 108",
        "base_price": M("250000"),
        "daily_capacity": 2,
        "description": "Oq limuzin va premium sedanlar. Kelin-kuyov mashinasi gul bilan bezatiladi, "
        "haydovchilar tajribali. Sirena va migalkali eskort mashinalari bor.",
        "cover": "kortej/01.webp",
        "gallery": ["kortej/02.webp", "kortej/03.webp", "kortej/06.webp"],
        "cars": [
            ("Chevrolet", "Malibu 2", "Oq", 2023, 4, "250000", 3, ["LED_LIGHTS", "FLAGS"], "kortej/01.webp"),
            ("Jaguar", "XF", "Qora", 2021, 4, "450000", 3, ["SUNROOF"], "kortej/04.webp"),
            (
                "Audi",
                "A5 Sportback",
                "Ko'k",
                2022,
                4,
                "400000",
                2,
                ["SIREN", "BEACON", "LOUDSPEAKER"],
                "kortej/05.webp",
            ),
            (
                "Mercedes-Benz",
                "S-Class",
                "Kumush",
                2022,
                4,
                "600000",
                3,
                ["SIREN", "BEACON", "CAMERA"],
                "kortej/06.webp",
            ),
        ],
        "packages": [
            (
                "Kelin-kuyov uchun",
                "Limuzin + gul bezagi, 3 soat",
                "1500000",
                "FIXED",
                ["Gul bezagi", "Shampan", "Haydovchi"],
            ),
        ],
    },
    {
        "key": "shohona",
        "name": "Shohona Kortej",
        "category": "KORTEJ",
        "region": Region.SAMARKAND,
        "district": "Samarqand shahri",
        "address": "Registon ko'chasi, 12",
        "base_price": M("200000"),
        "daily_capacity": 3,
        "description": "Samarqand bo'ylab to'y korteji: 10 tagacha mashina, migalka va karnay bilan eskort.",
        "cover": "kortej/03.webp",
        "gallery": ["kortej/02.webp", "kortej/05.webp"],
        "cars": [
            ("Chevrolet", "Gentra", "Oq", 2022, 4, "150000", 2, ["FLAGS"], "kortej/02.webp"),
            ("Toyota", "Camry 75", "Qora", 2023, 4, "300000", 2, ["SIREN", "BEACON"], "kortej/03.webp"),
        ],
        "packages": [],
    },
    {
        "key": "gulzor",
        "name": "Gulzor Dekor",
        "category": "HOME_DECOR",
        "extra_category": "BIRTHDAY_DECOR",
        "region": Region.TASHKENT_CITY,
        "district": "Mirzo Ulug'bek",
        "address": "Buyuk Ipak Yo'li, 45",
        "base_price": M("800000"),
        "daily_capacity": 2,
        "description": "Kelin-kuyov uyini va tug'ilgan kunlarni bezatamiz: gul arkalar, sharlar, "
        "ism yozuvlari (masalan «Jannatim onam»), stol bezaklari.",
        "cover": "home/01.webp",
        "gallery": ["../gallery/07.webp", "../gallery/08.webp", "birthday/02.webp", "birthday/06.webp"],
        "packages": [
            (
                "Kelin uyi — Standart",
                "Darvoza va mehmonxona bezagi",
                "2500000",
                "FIXED",
                ["Gul arka", "Darvoza bezagi", "Mehmonxona stoli"],
                "HOME_DECOR",
                "../gallery/08.webp",
            ),
            (
                "Kelin uyi — Premium",
                "Butun uy, yorug'lik va gullar",
                "4800000",
                "FIXED",
                ["Gul arka", "LED yoritish", "Jonli gullar", "Stol va xona bezagi"],
                "HOME_DECOR",
                "home/01.webp",
            ),
            (
                "«Jannatim onam» tug'ilgan kun",
                "Ism yozuvi, shar arka va tort stoli",
                "900000",
                "FIXED",
                ["Ism yozuvi", "Shar arka", "Tort stoli bezagi"],
                "BIRTHDAY_DECOR",
                "birthday/06.webp",
            ),
            (
                "Sharlar to'plami",
                "Har ikki marosim uchun",
                "350000",
                "FIXED",
                ["50 ta shar", "Geliy"],
                "",
                "birthday/01.webp",
            ),
        ],
    },
    {
        "key": "bayram",
        "name": "Bayram Sharlar",
        "category": "BIRTHDAY_DECOR",
        "region": Region.TASHKENT_CITY,
        "district": "Chilonzor",
        "address": "Bunyodkor shoh ko'chasi, 7",
        "base_price": M("450000"),
        "daily_capacity": 3,
        "description": "Tug'ilgan kun va yubileylar uchun shar arkalar, raqamli sharlar, ismli bannerlar.",
        "cover": "birthday/03.webp",
        "gallery": ["birthday/01.webp", "birthday/04.webp", "birthday/05.webp"],
        "packages": [
            (
                "Bolalar tug'ilgan kuni",
                "Shar ustunlar va arka",
                "600000",
                "FIXED",
                ["2 shar ustun", "Shar arka"],
                "",
                "birthday/05.webp",
            ),
            (
                "Yubiley",
                "Raqamli sharlar va stol bezagi",
                "1200000",
                "FIXED",
                ["Raqamli sharlar", "Stol bezagi"],
                "",
                "birthday/04.webp",
            ),
        ],
    },
    {
        "key": "kelin",
        "name": "Kelin Uyi Bezak",
        "category": "HOME_DECOR",
        "region": Region.BUKHARA,
        "district": "Buxoro shahri",
        "address": "Mustaqillik ko'chasi, 3",
        "base_price": M("1500000"),
        "daily_capacity": 1,
        "description": "Kelin salom va nikoh to'yi uchun uy bezagi: milliy uslubdagi gullar va matolar.",
        "cover": "../gallery/07.webp",
        "gallery": ["../gallery/09.webp", "../gallery/10.webp", "../gallery/12.webp"],
        "packages": [
            (
                "Kelin salom bezagi",
                "Mehmonxona va dasturxon",
                "1500000",
                "FIXED",
                ["Dasturxon bezagi", "Gullar"],
                "",
                "../gallery/09.webp",
            ),
        ],
    },
]


def _file(rel: str) -> ContentFile:
    path = ASSETS / "services" / rel
    return ContentFile(path.read_bytes(), name=path.name)


class Command(BaseCommand):
    help = "Create approved demo kortej teams and decorators with photos (DEBUG only)."

    def add_arguments(self, parser):
        parser.add_argument("--password", default="Marosim-2026", help="Password for every seeded account")

    def _user(self, phone, first, last, role, password):
        user = User.objects.filter(phone_number=phone).first()
        if user:
            return user
        return User.objects.create_user(
            phone_number=phone, password=password, first_name=first, last_name=last, role=role
        )

    @transaction.atomic
    def handle(self, *args, password, **options):
        if not settings.DEBUG:
            raise CommandError("seed_services only runs with DJANGO_DEBUG=true.")
        customer = self._user(*CUSTOMER, Role.USER, password)
        made = []
        for spec in PROVIDERS:
            if ServiceProvider.objects.filter(name=spec["name"], deleted_at__isnull=True).exists():
                continue
            owner = self._user(*LEADERS[spec["key"]], Role.SERVICE_PROVIDER, password)
            provider = services.create_provider(
                None,
                owner,
                name=spec["name"],
                category=spec["category"],
                extra_category=spec.get("extra_category", ""),
                region=spec["region"],
                district=spec["district"],
                address=spec["address"],
                phone_number=LEADERS[spec["key"]][0],
                base_price=spec["base_price"],
                daily_capacity=spec["daily_capacity"],
                description=spec["description"],
            )
            provider.publication_status = PublicationStatus.APPROVED
            provider.cover_image.save(f"cover-{provider.pk.hex[:8]}.webp", _file(spec["cover"]), save=False)
            provider.save(update_fields=["publication_status", "cover_image"])
            for pos, rel in enumerate(spec["gallery"]):
                ProviderImage.objects.create(provider=provider, image=_file(rel), position=pos)
            for pos, (brand, model, color, year, seats, price, hours, features, img) in enumerate(spec.get("cars", [])):
                KortejCar.objects.create(
                    provider=provider,
                    brand=brand,
                    model=model,
                    color=color,
                    year=year,
                    seats=seats,
                    hourly_price=M(price),
                    min_hours=hours,
                    features=features,
                    image=_file(img),
                    position=pos,
                    decoration_included="FLAGS" in features or "LED_LIGHTS" in features,
                )
            for pos, pkg in enumerate(spec["packages"]):
                name, desc, price, unit, includes = pkg[:5]
                kind = pkg[5] if len(pkg) > 5 else ""
                img = pkg[6] if len(pkg) > 6 else None
                ServicePackage.objects.create(
                    provider=provider,
                    name=name,
                    description=desc,
                    price=M(price),
                    price_unit=PriceUnit[unit],
                    includes=includes,
                    category=kind,
                    position=pos,
                    image=_file(img) if img else None,
                )
            made.append(provider)

        # Kortej team: Bobur is already a partner of "Oq Limuzin", Akmal has asked to join.
        oq = ServiceProvider.objects.filter(name="Oq Limuzin Kortej", deleted_at__isnull=True).first()
        if oq:
            bobur = self._user(*PARTNERS[0], Role.SERVICE_PROVIDER, password)
            if not oq.memberships.filter(user=bobur).exists():
                services.add_member(None, oq, bobur, MembershipRole.VIEWER)
            akmal = self._user(*PARTNERS[1], Role.SERVICE_PROVIDER, password)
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
        gulzor = ServiceProvider.objects.filter(name="Gulzor Dekor", deleted_at__isnull=True).first()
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

        lines = [f"  {p.name:<20} {p.get_category_display():<32} ID {p.join_code}  tel {p.phone_number}" for p in made]
        self.stdout.write(self.style.SUCCESS(f"{len(made)} ta xizmat yaratildi (parol: {password})"))
        for line in lines:
            self.stdout.write(line)
        self.stdout.write(
            "  Kortej boshliqlari: +998915000001, +998915000002; sherik: +998915000011 (a'zo), "
            "+998915000012 (so'rov kutmoqda)\n  Dekoratorlar: +998915000021..23; mijoz: +998915000099"
        )
