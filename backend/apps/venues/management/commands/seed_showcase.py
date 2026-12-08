"""Fill the demo catalog (``load_catalog``) with activity so the apps don't open on empty screens:
hall bookings (confirmed events, open requests, a closed slot, a rejected request), an AI-planner budget
plan per demo customer, and a finished ceremony gallery for three of them.

    python manage.py seed_showcase

It only touches the catalog's own demo venues, studios and customer accounts, and each of them only while
it has nothing of that kind yet (a venue with no bookings ever, a customer with no plan / no ceremony ever).
So it is safe on every deploy: once filled, or once real data exists, it does nothing. Dates are relative to
the day it runs. Venue-entered events carry no phone number, so no real number is shown on a fake booking.
"""

import datetime
import random
from decimal import Decimal
from pathlib import Path

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.ceremonies.models import (
    Ceremony,
    CeremonyOwnership,
    CeremonyStatus,
    OwnershipStatus,
    OwnerType,
)
from apps.ceremonies.models import EventType as CeremonyEventType
from apps.event_planner import services as planner
from apps.event_planner.models import BudgetCategory as C
from apps.event_planner.models import (
    BudgetItem,
    EventPlan,
    PlanStatus,
    PlanStyle,
    PriceStatus,
    SourceKind,
    SourceType,
)
from apps.event_planner.models import BudgetUnit as U
from apps.event_planner.models import EventType as PlanEventType
from apps.studios.models import Studio
from apps.venues.management.commands.seed_catalog import STUDIOS, USERS, VENUES, customer_phone
from apps.venues.models import BookingEventType as E
from apps.venues.models import (
    BookingSource,
    HallBooking,
    HallSession,
    Venue,
)
from apps.venues.models import BookingStatus as S

ASSETS = Path(settings.BASE_DIR) / "catalog_assets"

# Venue-entered events (no account, no phone).
CONTACTS = [
    "Rustam Xolmatov",
    "Dilnoza Saidova",
    "Otabek Yo'ldoshev",
    "Malika Abdullayeva",
    "Sherzod Karimov",
    "Gulnora Toshpo'latova",
    "Jasur Mirzayev",
    "Kamola Ismoilova",
    "Farrux Usmonov",
    "Zarina Hamidova",
    "Ulug'bek Sobirov",
    "Nodira Rahimova",
]
VENUE_NOTES = ["Avans 30% olindi", "Menyu: milliy + yevropa", "Jonli musiqa kelishilgan", "To'liq to'langan", ""]
REQUEST_NOTES = [
    "Assalomu alaykum, shu kunga zal bo'shmi? Narx va menyuni bilmoqchimiz.",
    "Kelin-kuyov uchun alohida xona kerak bo'ladi.",
    "Mehmonlar soni biroz o'zgarishi mumkin, oldindan kelishib olsak.",
    "Nahorgi osh uchun so'rayapmiz, tafsilotlarini telefonda gaplashsak.",
]
EVENT_TYPES = [E.WEDDING, E.WEDDING, E.WEDDING, E.NAHOR, E.ENGAGEMENT, E.SUNNAT, E.BIRTHDAY, E.ANNIVERSARY]

# Customer n (1-based, as in seed_catalog.USERS) → venue n they plan / asked for (1-based, seed_catalog.VENUES).
CUSTOMER_VENUE = {1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 1, 8: 2}
# Customers who get a finished ceremony gallery: customer n → (studio n, owner type, days ago).
GALLERIES = {1: (1, OwnerType.BRIDE, 46), 2: (2, OwnerType.GROOM, 74), 5: (3, OwnerType.BRIDE, 120)}


def plan_day(today: datetime.date, n: int) -> datetime.date:
    """Customer n's wedding day: their plan's date and, at their chosen venue, the confirmed booking."""
    return today + datetime.timedelta(days=60 + n * 7)


def _money(n: int) -> Decimal:
    return Decimal(n)


class Command(BaseCommand):
    help = "Namuna katalogni bronlar, AI rejalar va marosim galereyalari bilan to'ldiradi (bo'sh bo'lsa)."

    @transaction.atomic
    def handle(self, *args, **options):
        today = timezone.localdate()
        now = timezone.now()
        customers = {i: User.objects.filter(phone_number=customer_phone(i)).first() for i in range(1, len(USERS) + 1)}
        customers = {i: u for i, u in customers.items() if u is not None}
        venues = {}
        for i, row in enumerate(VENUES, start=1):
            venue = Venue.objects.filter(name=row[0], deleted_at__isnull=True).first()
            if venue is not None:
                venues[i] = venue
        made = {"bookings": 0, "plans": 0, "galleries": 0}

        for i, venue in venues.items():
            if HallBooking.objects.filter(hall__venue=venue).exists():
                continue
            made["bookings"] += self._bookings(i, venue, customers, today, now)

        for n, user in customers.items():
            if not EventPlan.objects.filter(owner=user).exists():
                self._plan(n, user, venues.get(CUSTOMER_VENUE.get(n, 1)), today)
                made["plans"] += 1
            if n in GALLERIES and not CeremonyOwnership.objects.filter(user=user).exists():
                if self._gallery(n, user, today, now):
                    made["galleries"] += 1

        self.stdout.write(
            self.style.SUCCESS(
                f"Namuna faollik: +{made['bookings']} bron, +{made['plans']} reja, +{made['galleries']} galereya."
            )
        )

    # ------------------------------------------------------------------ bookings
    def _bookings(self, i: int, venue: Venue, customers: dict, today: datetime.date, now) -> int:
        rnd = random.Random(f"showcase-{i}")  # noqa: S311 - repeatable demo data, not security
        owner = venue.memberships.filter(role="OWNER").select_related("user").first()
        owner = owner.user if owner else None
        sessions = list(
            HallSession.objects.filter(hall__venue=venue, hall__deleted_at__isnull=True, is_active=True)
            .select_related("hall")
            .order_by("hall__created_at", "starts_at")
        )
        if not sessions:
            return 0
        evening = [s for s in sessions if s.starts_at.hour >= 17] or sessions
        taken: set[tuple] = set()
        rows: list[HallBooking] = []

        def pick(pool, day):
            free = [s for s in pool if (s.pk, day) not in taken]
            return rnd.choice(free) if free else None

        def guests(hall):
            return max(30, int(hall.capacity * rnd.uniform(0.55, 0.95)) // 10 * 10)

        def occupying(day, status, pool=None, **extra):
            session = pick(pool or evening, day)
            if session is None:
                return
            taken.add((session.pk, day))
            hall = session.hall
            fields = {
                "hall": hall,
                "session": session,
                "date": day,
                "status": status,
                "event_type": rnd.choice(EVENT_TYPES),
                "currency": "UZS",
            }
            if status == S.CONFIRMED:
                fields.update(
                    guest_count=guests(hall),
                    quoted_price=hall.base_price,
                    decided_by=owner,
                    decided_at=now,
                )
            fields.update(extra)
            if "requester" not in fields and status == S.CONFIRMED:
                fields.update(
                    source=BookingSource.VENUE,
                    contact_name=rnd.choice(CONTACTS),
                    venue_note=rnd.choice(VENUE_NOTES),
                )
            rows.append(HallBooking(**fields))

        # Confirmed events: a busy past few weeks, today's event, and the coming two months.
        offsets = [-24, -19, -12, -9, -5, -2, 0, 3, 5, 9, 12, 16, 19, 26, 33, 40, 47, 54]
        offsets.remove(rnd.choice([-12, 16]))
        for k, off in enumerate(offsets):
            day = today + datetime.timedelta(days=off)
            pool = sessions if k % 4 == 0 else evening
            occupying(day, S.CONFIRMED, pool)
            if off in (5, 19, 40) and len(sessions) > 1:  # a second (nahor / kunduzgi) event on busy days
                occupying(day, S.CONFIRMED, [s for s in sessions if s.starts_at.hour < 17] or sessions)

        # One slot the venue closed (renovation / own event).
        occupying(
            today + datetime.timedelta(days=22),
            S.BLOCKED,
            source=BookingSource.VENUE,
            event_type=E.OTHER,
            venue_note="Zal ta'mirlanadi",
        )

        # The customer who planned this venue: confirmed on their plan's date. Other regulars only asked.
        regulars = [n for n, v in CUSTOMER_VENUE.items() if v == i and n in customers]
        if regulars:
            occupying(
                plan_day(today, regulars[0]),
                S.CONFIRMED,
                source=BookingSource.USER,
                requester=customers[regulars[0]],
                event_type=E.WEDDING,
                note="Rahmat, kutamiz!",
                venue_note="Avans 30% olindi",
            )

        # Open requests (a request never occupies the slot): the other regulars plus two customers who are
        # comparing venues, rotated so each customer has only a couple of open requests in total.
        pool = [n for n in customers if n not in regulars]
        shoppers = [pool[(i * 2 + k) % len(pool)] for k in range(2)] if pool else []
        for k, n in enumerate(regulars[1:] + shoppers):
            day = today + datetime.timedelta(days=[61, 11, 28, 37][k % 4] + (i % 3))
            session = pick(evening, day)
            if session is None:
                continue
            rows.append(
                HallBooking(
                    hall=session.hall,
                    session=session,
                    date=day,
                    status=S.REQUESTED,
                    source=BookingSource.USER,
                    requester=customers[n],
                    event_type=E.WEDDING if k != 2 else E.NAHOR,
                    guest_count=guests(session.hall),
                    quoted_price=session.hall.base_price,
                    note=REQUEST_NOTES[(i + k) % len(REQUEST_NOTES)],
                )
            )

        # One request the venue turned down (its date was already taken).
        if pool:
            day = today + datetime.timedelta(days=5)
            session = sessions[-1]
            rows.append(
                HallBooking(
                    hall=session.hall,
                    session=session,
                    date=day,
                    status=S.REJECTED,
                    source=BookingSource.USER,
                    requester=customers[pool[(i * 3 + 5) % len(pool)]],
                    event_type=E.BIRTHDAY,
                    guest_count=80,
                    quoted_price=session.hall.base_price,
                    decided_by=owner,
                    decided_at=now,
                    venue_note="Shu kun band edi",
                )
            )

        HallBooking.objects.bulk_create(rows)
        return len(rows)

    # --------------------------------------------------------------------- plans
    def _plan(self, n: int, user: User, venue: Venue | None, today: datetime.date) -> None:
        rnd = random.Random(f"plan-{n}")  # noqa: S311 - repeatable demo data, not security
        hall = venue.halls.filter(deleted_at__isnull=True).order_by("created_at").first() if venue else None
        guests = 350 if n == 1 else rnd.choice([150, 200, 250, 300, 400])
        studio = Studio.objects.filter(name=STUDIOS[(n - 1) % len(STUDIOS)][0], deleted_at__isnull=True).first()
        names = {1: "Aziza va Javohir to'yi", 2: "Jahongirning nikoh to'yi", 3: "Madinaning to'yi"}
        plan = EventPlan.objects.create(
            owner=user,
            title=names.get(n, f"{user.first_name}ning to'yi"),
            event_type=PlanEventType.TOY,
            event_date=plan_day(today, n),
            region=venue.region if venue else "",
            district=venue.district if venue else "",
            guest_count=guests,
            total_budget=_money(rnd.choice([180, 220, 250, 300]) * 1_000_000 if n != 1 else 280_000_000),
            style=PlanStyle.STANDARD if n % 3 else PlanStyle.PREMIUM,
            priorities=[C.VENUE, C.FOOD, C.PHOTO_VIDEO],
            wishes="Milliy uslubda, jonli musiqa va chiroyli bezak bilan.",
            status=PlanStatus.ACTIVE,
        )
        items = []
        if hall is not None:
            items.append(
                BudgetItem(
                    plan=plan,
                    category=C.VENUE,
                    title=f"{venue.name} — {hall.name}",
                    unit=U.EVENT,
                    unit_price=hall.base_price,
                    source_type=SourceType.PLATFORM_SERVICE,
                    source_kind=SourceKind.VENUE_HALL,
                    source_reference=str(hall.pk),
                    price_status=PriceStatus.VERIFIED,
                    price_checked_at=timezone.now(),
                )
            )
        items += [
            BudgetItem(
                plan=plan,
                category=C.FOOD,
                title="Dasturxon (milliy + yevropa menyu)",
                unit=U.PERSON,
                per_guest=True,
                unit_price=_money(280_000),
                unit_price_max=_money(350_000),
            ),
            BudgetItem(
                plan=plan,
                category=C.PHOTO_VIDEO,
                title=f"{studio.name} — foto va video" if studio else "Foto va video",
                unit=U.SERVICE,
                unit_price=_money(12_000_000),
                unit_price_max=_money(18_000_000),
                source_type=SourceType.PLATFORM_SERVICE if studio else SourceType.MANUAL,
                source_kind=SourceKind.STUDIO if studio else SourceKind.NONE,
                source_reference=str(studio.pk) if studio else "",
            ),
            BudgetItem(
                plan=plan,
                category=C.HOST_DJ,
                title="Boshlovchi va DJ",
                unit=U.EVENT,
                unit_price=_money(6_000_000),
                unit_price_max=_money(9_000_000),
            ),
            BudgetItem(
                plan=plan,
                category=C.ARTISTS,
                title="Xonanda (2 ta qo'shiq to'plami)",
                unit=U.EVENT,
                unit_price=_money(15_000_000),
                unit_price_max=_money(25_000_000),
            ),
            BudgetItem(
                plan=plan,
                category=C.DECOR,
                title="Zal va sahna bezagi",
                unit=U.SET,
                unit_price=_money(10_000_000),
                unit_price_max=_money(14_000_000),
            ),
            BudgetItem(
                plan=plan,
                category=C.CAKE_EXTRAS,
                title="To'y torti va ichimliklar",
                unit=U.SET,
                unit_price=_money(4_500_000),
            ),
            BudgetItem(
                plan=plan,
                category=C.TRANSPORT,
                title="Kortej (5 ta mashina)",
                unit=U.SERVICE,
                unit_price=_money(3_500_000),
                unit_price_max=_money(5_000_000),
            ),
            BudgetItem(
                plan=plan,
                category=C.INVITATIONS_OTHER,
                title="Taklifnomalar",
                unit=U.PIECE,
                quantity=Decimal(guests // 2),
                unit_price=_money(15_000),
            ),
        ]
        for pos, item in enumerate(items):
            item.position = pos
        BudgetItem.objects.bulk_create(items)
        planner.recalculate(plan)

    # ------------------------------------------------------------------ galleries
    def _gallery(self, n: int, user: User, today: datetime.date, now) -> bool:
        studio_n, owner_type, days_ago = GALLERIES[n]
        studio = Studio.objects.filter(name=STUDIOS[studio_n - 1][0], deleted_at__isnull=True).first()
        photos = sorted((ASSETS / "portfolio").glob("*.webp")) or sorted((ASSETS / "gallery").glob("*.webp"))
        if studio is None or not photos:
            return False
        partner = {1: "Javohir", 2: "Sevara", 5: "Akmal"}.get(n, "")
        ceremony = Ceremony.objects.create(
            studio=studio,
            title=f"{user.first_name} va {partner} — nikoh to'yi" if partner else f"{user.first_name} — to'y",
            event_type=CeremonyEventType.WEDDING,
            event_date=today - datetime.timedelta(days=days_ago),
            description="To'y kunining eng yorqin lahzalari: nikoh, kelin salom va kechki bazm.",
            status=CeremonyStatus.READY,
            created_by=studio.responsible_user,
        )
        photo = photos[(n * 3) % len(photos)]
        ceremony.cover_image.save(f"showcase-{ceremony.pk}.webp", ContentFile(photo.read_bytes()), save=True)
        CeremonyOwnership.objects.create(
            ceremony=ceremony,
            user=user,
            owner_type=owner_type,
            invited_by=studio.responsible_user,
            status=OwnershipStatus.ACCEPTED,
            accepted_at=now,
        )
        return True
