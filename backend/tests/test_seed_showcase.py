"""seed_showcase fills the demo catalog with bookings, plans and galleries — once, and never over real data."""

import datetime

import pytest
from django.core.management import call_command
from django.utils import timezone

from apps.accounts.models import User
from apps.ceremonies.models import CeremonyOwnership, CeremonyStatus, OwnershipStatus
from apps.event_planner.models import EventPlan
from apps.venues.management.commands.seed_catalog import customer_phone
from apps.venues.models import BookingSource, BookingStatus, HallBooking, Venue


@pytest.fixture
def catalog(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    call_command("load_catalog", password="demo1234")


@pytest.mark.django_db
def test_fills_every_demo_venue_and_customer_once(catalog):
    call_command("seed_showcase")

    for venue in Venue.objects.all():
        statuses = set(HallBooking.objects.filter(hall__venue=venue).values_list("status", flat=True))
        assert {BookingStatus.CONFIRMED, BookingStatus.REQUESTED, BookingStatus.BLOCKED} <= statuses
    # Today's event exists, so the venue dashboard is not empty.
    assert HallBooking.objects.filter(date=timezone.localdate(), status=BookingStatus.CONFIRMED).exists()
    # Venue-entered events never carry a (possibly real) phone number.
    assert not HallBooking.objects.filter(source=BookingSource.VENUE).exclude(contact_phone="").exists()

    aziza = User.objects.get(phone_number=customer_phone(1))
    plan = EventPlan.objects.get(owner=aziza)
    assert plan.items.filter(total_price__gt=0).count() == plan.items.count() > 5
    # Her confirmed booking falls on her plan's wedding day.
    assert HallBooking.objects.filter(requester=aziza, status=BookingStatus.CONFIRMED, date=plan.event_date).exists()
    owned = CeremonyOwnership.objects.get(user=aziza, status=OwnershipStatus.ACCEPTED)
    assert owned.ceremony.status == CeremonyStatus.READY and owned.ceremony.cover_image

    counts = (HallBooking.objects.count(), EventPlan.objects.count(), CeremonyOwnership.objects.count())
    call_command("seed_showcase")
    assert (HallBooking.objects.count(), EventPlan.objects.count(), CeremonyOwnership.objects.count()) == counts


@pytest.mark.django_db
def test_leaves_venues_and_customers_with_real_data_alone(catalog):
    venue = Venue.objects.get(name="Oqsaroy To'yxonasi")
    session = venue.halls.first().sessions.first()
    HallBooking.objects.create(
        hall=session.hall,
        session=session,
        date=timezone.localdate() + datetime.timedelta(days=3),
        status=BookingStatus.BLOCKED,
        source=BookingSource.VENUE,
    )
    aziza = User.objects.get(phone_number=customer_phone(1))
    EventPlan.objects.create(owner=aziza, title="O'zimning rejam")

    call_command("seed_showcase")

    assert HallBooking.objects.filter(hall__venue=venue).count() == 1
    assert list(EventPlan.objects.filter(owner=aziza).values_list("title", flat=True)) == ["O'zimning rejam"]
    assert HallBooking.objects.exclude(hall__venue=venue).exists()
