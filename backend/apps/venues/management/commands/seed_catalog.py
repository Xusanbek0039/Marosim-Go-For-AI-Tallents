"""Development-only catalog data: approved venues (to'yxonalar), studios and customer accounts.

Idempotent: running it again skips what already exists (matched by phone / name).
    python manage.py seed_catalog [--password ...]
"""

import io
from decimal import Decimal

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from PIL import Image, ImageDraw, ImageFont

from apps.accounts.models import Role, User
from apps.studios.models import Studio
from apps.studios.services import sync_owner_membership
from apps.venues import scheduling
from apps.venues.models import (
    MembershipRole,
    PublicationStatus,
    Region,
    Venue,
    VenueHall,
    VenueMembership,
    VenueType,
)

# name, type, region, district, address, cap_min, cap_max, base_price (so'm), lat, lng, colours, description, halls
VENUES = [
    (
        "Oqsaroy To'yxonasi",
        VenueType.BANQUET_HALL,
        Region.TASHKENT_CITY,
        "Yunusobod",
        "Amir Temur ko'chasi, 108",
        150,
        600,
        45_000_000,
        "41.364500",
        "69.288000",
        ("#C9A227", "#7A4E1D"),
        "Zamonaviy dizayn, 2 ta katta zal, jonli musiqa sahnasi va keng avtoturargoh.",
        [("Oltin zal", 600, 45_000_000), ("Kumush zal", 300, 28_000_000)],
    ),
    (
        "Navro'z Saroyi",
        VenueType.BANQUET_HALL,
        Region.TASHKENT_CITY,
        "Chilonzor",
        "Bunyodkor shoh ko'chasi, 21",
        100,
        450,
        32_000_000,
        "41.275000",
        "69.204000",
        ("#E86A92", "#7B2C56"),
        "Milliy uslubdagi bezaklar, sharq taomlari va professional xizmat.",
        [("Katta zal", 450, 32_000_000)],
    ),
    (
        "Registon Palace",
        VenueType.BANQUET_HALL,
        Region.SAMARKAND,
        "Samarqand sh.",
        "Registon ko'chasi, 5",
        200,
        800,
        38_000_000,
        "39.654800",
        "66.975800",
        ("#2E86AB", "#1B3B6F"),
        "Samarqanddagi eng katta to'yxonalardan biri: 800 kishilik zal va VIP xonalar.",
        [("Registon zali", 800, 38_000_000), ("VIP zal", 120, 15_000_000)],
    ),
    (
        "Buxoro Gulshan",
        VenueType.RESTAURANT,
        Region.BUKHARA,
        "Buxoro sh.",
        "Bahouddin Naqshband ko'chasi, 44",
        50,
        250,
        18_000_000,
        "39.767500",
        "64.421000",
        ("#F2994A", "#8E3B12"),
        "Qadimiy Buxoro ruhidagi restoran, kichik va o'rta to'ylar uchun.",
        [("Asosiy zal", 250, 18_000_000)],
    ),
    (
        "Farg'ona Bog'i",
        VenueType.OUTDOOR,
        Region.FERGANA,
        "Farg'ona sh.",
        "Mustaqillik ko'chasi, 12",
        80,
        400,
        22_000_000,
        "40.384400",
        "71.784300",
        ("#27AE60", "#145A32"),
        "Ochiq osmon ostidagi bog'-to'yxona, favvoralar va yoritilgan yo'laklar.",
        [("Bog' maydoni", 400, 22_000_000)],
    ),
    (
        "Andijon Shodlik",
        VenueType.BANQUET_HALL,
        Region.ANDIJAN,
        "Andijon sh.",
        "Navoiy shoh ko'chasi, 77",
        120,
        500,
        26_000_000,
        "40.782100",
        "72.344200",
        ("#9B51E0", "#4A1E7A"),
        "Keng zal, zamonaviy yorug'lik va ovoz tizimi, tajribali oshpazlar.",
        [("Shodlik zali", 500, 26_000_000), ("Kichik zal", 150, 12_000_000)],
    ),
    (
        "Lola Kafe",
        VenueType.CAFE,
        Region.TASHKENT,
        "Qibray",
        "Qibray tumani, Bog'ishamol 3",
        20,
        120,
        8_000_000,
        "41.390000",
        "69.465000",
        ("#EB5757", "#7B1E1E"),
        "Fotiha, unashtiruv va kichik oilaviy tadbirlar uchun shinam kafe.",
        [("Kafe zali", 120, 8_000_000)],
    ),
    (
        "Xiva Yulduzi",
        VenueType.BANQUET_HALL,
        Region.KHOREZM,
        "Xiva sh.",
        "Ichan qal'a yonida, 2",
        100,
        350,
        20_000_000,
        "41.378400",
        "60.363900",
        ("#56CCF2", "#1E5F7A"),
        "Xorazm an'analariga mos to'yxona, lazgi raqs maydoni bilan.",
        [("Yulduz zali", 350, 20_000_000)],
    ),
]

# name, address, phone, colours, description
STUDIOS = [
    (
        "Nur Studio",
        "Toshkent, Mirzo Ulug'bek tumani",
        "+998901112233",
        ("#E86A92", "#5B2240"),
        "To'y video va fotosuratlari, 4K dron bilan suratga olish.",
    ),
    (
        "Oq Saroy Media",
        "Toshkent, Shayxontohur tumani",
        "+998901112234",
        ("#C9A227", "#5E4710"),
        "Kinematografik to'y filmlari va love-story syomkalar.",
    ),
    (
        "Visol Production",
        "Samarqand sh.",
        "+998901112235",
        ("#2E86AB", "#123456"),
        "Professional jamoa: 3 operator, montaj 10 kunda tayyor.",
    ),
    (
        "Lola Studio",
        "Farg'ona sh.",
        "+998901112236",
        ("#27AE60", "#0F3D22"),
        "Foto-sessiya, albom dizayni va to'y kliplari.",
    ),
    (
        "Kelajak Foto",
        "Buxoro sh.",
        "+998901112237",
        ("#F2994A", "#6B2C08"),
        "Arzon va sifatli: fotosurat + video paketlari.",
    ),
    (
        "Sharq Video",
        "Andijon sh.",
        "+998901112238",
        ("#9B51E0", "#38145E"),
        "Milliy to'ylar, sunnat va beshik to'ylari uchun video xizmat.",
    ),
]

# first, last, city
USERS = [
    ("Aziza", "Karimova", "Toshkent"),
    ("Jahongir", "Aliyev", "Toshkent"),
    ("Madina", "Yusupova", "Samarqand"),
    ("Sardor", "Tojiyev", "Buxoro"),
    ("Nilufar", "Ergasheva", "Farg'ona"),
    ("Bekzod", "Nazarov", "Andijon"),
    ("Shahzoda", "Qodirova", "Xiva"),
    ("Doston", "Rahimov", "Namangan"),
]


def venue_owner_phone(n: int) -> str:
    return f"+99891{2_000_000 + n:07d}"


def studio_owner_phone(n: int) -> str:
    return f"+99891{3_000_000 + n:07d}"


def customer_phone(n: int) -> str:
    return f"+99891{4_000_000 + n:07d}"


def _font(size: int):
    for name in ("arialbd.ttf", "DejaVuSans-Bold.ttf", "arial.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def cover(title: str, subtitle: str, colours: tuple[str, str], size=(960, 600)) -> ContentFile:
    """A gradient placeholder cover with the business name (WEBP, no metadata)."""
    w, h = size
    top, bottom = (Image.new("RGB", (1, 1), c).getpixel((0, 0)) for c in colours)
    img = Image.new("RGB", size)
    draw = ImageDraw.Draw(img)
    for y in range(h):
        t = y / (h - 1)
        draw.line([(0, y), (w, y)], fill=tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3)))
    # soft decorative circles
    overlay = Image.new("RGBA", size, (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    od.ellipse((w - 380, -160, w + 120, 340), fill=(255, 255, 255, 38))
    od.ellipse((-140, h - 260, 260, h + 140), fill=(255, 255, 255, 28))
    img = Image.alpha_composite(img.convert("RGBA"), overlay).convert("RGB")
    draw = ImageDraw.Draw(img)
    f1, f2 = _font(64), _font(30)
    tw = draw.textlength(title, font=f1)
    draw.text(((w - tw) / 2, h / 2 - 60), title, font=f1, fill="white")
    sw = draw.textlength(subtitle, font=f2)
    draw.text(((w - sw) / 2, h / 2 + 28), subtitle, font=f2, fill=(255, 255, 255, 220))
    buf = io.BytesIO()
    img.save(buf, "WEBP", quality=82)
    return ContentFile(buf.getvalue())


class Command(BaseCommand):
    help = "Create approved demo venues, studios and customer accounts (DEBUG only)."

    def add_arguments(self, parser):
        parser.add_argument("--password", default="Marosim-2026", help="Password for every seeded account")

    def _user(self, phone, password, first, last, role, address=""):
        user = User.objects.filter(phone_number=phone).first()
        if user:
            return user, False
        return (
            User.objects.create_user(
                phone_number=phone, password=password, first_name=first, last_name=last, role=role, address=address
            ),
            True,
        )

    @transaction.atomic
    def handle(self, *args, password, **options):
        if not settings.DEBUG:
            raise CommandError("seed_catalog only runs with DJANGO_DEBUG=true.")
        made = {"venues": 0, "studios": 0, "users": 0}

        for i, (name, vtype, region, district, address, cmin, cmax, price, lat, lng, colours, desc, halls) in enumerate(
            VENUES, start=1
        ):
            owner, new = self._user(
                venue_owner_phone(i), password, name.split()[0], "To'yxona", Role.VENUE_OWNER, address
            )
            made["users"] += new
            if Venue.objects.filter(name=name, deleted_at__isnull=True).exists():
                continue
            venue = Venue(
                name=name,
                description=desc,
                venue_type=vtype,
                address=address,
                region=region,
                district=district,
                latitude=Decimal(lat),
                longitude=Decimal(lng),
                phone_number=venue_owner_phone(i),
                capacity_min=cmin,
                capacity_max=cmax,
                base_price=Decimal(price),
                publication_status=PublicationStatus.APPROVED,
            )
            venue.cover_image.save(
                f"seed-venue-{i}.webp", cover(name, f"{district} · {cmax} kishigacha", colours), save=False
            )
            venue.save()
            VenueMembership.objects.create(venue=venue, user=owner, role=MembershipRole.OWNER)
            for hall_name, capacity, hall_price in halls:
                hall = VenueHall.objects.create(
                    venue=venue, name=hall_name, capacity=capacity, base_price=Decimal(hall_price)
                )
                scheduling.create_default_sessions(hall)
            made["venues"] += 1

        for i, (name, address, phone, colours, desc) in enumerate(STUDIOS, start=1):
            owner, new = self._user(studio_owner_phone(i), password, name.split()[0], "Studiya", Role.STUDIO, address)
            made["users"] += new
            if Studio.objects.filter(name=name, deleted_at__isnull=True).exists():
                continue
            studio = Studio(name=name, description=desc, address=address, phone_number=phone, responsible_user=owner)
            studio.profile_picture.save(f"seed-studio-{i}.webp", cover(name, address, colours, (600, 600)), save=False)
            studio.save()
            sync_owner_membership(studio)
            made["studios"] += 1

        for i, (first, last, city) in enumerate(USERS, start=1):
            _, new = self._user(customer_phone(i), password, first, last, Role.USER, city)
            made["users"] += new

        self.stdout.write(
            self.style.SUCCESS(
                f"Catalog ready: +{made['venues']} to'yxona, +{made['studios']} studiya, +{made['users']} akkaunt.\n"
                f"  Mijozlar:   {customer_phone(1)} .. {customer_phone(len(USERS))}\n"
                f"  To'yxonalar: {venue_owner_phone(1)} .. {venue_owner_phone(len(VENUES))}\n"
                f"  Studiyalar: {studio_owner_phone(1)} .. {studio_owner_phone(len(STUDIOS))}\n"
                f"  Parol: {password}"
            )
        )
