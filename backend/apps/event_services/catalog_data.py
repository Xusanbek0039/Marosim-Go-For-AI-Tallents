"""Demo kortej teams and decorators shared by ``seed_services`` (DEBUG, with bookings) and ``load_services``
(any environment, catalog only). The businesses are fictional; photos are CC0 / public domain from
``backend/catalog_assets/services`` and ``catalog_assets/gallery`` (sources in ``catalog_assets/SOURCES.txt``).
"""

from decimal import Decimal
from pathlib import Path

from django.conf import settings
from django.core.files.base import ContentFile

from . import services
from .models import KortejCar, PriceUnit, ProviderImage, PublicationStatus, Region, ServicePackage, ServiceProvider

ASSETS = Path(settings.BASE_DIR) / "catalog_assets" / "services"
M = Decimal

# login phone, first name, last name — demo accounts (+998 91 500 xx xx)
OWNERS = {
    "oq": ("+998915000001", "Jasur", "Karimov"),
    "shohona": ("+998915000002", "Sherzod", "Aliyev"),
    "vip": ("+998915000003", "Rustam", "Qodirov"),
    "gulzor": ("+998915000021", "Malika", "Yusupova"),
    "bayram": ("+998915000022", "Dilnoza", "Rahimova"),
    "kelin": ("+998915000023", "Nodira", "Saidova"),
    "nur": ("+998915000024", "Gulnora", "Ismoilova"),
    "shirin": ("+998915000025", "Madina", "Tursunova"),
}
PARTNER = ("+998915000011", "Bobur", "Toshmatov")  # member of "Oq Limuzin Kortej"

# car: brand, model, colour, year, seats, hourly price, min hours, features, photo
# package: name, description, price, unit, includes, kind ("" = every kind of the business), photo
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
                "",
                "kortej/02.webp",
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
        "key": "vip",
        "name": "VIP Eskort Kortej",
        "category": "KORTEJ",
        "region": Region.TASHKENT,
        "district": "Chirchiq",
        "address": "Amir Temur ko'chasi, 5",
        "base_price": M("350000"),
        "daily_capacity": 2,
        "description": "Ochiq tomli mashina, videoga olish va LED chiroqli eskort. Kelin-kuyovni ZAGS, "
        "fotosessiya va to'yxonaga olib boramiz.",
        "cover": "kortej/05.webp",
        "gallery": ["kortej/04.webp", "kortej/01.webp"],
        "cars": [
            ("BMW", "4 Cabrio", "Oq", 2022, 4, "550000", 3, ["CONVERTIBLE", "CAMERA", "LED_LIGHTS"], "kortej/05.webp"),
            (
                "Lexus",
                "LX 600",
                "Qora",
                2023,
                6,
                "700000",
                3,
                ["SIREN", "BEACON", "LOUDSPEAKER", "CAMERA"],
                "kortej/04.webp",
            ),
        ],
        "packages": [
            (
                "Fotosessiya korteji",
                "ZAGS + fotosessiya + to'yxona, 5 soat",
                "3500000",
                "FIXED",
                ["2 ta mashina", "Videoga olish", "Gul bezagi"],
                "",
                "kortej/06.webp",
            ),
        ],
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
        "gallery": ["home/02.webp", "home/05.webp", "birthday/02.webp", "birthday/06.webp"],
        "packages": [
            (
                "Kelin uyi — Standart",
                "Darvoza va mehmonxona bezagi",
                "2500000",
                "FIXED",
                ["Gul arka", "Darvoza bezagi", "Mehmonxona stoli"],
                "HOME_DECOR",
                "home/04.webp",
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
        "cover": "home/03.webp",
        "gallery": ["home/07.webp", "home/09.webp", "home/10.webp"],
        "packages": [
            (
                "Kelin salom bezagi",
                "Mehmonxona va dasturxon",
                "1500000",
                "FIXED",
                ["Dasturxon bezagi", "Gullar"],
                "",
                "home/07.webp",
            ),
            (
                "Shamlar va gullar",
                "Kechki marosim uchun sham va gul kompozitsiyasi",
                "2200000",
                "FIXED",
                ["30 ta sham", "Gul kompozitsiyalari"],
                "",
                "home/09.webp",
            ),
        ],
    },
    {
        "key": "nur",
        "name": "Nur Dekor Studiyasi",
        "category": "HOME_DECOR",
        "region": Region.FERGANA,
        "district": "Farg'ona shahri",
        "address": "Al-Farg'oniy ko'chasi, 21",
        "base_price": M("1200000"),
        "daily_capacity": 2,
        "description": "Gul kompozitsiyalari, dasturxon va stol bezaklari. Kelin uyi uchun tayyor to'plamlar.",
        "cover": "home/06.webp",
        "gallery": ["home/02.webp", "home/04.webp", "home/08.webp"],
        "packages": [
            (
                "Gul kompozitsiyasi",
                "Mehmonxona va dasturxon uchun 5 ta kompozitsiya",
                "1200000",
                "FIXED",
                ["5 ta gul kompozitsiya", "Vazalar"],
                "",
                "home/06.webp",
            ),
            (
                "To'liq uy bezagi",
                "Darvoza, hovli va mehmonxona",
                "3900000",
                "FIXED",
                ["Darvoza arkasi", "Hovli yoritishi", "Mehmonxona bezagi"],
                "",
                "home/02.webp",
            ),
        ],
    },
    {
        "key": "shirin",
        "name": "Shirin Bayram",
        "category": "BIRTHDAY_DECOR",
        "region": Region.SAMARKAND,
        "district": "Samarqand shahri",
        "address": "Dagbitskaya ko'chasi, 18",
        "base_price": M("500000"),
        "daily_capacity": 2,
        "description": "Ismli tug'ilgan kun bezagi: «Jannatim onam», «Dadajonim» kabi yozuvlar, sharlar va tort stoli.",
        "cover": "birthday/06.webp",
        "gallery": ["birthday/02.webp", "birthday/03.webp"],
        "packages": [
            (
                "Onajonim uchun",
                "Ismli yozuv, gullar va tort stoli",
                "850000",
                "FIXED",
                ["Ism yozuvi", "Gul kompozitsiya", "Tort stoli"],
                "",
                "birthday/06.webp",
            ),
            (
                "Sharli bayram",
                "Shar arka va 2 ta ustun",
                "550000",
                "FIXED",
                ["Shar arka", "2 shar ustun"],
                "",
                "birthday/02.webp",
            ),
        ],
    },
]


def asset(rel: str) -> ContentFile:
    path = ASSETS / rel
    return ContentFile(path.read_bytes(), name=path.name)


def existing(spec) -> ServiceProvider | None:
    return ServiceProvider.objects.filter(name=spec["name"], deleted_at__isnull=True).first()


def build_provider(spec, owner, *, public_phone: str = "") -> ServiceProvider:
    """One approved business with cover, gallery, cars and packages (``owner`` becomes its OWNER)."""
    provider = services.create_provider(
        None,
        owner,
        name=spec["name"],
        category=spec["category"],
        extra_category=spec.get("extra_category", ""),
        region=spec["region"],
        district=spec["district"],
        address=spec["address"],
        phone_number=public_phone,
        base_price=spec["base_price"],
        daily_capacity=spec["daily_capacity"],
        description=spec["description"],
    )
    provider.publication_status = PublicationStatus.APPROVED
    provider.cover_image.save(f"cover-{provider.pk.hex[:8]}.webp", asset(spec["cover"]), save=False)
    provider.save(update_fields=["publication_status", "cover_image"])
    for pos, rel in enumerate(spec["gallery"]):
        ProviderImage.objects.create(provider=provider, image=asset(rel), position=pos)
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
            image=asset(img),
            position=pos,
            decoration_included="FLAGS" in features or "LED_LIGHTS" in features,
        )
    for pos, (name, desc, price, unit, includes, kind, img) in enumerate(spec["packages"]):
        ServicePackage.objects.create(
            provider=provider,
            name=name,
            description=desc,
            price=M(price),
            price_unit=PriceUnit[unit],
            includes=includes,
            category=kind,
            position=pos,
            image=asset(img),
        )
    return provider
