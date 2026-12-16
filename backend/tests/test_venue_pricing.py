"""Dynamic hall prices (Phase D): rule precedence, discounts, booking snapshots and the API."""

import datetime
from decimal import Decimal

import pytest

from apps.accounts.models import Role
from apps.venues import pricing
from apps.venues.models import (
    DiscountKind,
    HallBooking,
    MembershipRole,
    PricingRuleType,
    VenueMembership,
    VenuePricingRule,
)

from .test_venue_bookings import MINE, OWNER, SEARCH, hall_of, in_days, make_venue, session_named, venue_owner  # noqa: F401

T = PricingRuleType


def next_weekday(weekday: int, after: int = 3) -> datetime.date:
    day = in_days(after)
    while day.weekday() != weekday:
        day += datetime.timedelta(days=1)
    return day


def rule(venue, rule_type, amount, **extra):
    data = {"name": f"{rule_type} {amount}", "rule_type": rule_type, "amount": Decimal(amount)}
    if rule_type == T.DISCOUNT:
        data.setdefault("discount_kind", DiscountKind.PERCENT)
    return VenuePricingRule.objects.create(venue=venue, **{**data, **extra})


# ----------------------------------------------------------------- engine
@pytest.mark.django_db
def test_no_rules_falls_back_to_hall_then_venue_price(venue_owner, make_venue):
    venue = make_venue(venue_owner)
    hall = hall_of(venue)
    assert pricing.quote(hall, None, in_days(5)).price == Decimal("45000000.00")
    hall.base_price = Decimal("30000000")
    hall.save()
    q = pricing.quote(hall, session_named(venue), in_days(5))
    assert q.price == Decimal("30000000.00") and q.snapshot["rules"] == []


@pytest.mark.django_db
def test_type_precedence_special_date_beats_season_beats_weekend(venue_owner, make_venue):
    venue = make_venue(venue_owner)
    hall = hall_of(venue)
    saturday = next_weekday(5)
    rule(venue, T.WEEKEND, "50000000", weekdays=[5, 6])
    assert pricing.quote(hall, None, saturday).price == Decimal("50000000.00")
    assert pricing.quote(hall, None, saturday - datetime.timedelta(days=2)).price == Decimal("45000000.00")
    rule(venue, T.SEASONAL, "60000000", start_date=saturday - datetime.timedelta(days=10), end_date=saturday)
    assert pricing.quote(hall, None, saturday).price == Decimal("60000000.00")
    special = rule(venue, T.SPECIAL_DATE, "70000000", start_date=saturday)
    q = pricing.quote(hall, None, saturday)
    assert q.price == Decimal("70000000.00") and q.snapshot["rules"][0]["id"] == str(special.pk)
    # a single-day special date does not leak into the next day
    assert pricing.quote(hall, None, saturday + datetime.timedelta(days=1)).price == Decimal("50000000.00")


@pytest.mark.django_db
def test_within_a_type_session_beats_hall_beats_venue_then_priority(venue_owner, make_venue):
    venue = make_venue(venue_owner)
    hall, evening, morning = hall_of(venue), session_named(venue), session_named(venue, "Nahor")
    day = in_days(20)
    span = {"start_date": day, "end_date": day}
    rule(venue, T.HOLIDAY, "40000000", priority=50, **span)
    rule(venue, T.HOLIDAY, "41000000", hall=hall, **span)
    rule(venue, T.HOLIDAY, "42000000", hall=hall, session=evening, **span)
    assert pricing.quote(hall, evening, day).price == Decimal("42000000.00")
    assert pricing.quote(hall, morning, day).price == Decimal("41000000.00")
    rule(venue, T.HOLIDAY, "43000000", hall=hall, priority=5, **span)
    assert pricing.quote(hall, morning, day).price == Decimal("43000000.00")


@pytest.mark.django_db
def test_discount_is_applied_last_and_never_below_zero(venue_owner, make_venue):
    venue = make_venue(venue_owner)
    hall = hall_of(venue)
    day = in_days(10)
    rule(venue, T.SPECIAL_DATE, "40000000", start_date=day)
    rule(venue, T.DISCOUNT, "10", start_date=day, end_date=day)
    assert pricing.quote(hall, None, day).price == Decimal("36000000.00")
    rule(venue, T.DISCOUNT, "99000000", discount_kind=DiscountKind.AMOUNT, priority=9)
    q = pricing.quote(hall, None, day)
    assert q.price == Decimal("0.00")
    assert [r["type"] for r in q.snapshot["rules"]] == ["SPECIAL_DATE", "DISCOUNT"]


@pytest.mark.django_db
def test_inactive_rules_are_ignored(venue_owner, make_venue):
    venue = make_venue(venue_owner)
    rule(venue, T.WEEKDAY, "1", weekdays=list(range(7)), is_active=False)
    assert pricing.quote(hall_of(venue), None, in_days(3)).price == Decimal("45000000.00")


# ---------------------------------------------------------------- bookings
@pytest.mark.django_db
def test_booking_keeps_its_quote_when_rules_change(venue_owner, make_venue, make_user, client_for):
    venue = make_venue(venue_owner)
    day = in_days(15)
    rule(venue, T.SPECIAL_DATE, "52000000", start_date=day)
    couple = client_for(make_user(Role.USER))
    res = couple.post(MINE, {"session": str(session_named(venue).pk), "date": day.isoformat()})
    assert res.status_code == 201 and res.data["quoted_price"] == "52000000.00"
    booking = HallBooking.objects.get(pk=res.data["id"])
    assert booking.pricing_snapshot["rules"][0]["type"] == "SPECIAL_DATE"
    VenuePricingRule.objects.update(amount=Decimal("1"))
    confirmed = client_for(venue_owner).post(f"{OWNER}{venue.pk}/bookings/{booking.pk}/confirm/", {})
    assert confirmed.status_code == 200
    booking.refresh_from_db()
    assert booking.quoted_price == Decimal("52000000.00")


@pytest.mark.django_db
def test_search_and_public_quote_show_rule_prices(venue_owner, make_venue, anon):
    venue = make_venue(venue_owner)
    day = in_days(12)
    evening = session_named(venue)
    rule(venue, T.SPECIAL_DATE, "55000000", start_date=day, hall=hall_of(venue), session=evening)
    found = anon.get(SEARCH, {"date": day.isoformat()}).data
    slots = {s["name"]: s["price"] for s in found[0]["halls"][0]["slots"]}
    assert slots["Kechki"] == "55000000.00" and slots["Nahor"] == "45000000.00"
    assert found[0]["halls"][0]["price"] == "45000000.00"
    res = anon.get(
        f"/api/v1/venues/{venue.pk}/quote/",
        {"hall": str(hall_of(venue).pk), "session": str(evening.pk), "date": day.isoformat()},
    )
    assert res.status_code == 200 and res.data["price"] == "55000000.00" and res.data["base_price"] == "45000000.00"


# --------------------------------------------------------------------- API
@pytest.mark.django_db
def test_owner_manages_rules_and_previews_quote(venue_owner, make_venue, client_for):
    venue = make_venue(venue_owner, approved=False)
    client = client_for(venue_owner)
    url = f"{OWNER}{venue.pk}/pricing-rules/"
    body = {"name": "Shanba-yakshanba", "rule_type": "WEEKEND", "amount": "50000000", "weekdays": [6, 5, 5]}
    created = client.post(url, body, format="json")
    assert created.status_code == 201 and created.data["weekdays"] == [5, 6]
    saturday = next_weekday(5)
    preview = client.get(f"{OWNER}{venue.pk}/quote/", {"hall": str(hall_of(venue).pk), "date": saturday.isoformat()})
    assert preview.status_code == 200 and preview.data["price"] == "50000000.00"
    rule_url = f"{url}{created.data['id']}/"
    assert client.patch(rule_url, {"is_active": False}, format="json").data["is_active"] is False
    assert len(client.get(url).data) == 1
    assert client.delete(rule_url).status_code == 204
    assert not VenuePricingRule.objects.exists()


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("body", "field"),
    [
        ({"rule_type": "WEEKEND", "amount": "1"}, "weekdays"),
        ({"rule_type": "SEASONAL", "amount": "1", "start_date": "2030-01-01"}, "end_date"),
        ({"rule_type": "SPECIAL_DATE", "amount": "1"}, "start_date"),
        ({"rule_type": "DISCOUNT", "amount": "5"}, "discount_kind"),
        ({"rule_type": "DISCOUNT", "amount": "150", "discount_kind": "PERCENT"}, "amount"),
        (
            {"rule_type": "HOLIDAY", "amount": "1", "start_date": "2030-01-05", "end_date": "2030-01-01"},
            "end_date",
        ),
    ],
)
def test_rule_validation(venue_owner, make_venue, client_for, body, field):
    venue = make_venue(venue_owner)
    res = client_for(venue_owner).post(f"{OWNER}{venue.pk}/pricing-rules/", {"name": "X", **body}, format="json")
    assert res.status_code == 400 and field in res.data["error"]["details"]


@pytest.mark.django_db
def test_hall_and_session_must_belong_to_the_venue(venue_owner, make_venue, client_for):
    venue, other = make_venue(venue_owner), make_venue(venue_owner, name="Boshqa")
    client = client_for(venue_owner)
    url = f"{OWNER}{venue.pk}/pricing-rules/"
    body = {"name": "X", "rule_type": "WEEKDAY", "amount": "1", "weekdays": [1]}
    assert client.post(url, {**body, "hall": str(hall_of(other).pk)}, format="json").status_code == 400
    res = client.post(url, {**body, "session": str(session_named(venue).pk)}, format="json")
    assert res.status_code == 400 and "session" in res.data["error"]["details"]


@pytest.mark.django_db
def test_only_pricing_capability_edits_rules(venue_owner, make_venue, make_user, client_for):
    venue = make_venue(venue_owner)
    scheduler = make_user(Role.VENUE_OWNER)
    VenueMembership.objects.create(venue=venue, user=scheduler, role=MembershipRole.SCHEDULER)
    url = f"{OWNER}{venue.pk}/pricing-rules/"
    body = {"name": "X", "rule_type": "WEEKDAY", "amount": "1", "weekdays": [1]}
    client = client_for(scheduler)
    assert client.get(url).status_code == 200
    assert client.post(url, body, format="json").status_code == 403
    outsider = client_for(make_user(Role.VENUE_OWNER))
    assert outsider.get(url).status_code == 404


@pytest.mark.django_db
def test_pricing_and_publication_routes_are_scoped_to_membership(venue_owner, make_venue, make_user, client_for):
    """Another venue's owner cannot see or change rules, quotes or publication; a code-less ADMIN gets 403."""
    venue = make_venue(venue_owner)
    own = rule(venue, T.WEEKEND, "5")
    outsider = client_for(make_user(Role.VENUE_OWNER))
    base = f"{OWNER}{venue.pk}"
    assert outsider.get(f"{base}/quote/", {"hall": hall_of(venue).pk, "date": in_days(5)}).status_code == 404
    assert outsider.patch(f"{base}/pricing-rules/{own.pk}/", {"amount": "1"}, format="json").status_code == 404
    assert outsider.delete(f"{base}/pricing-rules/{own.pk}/").status_code == 404
    assert outsider.get(f"{base}/publication-requests/").status_code == 404
    assert outsider.post(f"{base}/publication/request/").status_code == 404
    assert outsider.post(f"{base}/publication/withdraw/").status_code == 404
    assert VenuePricingRule.objects.get(pk=own.pk).amount == Decimal("5")
    admin = client_for(make_user(Role.ADMIN))
    assert admin.get(f"/api/v1/admin/venues/{venue.pk}/publication-requests/").status_code == 403
