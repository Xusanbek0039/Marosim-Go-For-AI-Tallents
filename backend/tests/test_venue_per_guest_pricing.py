"""Per-guest hall prices and the minimum guest count (VenueHall.pricing_mode / min_guests)."""

import datetime
from decimal import Decimal

import pytest

from apps.accounts.models import Role
from apps.venues import pricing
from apps.venues.models import DiscountKind, HallPricingMode, PricingRuleType, VenuePricingRule

from .test_venue_bookings import MINE, OWNER, SEARCH, hall_of, in_days, make_venue, session_named, venue_owner  # noqa: F401


def errors(res) -> dict:
    return res.data["error"]["details"]


def per_guest(venue, price="200000", min_guests=0, rental="0"):
    hall = hall_of(venue)
    hall.pricing_mode = HallPricingMode.PER_GUEST
    hall.price_per_guest = Decimal(price)
    hall.rental_fee = Decimal(rental)
    hall.min_guests = min_guests
    hall.save()
    return hall


# ------------------------------------------------------------------ engine
@pytest.mark.django_db
def test_fixed_hall_price_is_pro_rata_to_its_package_guests(venue_owner, make_venue):
    hall = hall_of(make_venue(venue_owner))  # 600 seats, 45 mln
    hall.base_price, hall.price_guests = Decimal("13000000"), 400  # "400 kishiga 13 mln"
    hall.save()
    day = in_days(10)
    q = pricing.quote(hall, None, day, guests=300)
    assert q.price == Decimal("9750000.00")  # 13M / 400 = 32 500 × 300
    assert (q.price_per_guest, q.billable_guests) == (Decimal("32500.00"), 300)
    assert pricing.quote(hall, None, day).price == Decimal("13000000.00")  # no count = the package itself
    assert pricing.quote(hall, None, day, guests=500).price == Decimal("16250000.00")
    # without price_guests the hall's capacity is the package size
    hall.price_guests = None
    hall.save()
    assert pricing.quote(hall, None, day, guests=300).price == Decimal("6500000.00")  # 13M × 300 / 600
    assert pricing.list_price(hall, 300) == Decimal("6500000.00")


@pytest.mark.django_db
def test_fixed_rules_set_the_package_and_requote_keeps_its_prices(venue_owner, make_venue):
    venue = make_venue(venue_owner)
    hall = hall_of(venue)
    hall.base_price, hall.price_guests = Decimal("13000000"), 400
    hall.save()
    day = datetime.date(2030, 6, 8)  # a Saturday
    VenuePricingRule.objects.create(
        venue=venue, name="Dam olish", rule_type=PricingRuleType.WEEKEND, weekdays=[5, 6], amount=Decimal("16000000")
    )
    q = pricing.quote(hall, None, day, guests=300)
    assert q.price == Decimal("12000000.00") and q.base_price == Decimal("9750000.00")
    # later the venue changes prices; the stored quote re-totals with the old ones
    hall.base_price = Decimal("99000000")
    hall.save()
    price, snap = pricing.requote_for_guests(q.snapshot, 200)
    assert price == Decimal("8000000.00") and snap["billable_guests"] == 200 and snap["price_guests"] == 400
    # a FIXED snapshot from before pro-rata pricing is left alone
    assert pricing.requote_for_guests({"pricing_mode": "FIXED", "price": "1"}, 200) is None


@pytest.mark.django_db
def test_per_guest_price_scales_with_guests_and_never_goes_under_minimum(venue_owner, make_venue):
    hall = per_guest(make_venue(venue_owner), price="200000", min_guests=150, rental="5000000")
    day = in_days(10)
    assert pricing.quote(hall, None, day, guests=400).price == Decimal("85000000.00")  # 5M + 400 × 200k
    assert pricing.quote(hall, None, day, guests=800).price == Decimal("165000000.00")
    # fewer than the minimum (or no count) is charged as the minimum
    assert pricing.quote(hall, None, day, guests=100).price == Decimal("35000000.00")
    q = pricing.quote(hall, None, day)
    assert q.price == Decimal("35000000.00") and q.billable_guests == 150


@pytest.mark.django_db
def test_rules_set_the_per_guest_price_and_discount_hits_the_total(venue_owner, make_venue):
    venue = make_venue(venue_owner)
    hall = per_guest(venue, price="200000")
    day = datetime.date(2030, 6, 8)  # a Saturday
    VenuePricingRule.objects.create(
        venue=venue, name="Dam olish", rule_type=PricingRuleType.WEEKEND, weekdays=[5, 6], amount=Decimal("250000")
    )
    VenuePricingRule.objects.create(
        venue=venue,
        name="10%",
        rule_type=PricingRuleType.DISCOUNT,
        amount=Decimal("10"),
        discount_kind=DiscountKind.PERCENT,
    )
    q = pricing.quote(hall, None, day, guests=300)
    assert q.price_per_guest == Decimal("250000.00")
    assert q.base_price == Decimal("60000000.00")  # 300 × 200k, no rules
    assert q.price == Decimal("67500000.00")  # 300 × 250k − 10%
    # a stored quote re-totals with the prices it was made with
    price, snap = pricing.requote_for_guests(q.snapshot, 400)
    assert price == Decimal("90000000.00") and snap["billable_guests"] == 400


# ------------------------------------------------------------------- API
@pytest.mark.django_db
def test_hall_api_validates_per_guest_settings(venue_owner, make_venue, client_for):
    venue = make_venue(venue_owner)
    client = client_for(venue_owner)
    url = f"{OWNER}{venue.pk}/halls/"
    no_price = client.post(url, {"name": "Katta", "capacity": 500, "pricing_mode": "PER_GUEST"})
    assert no_price.status_code == 400 and "price_per_guest" in errors(no_price)
    over = client.post(url, {"name": "Katta", "capacity": 500, "min_guests": 600})
    assert over.status_code == 400 and "min_guests" in errors(over)
    ok = client.post(
        url,
        {"name": "Katta", "capacity": 500, "min_guests": 200, "pricing_mode": "PER_GUEST", "price_per_guest": "180000"},
    )
    assert ok.status_code == 201
    assert ok.data["pricing_mode"] == "PER_GUEST" and ok.data["min_guests"] == 200
    shrink = client.patch(f"{url}{ok.data['id']}/", {"capacity": 150})
    assert shrink.status_code == 400


@pytest.mark.django_db
def test_couple_request_enforces_minimum_and_is_priced_per_guest(venue_owner, make_venue, make_user, client_for):
    venue = make_venue(venue_owner)
    per_guest(venue, price="200000", min_guests=150)
    couple = client_for(make_user(Role.USER))
    body = {"session": str(session_named(venue).pk), "date": in_days(9).isoformat()}
    missing = couple.post(MINE, body)
    assert missing.status_code == 400 and "guest_count" in errors(missing)
    few = couple.post(MINE, {**body, "guest_count": 100})
    assert few.status_code == 400 and "guest_count" in errors(few)
    ok = couple.post(MINE, {**body, "guest_count": 400})
    assert ok.status_code == 201 and ok.data["quoted_price"] == "80000000.00"


@pytest.mark.django_db
def test_fixed_hall_with_minimum_needs_guest_count(venue_owner, make_venue, make_user, client_for):
    venue = make_venue(venue_owner)
    hall = hall_of(venue)
    hall.min_guests = 200
    hall.save()
    couple = client_for(make_user(Role.USER))
    body = {"session": str(session_named(venue).pk), "date": in_days(9).isoformat()}
    assert couple.post(MINE, body).status_code == 400
    assert couple.post(MINE, {**body, "guest_count": 199}).status_code == 400
    ok = couple.post(MINE, {**body, "guest_count": 200})
    assert ok.status_code == 201 and ok.data["quoted_price"] == "15000000.00"  # 45M × 200 / 600


@pytest.mark.django_db
def test_search_and_quote_use_guests(venue_owner, make_venue, anon):
    venue = make_venue(venue_owner)
    per_guest(venue, price="200000", min_guests=150)
    day = in_days(11).isoformat()
    assert anon.get(SEARCH, {"date": day, "guests": 100}).data == []  # under the hall's minimum
    row = anon.get(SEARCH, {"date": day, "guests": 400}).data[0]
    hall = row["halls"][0]
    assert hall["pricing_mode"] == "PER_GUEST" and hall["price_per_guest"] == "200000.00"
    assert hall["price"] == "80000000.00" and hall["min_guests"] == 150
    assert row["venue"]["price_per_guest_from"] == "200000.00"
    q = anon.get(f"/api/v1/venues/{venue.pk}/quote/", {"hall": hall["id"], "date": day, "guests": 800}).data
    assert q["price"] == "160000000.00" and q["billable_guests"] == 800
    listed = anon.get("/api/v1/venues/").data
    listed = listed["results"] if isinstance(listed, dict) else listed
    assert listed[0]["price_per_guest_from"] == "200000.00"


@pytest.mark.django_db
def test_owner_guest_change_reprices_with_original_prices(venue_owner, make_venue, make_user, client_for):
    venue = make_venue(venue_owner)
    hall = per_guest(venue, price="200000", min_guests=100)
    couple = client_for(make_user(Role.USER))
    body = {"session": str(session_named(venue).pk), "date": in_days(9).isoformat(), "guest_count": 300}
    booking = couple.post(MINE, body).data
    hall.price_per_guest = Decimal("999999")  # a later price change must not move the booking
    hall.save()
    res = client_for(venue_owner).patch(f"{OWNER}{venue.pk}/bookings/{booking['id']}/", {"guest_count": 350})
    assert res.status_code == 200
    assert res.data["guest_count"] == 350 and res.data["quoted_price"] == "70000000.00"
