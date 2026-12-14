"""Availability, quotes and bookings of event services — every write path and rule lives here.

Model (user decision 2026-12-12): a couple books a provider for one date (optionally a start time
and hours). A provider serves at most ``daily_capacity`` orders a day; a day the provider closed
(BLOCKED) takes nothing; a kortej car rides in at most one confirmed order a day.

A day is *free* when it is not closed and fewer than ``daily_capacity`` CONFIRMED orders hold it.
REQUESTED orders take nothing: the provider confirms as many as it can serve, and the requests
left over once the day is full (or whose cars got taken) are rejected automatically.

Every state change that may take capacity locks the provider row (``SELECT … FOR UPDATE`` on
PostgreSQL) and re-checks inside the transaction, so two parallel confirmations cannot overbook.
"""

import datetime
from decimal import Decimal

from django.db import IntegrityError, transaction
from django.db.models import Count, Q
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import APIException, ValidationError

from apps.audit.services import AuditAction, record

from . import notifications
from .models import (
    OPEN_STATUSES,
    BookingSource,
    BookingStatus,
    CarFeature,
    PriceUnit,
    PublicationStatus,
    ServiceBooking,
    ServiceCategory,
    ServicePackage,
    ServiceProvider,
)

#: How far ahead a date may be requested / shown.
MAX_DAYS_AHEAD = 730
#: Widest calendar window one request may load (a month view plus overflow weeks).
MAX_RANGE_DAYS = 62
#: Open (REQUESTED) requests one couple may have at a time — anti-spam.
MAX_OPEN_REQUESTS_PER_USER = 10


class DayFull(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "Bu kunga buyurtmalar to'lgan yoki kun yopiq."
    default_code = "day_full"


class CarTaken(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "Tanlangan mashina shu kunga band."
    default_code = "car_taken"


def today() -> datetime.date:
    return timezone.localdate()  # TIME_ZONE = Asia/Tashkent


# ------------------------------------------------------------------- ranges
def parse_date(value, field: str = "date") -> datetime.date:
    try:
        return datetime.date.fromisoformat(str(value))
    except (TypeError, ValueError):
        raise ValidationError({field: ["Sana YYYY-MM-DD formatida bo'lishi kerak."]}) from None


def parse_range(params) -> tuple[datetime.date, datetime.date]:
    start = parse_date(params.get("from"), "from")
    end = parse_date(params.get("to"), "to")
    if end < start:
        raise ValidationError({"to": ["'to' sanasi 'from' dan oldin bo'lmasligi kerak."]})
    if (end - start).days >= MAX_RANGE_DAYS:
        raise ValidationError({"to": [f"Oraliq {MAX_RANGE_DAYS} kundan oshmasligi kerak."]})
    return start, end


def _check_date(date: datetime.date, *, allow_past: bool = False) -> None:
    if not allow_past and date < today():
        raise ValidationError({"date": ["O'tgan sana uchun buyurtma berib bo'lmaydi."]})
    if date > today() + datetime.timedelta(days=MAX_DAYS_AHEAD):
        raise ValidationError({"date": ["Sana juda uzoq (ko'pi bilan 2 yil oldindan)."]})


# ------------------------------------------------------------------- public
def public_providers():
    from apps.subscriptions.billing import visible_q

    return ServiceProvider.objects.filter(
        visible_q("provider"),
        deleted_at__isnull=True,
        is_active=True,
        publication_status=PublicationStatus.APPROVED,
    )


def public_packages(provider: ServiceProvider):
    return provider.packages.filter(deleted_at__isnull=True, is_active=True)


def public_cars(provider: ServiceProvider):
    return provider.cars.filter(deleted_at__isnull=True, is_active=True)


def _day_load(provider: ServiceProvider, start: datetime.date, end: datetime.date) -> dict:
    """``{date: (confirmed_count, blocked)}`` for days that have any occupying entry."""
    rows = (
        ServiceBooking.objects.filter(provider=provider, date__gte=start, date__lte=end)
        .values("date")
        .annotate(
            confirmed=Count("id", filter=Q(status=BookingStatus.CONFIRMED)),
            blocked=Count("id", filter=Q(status=BookingStatus.BLOCKED)),
        )
    )
    return {r["date"]: (r["confirmed"], r["blocked"] > 0) for r in rows if r["confirmed"] or r["blocked"]}


def busy_cars(provider: ServiceProvider, start: datetime.date, end: datetime.date) -> dict:
    """``{date: {car_id}}`` of cars in a CONFIRMED order."""
    rows = ServiceBooking.cars.through.objects.filter(
        servicebooking__provider=provider,
        servicebooking__status=BookingStatus.CONFIRMED,
        servicebooking__date__gte=start,
        servicebooking__date__lte=end,
    ).values_list("servicebooking__date", "kortejcar_id")
    out: dict = {}
    for day, car_id in rows:
        out.setdefault(day, set()).add(car_id)
    return out


def availability(provider: ServiceProvider, start: datetime.date, end: datetime.date) -> dict:
    """``{iso_date: {"remaining": n, "busy_cars": [ids]}}`` for every bookable day of the range.

    Past days and full / closed days are left out — the calendar shows them as unavailable.
    """
    load = _day_load(provider, start, end)
    cars = busy_cars(provider, start, end)
    out: dict = {}
    day = max(start, today())
    while day <= end:
        confirmed, blocked = load.get(day, (0, False))
        remaining = 0 if blocked else max(provider.daily_capacity - confirmed, 0)
        if remaining:
            out[day.isoformat()] = {"remaining": remaining, "busy_cars": sorted(str(c) for c in cars.get(day, ()))}
        day += datetime.timedelta(days=1)
    return out


def free_on(providers, date: datetime.date) -> set:
    """Ids of ``providers`` that still take orders on ``date``."""
    rows = (
        ServiceBooking.objects.filter(provider__in=providers, date=date)
        .values("provider_id")
        .annotate(
            confirmed=Count("id", filter=Q(status=BookingStatus.CONFIRMED)),
            blocked=Count("id", filter=Q(status=BookingStatus.BLOCKED)),
        )
    )
    load = {r["provider_id"]: (r["confirmed"], r["blocked"] > 0) for r in rows}
    free = set()
    for p in providers:
        confirmed, blocked = load.get(p.pk, (0, False))
        if not blocked and confirmed < p.daily_capacity:
            free.add(p.pk)
    return free


# -------------------------------------------------------------------- quote
def effective_hours(package: ServicePackage | None, cars, hours: int | None) -> int | None:
    """Hours actually charged: at least every chosen item's minimum. ``None`` = no hourly item."""
    minimums = [c.min_hours for c in cars]
    if package is not None and package.price_unit == PriceUnit.HOURLY:
        minimums.append(package.min_hours)
    if not minimums:
        return None
    return max([hours or 0, *minimums])


def quote(package: ServicePackage | None, cars, hours: int | None) -> Decimal:
    total = Decimal("0")
    if package is not None:
        if package.price_unit == PriceUnit.HOURLY:
            total += package.price * max(hours or 0, package.min_hours)
        else:
            total += package.price
    for car in cars:
        total += car.hourly_price * max(hours or 0, car.min_hours)
    return total


def resolve_items(provider: ServiceProvider, package_id, car_ids, *, public: bool):
    """The package and cars of an order, all belonging to ``provider`` (and active when ``public``)."""
    package = None
    if package_id:
        packages = provider.packages.filter(deleted_at__isnull=True)
        if public:
            packages = packages.filter(is_active=True)
        package = packages.filter(pk=package_id).first()
        if package is None:
            raise ValidationError({"package": ["Paket topilmadi yoki faol emas."]})
    car_ids = list(dict.fromkeys(car_ids or []))
    cars = []
    if car_ids:
        if provider.category != ServiceCategory.KORTEJ:
            raise ValidationError({"cars": ["Mashina faqat kortej xizmatida tanlanadi."]})
        qs = provider.cars.filter(deleted_at__isnull=True, pk__in=car_ids)
        if public:
            qs = qs.filter(is_active=True)
        cars = list(qs)
        if len(cars) != len(car_ids):
            raise ValidationError({"cars": ["Mashina topilmadi yoki faol emas."]})
    return package, cars


def kortej_need(provider: ServiceProvider, cars_needed, required_features) -> list:
    """Check a kortej order given as "N cars with these extras"; return the cars the quote is estimated on.

    The couple does not pick cars: the group decides which of its cars ride. The group must have at
    least ``cars_needed`` active cars, and every wanted extra must be on at least one of them.
    """
    features = list(dict.fromkeys(required_features or []))
    if not cars_needed:
        if features:
            raise ValidationError({"cars_needed": ["Nechta mashina kerakligini kiriting."]})
        return []
    if provider.category != ServiceCategory.KORTEJ:
        raise ValidationError({"cars_needed": ["Mashina soni faqat kortej xizmatida beriladi."]})
    pool = list(public_cars(provider))
    if cars_needed > len(pool):
        raise ValidationError({"cars_needed": [f"Bu kortejda hozir {len(pool)} ta mashina bor."]})
    have = {f for car in pool for f in (car.features or [])}
    missing = [f for f in features if f not in have]
    if missing:
        labels = ", ".join(str(CarFeature(f).label) for f in missing)
        raise ValidationError({"required_features": [f"Bu kortej mashinalarida yo'q: {labels}."]})
    wanted = set(features)
    pool.sort(key=lambda car: (-len(wanted & set(car.features or [])), car.hourly_price))
    return pool[:cars_needed]


def priced_cars(provider: ServiceProvider, cars, details) -> list:
    """Cars a quote is counted on: the chosen ones, else the estimate for ``cars_needed``."""
    estimate = kortej_need(provider, details.get("cars_needed"), details.get("required_features"))
    return cars or estimate


# ------------------------------------------------------------------ writes
def _lock(provider: ServiceProvider) -> ServiceProvider:
    return ServiceProvider.objects.select_for_update().get(pk=provider.pk)


def _ensure_capacity(provider: ServiceProvider, date: datetime.date, cars, exclude_pk=None) -> None:
    """Raise 409 when ``date`` is closed, full, or one of ``cars`` already rides that day."""
    day = ServiceBooking.objects.filter(provider=provider, date=date)
    if exclude_pk is not None:
        day = day.exclude(pk=exclude_pk)
    if day.filter(status=BookingStatus.BLOCKED).exists():
        raise DayFull()
    if day.filter(status=BookingStatus.CONFIRMED).count() >= provider.daily_capacity:
        raise DayFull()
    if cars:
        taken = ServiceBooking.cars.through.objects.filter(
            servicebooking__in=day.filter(status=BookingStatus.CONFIRMED), kortejcar__in=cars
        ).exists()
        if taken:
            raise CarTaken()


def _reject_leftovers(request, booking: ServiceBooking) -> None:
    """After a confirmation: reject the day's requests that can no longer be served."""
    provider = booking.provider
    day = ServiceBooking.objects.filter(provider=provider, date=booking.date)
    full = day.filter(status=BookingStatus.CONFIRMED).count() >= provider.daily_capacity
    rivals = day.filter(status=BookingStatus.REQUESTED).exclude(pk=booking.pk).prefetch_related("cars")
    taken = set(
        ServiceBooking.cars.through.objects.filter(
            servicebooking__in=day.filter(status=BookingStatus.CONFIRMED)
        ).values_list("kortejcar_id", flat=True)
    )
    now = timezone.now()
    for rival in rivals:
        clash = any(car.pk in taken for car in rival.cars.all())
        if not (full or clash):
            continue
        rival.status, rival.decided_at = BookingStatus.REJECTED, now
        rival.decided_by = getattr(request, "user", None) if request else None
        rival.provider_note = rival.provider_note or (
            "Tanlangan mashina boshqa buyurtmaga band bo'ldi." if clash and not full else "Bu kun to'lib qoldi."
        )
        rival.save(update_fields=["status", "decided_at", "decided_by", "provider_note", "updated_at"])
        record(request, AuditAction.UPDATE, rival, changes={"status": ["REQUESTED", "REJECTED"], "auto": True})


def _require_items(provider: ServiceProvider, package, cars) -> None:
    if package is None and not cars:
        field = "cars" if provider.category == ServiceCategory.KORTEJ else "package"
        raise ValidationError({field: ["Paket yoki mashina tanlang."]})


@transaction.atomic
def request_booking(request, user, provider: ServiceProvider, date: datetime.date, **details) -> ServiceBooking:
    """A couple asks for a date (status REQUESTED). The day must be free and the provider public."""
    if not public_providers().filter(pk=provider.pk).exists():
        raise ValidationError({"provider": ["Bu xizmat hozir buyurtma qabul qilmaydi."]})
    _check_date(date)
    package, cars = resolve_items(provider, details.get("package"), details.get("cars"), public=True)
    counted = priced_cars(provider, cars, details)
    _require_items(provider, package, counted)
    provider = _lock(provider)
    _ensure_capacity(provider, date, cars)
    if ServiceBooking.objects.filter(
        provider=provider, date=date, requester=user, status=BookingStatus.REQUESTED
    ).exists():
        raise ValidationError({"date": ["Siz bu kunga allaqachon so'rov yuborgansiz."]})
    open_count = ServiceBooking.objects.filter(
        requester=user, status=BookingStatus.REQUESTED, date__gte=today()
    ).count()
    if open_count >= MAX_OPEN_REQUESTS_PER_USER:
        raise ValidationError({"date": [f"Bir vaqtda ko'pi bilan {MAX_OPEN_REQUESTS_PER_USER} ta ochiq so'rov."]})
    hours = effective_hours(package, counted, details.get("hours"))
    booking = ServiceBooking.objects.create(
        provider=provider,
        package=package,
        cars_needed=details.get("cars_needed") or None,
        required_features=list(dict.fromkeys(details.get("required_features") or [])),
        date=date,
        start_time=details.get("start_time"),
        hours=hours,
        status=BookingStatus.REQUESTED,
        source=BookingSource.USER,
        requester=user,
        event_type=details.get("event_type") or ServiceBooking._meta.get_field("event_type").default,
        contact_name=details.get("contact_name") or user.full_name,
        contact_phone=details.get("contact_phone") or user.phone_number or "",
        address=details.get("address", ""),
        note=details.get("note", ""),
        quoted_price=quote(package, counted, hours),
    )
    booking.cars.set(cars)
    record(request, AuditAction.CREATE, booking, changes={"provider": str(provider.pk), "date": date.isoformat()})
    notifications.booking_requested(booking)
    return booking


@transaction.atomic
def provider_create_entry(
    request, provider: ServiceProvider, date: datetime.date, *, status: str, **details
) -> ServiceBooking:
    """The provider writes its own order (CONFIRMED) or closes a day (BLOCKED)."""
    if status not in (BookingStatus.CONFIRMED, BookingStatus.BLOCKED):
        raise ValidationError({"status": ["Faqat CONFIRMED yoki BLOCKED."]})
    _check_date(date, allow_past=True)
    provider = _lock(provider)
    package, cars, counted = (None, [], [])
    if status == BookingStatus.CONFIRMED:
        package, cars = resolve_items(provider, details.get("package"), details.get("cars"), public=False)
        counted = priced_cars(provider, cars, details)
        _ensure_capacity(provider, date, cars)
    else:
        if ServiceBooking.objects.filter(provider=provider, date=date, status=BookingStatus.CONFIRMED).exists():
            raise ValidationError({"date": ["Bu kunda tasdiqlangan buyurtma bor — avval uni bekor qiling."]})
        if ServiceBooking.objects.filter(provider=provider, date=date, status=BookingStatus.BLOCKED).exists():
            raise DayFull("Bu kun allaqachon yopilgan.")
    hours = effective_hours(package, counted, details.get("hours")) if status == BookingStatus.CONFIRMED else None
    booking = ServiceBooking(
        provider=provider,
        package=package,
        cars_needed=(details.get("cars_needed") or None) if status == BookingStatus.CONFIRMED else None,
        required_features=(
            list(dict.fromkeys(details.get("required_features") or [])) if status == BookingStatus.CONFIRMED else []
        ),
        date=date,
        start_time=details.get("start_time"),
        hours=hours,
        status=status,
        source=BookingSource.PROVIDER,
        event_type=details.get("event_type") or ServiceBooking._meta.get_field("event_type").default,
        contact_name=details.get("contact_name", ""),
        contact_phone=details.get("contact_phone", ""),
        address=details.get("address", ""),
        provider_note=details.get("provider_note", ""),
        quoted_price=quote(package, counted, hours) if status == BookingStatus.CONFIRMED else None,
        decided_by=getattr(request, "user", None),
        decided_at=timezone.now(),
    )
    try:
        with transaction.atomic():
            booking.save()
    except IntegrityError:
        raise DayFull() from None
    booking.cars.set(cars)
    if status == BookingStatus.CONFIRMED:
        _reject_leftovers(request, booking)
    else:  # a closed day serves nobody: open requests of that day are rejected
        _reject_requests_of_closed_day(request, booking)
    record(request, AuditAction.CREATE, booking, changes={"date": date.isoformat(), "status": status})
    return booking


def _reject_requests_of_closed_day(request, block: ServiceBooking) -> None:
    now = timezone.now()
    rows = ServiceBooking.objects.filter(provider=block.provider, date=block.date, status=BookingStatus.REQUESTED)
    for row in rows:
        row.status, row.decided_at = BookingStatus.REJECTED, now
        row.decided_by = getattr(request, "user", None) if request else None
        row.provider_note = row.provider_note or "Xizmat bu kunda ishlamaydi."
        row.save(update_fields=["status", "decided_at", "decided_by", "provider_note", "updated_at"])
        record(request, AuditAction.UPDATE, row, changes={"status": ["REQUESTED", "REJECTED"], "auto": True})


@transaction.atomic
def confirm(request, booking: ServiceBooking) -> ServiceBooking:
    provider = _lock(booking.provider)
    booking.refresh_from_db()
    if booking.status != BookingStatus.REQUESTED:
        raise ValidationError({"status": ["Faqat kutilayotgan so'rovni tasdiqlash mumkin."]})
    _ensure_capacity(provider, booking.date, list(booking.cars.all()), exclude_pk=booking.pk)
    booking.status, booking.decided_by, booking.decided_at = BookingStatus.CONFIRMED, request.user, timezone.now()
    booking.save(update_fields=["status", "decided_by", "decided_at", "updated_at"])
    _reject_leftovers(request, booking)
    record(request, AuditAction.UPDATE, booking, changes={"status": ["REQUESTED", "CONFIRMED"]})
    return booking


@transaction.atomic
def reject(request, booking: ServiceBooking, provider_note: str = "") -> ServiceBooking:
    booking = ServiceBooking.objects.select_for_update().get(pk=booking.pk)
    if booking.status != BookingStatus.REQUESTED:
        raise ValidationError({"status": ["Faqat kutilayotgan so'rovni rad etish mumkin."]})
    booking.status, booking.decided_by, booking.decided_at = BookingStatus.REJECTED, request.user, timezone.now()
    if provider_note:
        booking.provider_note = provider_note
    booking.save(update_fields=["status", "decided_by", "decided_at", "provider_note", "updated_at"])
    record(request, AuditAction.UPDATE, booking, changes={"status": ["REQUESTED", "REJECTED"]})
    return booking


@transaction.atomic
def cancel(request, booking: ServiceBooking, *, by_requester: bool) -> ServiceBooking:
    """Free the day. The couple may cancel their own open request / order; the provider any open entry."""
    booking = ServiceBooking.objects.select_for_update().get(pk=booking.pk)
    if booking.status not in OPEN_STATUSES:
        raise ValidationError({"status": ["Bu yozuv allaqachon yopilgan."]})
    if by_requester and booking.date < today():
        raise ValidationError({"status": ["O'tgan buyurtmani bekor qilib bo'lmaydi."]})
    before = booking.status
    booking.status, booking.decided_at = BookingStatus.CANCELLED, timezone.now()
    if not by_requester:
        booking.decided_by = request.user
    booking.save(update_fields=["status", "decided_by", "decided_at", "updated_at"])
    record(
        request, AuditAction.UPDATE, booking, changes={"status": [before, "CANCELLED"], "by_requester": by_requester}
    )
    if by_requester:
        notifications.booking_cancelled_by_requester(booking)
    return booking


def provider_bookings(provider: ServiceProvider):
    return (
        ServiceBooking.objects.filter(provider=provider).select_related("package", "requester").prefetch_related("cars")
    )


def my_bookings(user):
    return ServiceBooking.objects.filter(requester=user).select_related("provider", "package").prefetch_related("cars")
