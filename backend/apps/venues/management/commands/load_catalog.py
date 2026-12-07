"""Fill an empty installation with a ready catalog: approved venues with halls, cover and gallery photos,
studios with a profile picture and portfolio, and customer accounts — each account with a profile picture.

    python manage.py load_catalog --password <password for every account>

Idempotent: what already exists (matched by phone / name) is kept; missing pictures are added. Photos come
from ``backend/catalog_assets`` (CC0 / public domain, see SOURCES.txt). The business data is shared with
``seed_catalog``; unlike that command this one also runs with DEBUG off, and sets no public business phone.
"""

import io
from decimal import Decimal
from pathlib import Path

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from PIL import Image, ImageDraw, ImageFont

from apps.accounts.models import Role, User
from apps.studios.models import PortfolioKind, PortfolioStorage, Studio, StudioImage
from apps.studios.services import sync_owner_membership
from apps.venues import scheduling
from apps.venues.management.commands.seed_catalog import (
    STUDIOS,
    USERS,
    VENUES,
    customer_phone,
    studio_owner_phone,
    venue_owner_phone,
)
from apps.venues.models import MembershipRole, PublicationStatus, Venue, VenueHall, VenueImage, VenueMembership

ASSETS = Path(settings.BASE_DIR) / "catalog_assets"
GALLERY_PER_VENUE = 3
PORTFOLIO_PER_STUDIO = 4
CAPTIONS = ["To'y kuni", "Nikoh lahzasi", "Kelin-kuyov", "Oilaviy xotira", "Bayram dasturxoni", "Kechki marosim"]
# Profile-picture gradients (the apps' wine → amber family).
AVATAR_COLOURS = [("#640023", "#9b4500"), ("#881337", "#b45309"), ("#7d1233", "#c2410c"), ("#4a0420", "#9b4500")]


def _photos(group: str) -> list[Path]:
    files = sorted((ASSETS / group).glob("*.webp"))
    if not files:
        raise CommandError(f"{ASSETS / group}: rasmlar topilmadi")
    return files


def _file(path: Path) -> ContentFile:
    return ContentFile(path.read_bytes())


def avatar(first: str, last: str, n: int) -> ContentFile:
    """A round-friendly square profile picture with the person's initials (WEBP)."""
    size = 400
    top, bottom = (Image.new("RGB", (1, 1), c).getpixel((0, 0)) for c in AVATAR_COLOURS[n % len(AVATAR_COLOURS)])
    img = Image.new("RGB", (size, size))
    draw = ImageDraw.Draw(img)
    for y in range(size):
        t = y / (size - 1)
        draw.line([(0, y), (size, y)], fill=tuple(round(a + (b - a) * t) for a, b in zip(top, bottom, strict=True)))
    initials = (first[:1] + last[:1]).upper()
    font = ImageFont.load_default(size=150)
    box = draw.textbbox((0, 0), initials, font=font)
    x, y = (size - (box[2] - box[0])) / 2 - box[0], (size - (box[3] - box[1])) / 2 - box[1]
    draw.text((x, y), initials, font=font, fill=(255, 255, 255))
    buf = io.BytesIO()
    img.save(buf, "WEBP", quality=88)
    return ContentFile(buf.getvalue())


class Command(BaseCommand):
    help = "To'yxonalar, studiyalar va mijozlarni rasmlari bilan yaratadi (bo'sh bazani to'ldirish)."

    def add_arguments(self, parser):
        parser.add_argument("--password", required=True, help="Har bir yangi hisob uchun parol")

    def _user(self, phone, password, first, last, role, address, n):
        user = User.objects.filter(phone_number=phone).first()
        new = user is None
        if new:
            user = User.objects.create_user(
                phone_number=phone, password=password, first_name=first, last_name=last, role=role, address=address
            )
        if not user.profile_picture:
            user.profile_picture.save(f"avatar-{n}.webp", avatar(user.first_name, user.last_name, n), save=True)
        return user, new

    @transaction.atomic
    def handle(self, *args, password, **options):
        if len(password) < 8:
            raise CommandError("Parol kamida 8 belgidan iborat bo'lsin.")
        halls_pool, gallery_pool = _photos("halls"), _photos("gallery")
        studio_pool, portfolio_pool = _photos("studios"), _photos("portfolio")
        made = {"venues": 0, "studios": 0, "users": 0, "photos": 0}
        n = 0

        for i, (name, vtype, region, district, address, cmin, cmax, price, lat, lng, _c, desc, halls) in enumerate(
            VENUES, start=1
        ):
            n += 1
            owner, new = self._user(
                venue_owner_phone(i), password, name.split()[0], "To'yxona", Role.VENUE_OWNER, address, n
            )
            made["users"] += new
            venue = Venue.objects.filter(name=name, deleted_at__isnull=True).first()
            if venue is None:
                venue = Venue.objects.create(
                    name=name,
                    description=desc,
                    venue_type=vtype,
                    address=address,
                    region=region,
                    district=district,
                    latitude=Decimal(lat),
                    longitude=Decimal(lng),
                    capacity_min=cmin,
                    capacity_max=cmax,
                    base_price=Decimal(price),
                    publication_status=PublicationStatus.APPROVED,
                )
                VenueMembership.objects.create(venue=venue, user=owner, role=MembershipRole.OWNER)
                for hall_name, capacity, hall_price in halls:
                    hall = VenueHall.objects.create(
                        venue=venue, name=hall_name, capacity=capacity, base_price=Decimal(hall_price)
                    )
                    scheduling.create_default_sessions(hall)
                made["venues"] += 1
            if not venue.cover_image:
                venue.cover_image.save(f"cover-{i}.webp", _file(halls_pool[(i - 1) % len(halls_pool)]), save=True)
                made["photos"] += 1
            if not venue.images.exists():
                for pos in range(GALLERY_PER_VENUE):
                    photo = gallery_pool[((i - 1) * GALLERY_PER_VENUE + pos) % len(gallery_pool)]
                    image = VenueImage(venue=venue, position=pos)
                    image.image.save(f"gallery-{i}-{pos}.webp", _file(photo), save=True)
                    made["photos"] += 1

        for i, (name, address, _phone, _c, desc) in enumerate(STUDIOS, start=1):
            n += 1
            owner, new = self._user(
                studio_owner_phone(i), password, name.split()[0], "Studiya", Role.STUDIO, address, n
            )
            made["users"] += new
            studio = Studio.objects.filter(name=name, deleted_at__isnull=True).first()
            if studio is None:
                studio = Studio.objects.create(name=name, description=desc, address=address, responsible_user=owner)
                sync_owner_membership(studio)
                made["studios"] += 1
            if not studio.profile_picture:
                studio.profile_picture.save(
                    f"studio-{i}.webp", _file(studio_pool[(i - 1) % len(studio_pool)]), save=True
                )
                made["photos"] += 1
            if not studio.images.exists():
                for pos in range(PORTFOLIO_PER_STUDIO):
                    photo = portfolio_pool[((i - 1) * PORTFOLIO_PER_STUDIO + pos) % len(portfolio_pool)]
                    item = StudioImage(
                        studio=studio,
                        kind=PortfolioKind.IMAGE,
                        storage=PortfolioStorage.LOCAL,
                        position=pos,
                        mime_type="image/webp",
                        size_bytes=photo.stat().st_size,
                        caption=CAPTIONS[(i + pos) % len(CAPTIONS)],
                    )
                    item.image.save(f"portfolio-{i}-{pos}.webp", _file(photo), save=True)
                    made["photos"] += 1

        for i, (first, last, city) in enumerate(USERS, start=1):
            n += 1
            _, new = self._user(customer_phone(i), password, first, last, Role.USER, city, n)
            made["users"] += new

        self.stdout.write(
            self.style.SUCCESS(
                f"Katalog: +{made['venues']} to'yxona, +{made['studios']} studiya, +{made['users']} hisob, "
                f"+{made['photos']} rasm."
            )
        )
