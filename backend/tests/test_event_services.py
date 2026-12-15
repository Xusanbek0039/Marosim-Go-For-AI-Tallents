"""Event services (kortej, uy va tug'ilgan kun dekoratsiyasi): cabinet, panel, catalog and orders."""

import datetime
from decimal import Decimal

import pytest

from apps.accounts.models import Role
from apps.event_services import booking, services
from apps.event_services.models import (
    BookingStatus,
    KortejCar,
    MembershipRole,
    PriceUnit,
    ProviderMembership,
    PublicationStatus,
    ServiceBooking,
    ServicePackage,
    ServiceProvider,
)
from apps.subscriptions.models import SubscriptionPlan

from .conftest import image_file

CABINET = "/api/v1/service-provider/providers/"
PANEL = "/api/v1/admin/services/"
CATALOG = "/api/v1/services/"
MINE = "/api/v1/me/service-bookings/"

PROVIDER_DATA = {
    "name": "Oq limuzin kortej",
    "category": "KORTEJ",
    "region": "TASHKENT_CITY",
    "district": "Yunusobod",
    "phone_number": "+998901234567",
    "base_price": "600000.00",
    "daily_capacity": 2,
}


def in_days(n: int) -> datetime.date:
    return booking.today() + datetime.timedelta(days=n)


@pytest.fixture
def provider_owner(make_user):
    return make_user(Role.SERVICE_PROVIDER)


@pytest.fixture
def make_provider(db):
    def factory(owner, approved=True, **extra):
        data = {**PROVIDER_DATA, "base_price": Decimal(PROVIDER_DATA["base_price"]), **extra}
        data.setdefault("name", f"Xizmat {owner.pk.hex[:6]}")
        provider = services.create_provider(None, owner, **data)
        if approved:
            provider.publication_status = PublicationStatus.APPROVED
            provider.save(update_fields=["publication_status"])
        return provider

    return factory


def add_car(provider, **extra) -> KortejCar:
    data = {"brand": "Chevrolet", "model": "Malibu", "hourly_price": Decimal("200000"), "min_hours": 2, **extra}
    return KortejCar.objects.create(provider=provider, **data)


def add_package(provider, **extra) -> ServicePackage:
    data = {"name": "Standart", "price": Decimal("1500000"), **extra}
    return ServicePackage.objects.create(provider=provider, **data)


# ------------------------------------------------------------------ cabinet
@pytest.mark.django_db
def test_provider_scope_is_own_membership(provider_owner, make_user, make_provider, client_for):
    mine = make_provider(provider_owner, approved=False)
    stranger = make_user(Role.SERVICE_PROVIDER)
    theirs = make_provider(stranger, approved=False)

    client = client_for(provider_owner)
    listed = client.get(CABINET)
    assert listed.status_code == 200
    assert [row["id"] for row in listed.data["results"]] == [str(mine.pk)]
    assert listed.data["results"][0]["membership_role"] == "OWNER"
    for path in ("", "packages/", "cars/", "images/", "calendar/?from=2026-01-01&to=2026-01-31", "bookings/"):
        assert client.get(f"{CABINET}{theirs.pk}/{path}").status_code == 404
    assert client.patch(f"{CABINET}{theirs.pk}/", {"name": "X"}).status_code == 404

    # other roles never reach the cabinet
    assert client_for(make_user(Role.VENUE_OWNER)).get(CABINET).status_code == 403
    assert client_for(make_user(Role.USER)).get(CABINET).status_code == 403


@pytest.mark.django_db
def test_create_is_private_and_owner_cannot_publish_or_unblock(provider_owner, client_for):
    client = client_for(provider_owner)
    res = client.post(CABINET, {**PROVIDER_DATA, "publication_status": "APPROVED", "is_active": False})
    assert res.status_code == 201, res.data
    assert res.data["publication_status"] == "PRIVATE"
    assert res.data["is_active"] is True
    provider = ServiceProvider.objects.get(pk=res.data["id"])
    assert provider.memberships.get().role == MembershipRole.OWNER


@pytest.mark.django_db
def test_membership_capabilities_and_blocked_provider(provider_owner, make_user, make_provider, client_for):
    provider = make_provider(provider_owner)
    viewer = make_user(Role.SERVICE_PROVIDER)
    services.add_member(None, provider, viewer, MembershipRole.VIEWER)
    removed = services.add_member(None, provider, make_user(Role.SERVICE_PROVIDER), MembershipRole.MANAGER)
    ProviderMembership.objects.filter(pk=removed.pk).update(is_active=False)

    as_viewer = client_for(viewer)
    assert as_viewer.get(f"{CABINET}{provider.pk}/").status_code == 200
    assert as_viewer.patch(f"{CABINET}{provider.pk}/", {"name": "Yangi"}).status_code == 403
    assert as_viewer.post(f"{CABINET}{provider.pk}/packages/", {"name": "A", "price": "1"}).status_code == 403
    team = as_viewer.get(f"{CABINET}{provider.pk}/members/")  # teammates are visible to every member ...
    assert team.status_code == 200
    assert str(removed.pk) not in {m["id"] for m in team.json()}  # removed members stay hidden from non-managers
    viewer_row = next(m for m in team.json() if m["user"]["id"] == str(viewer.pk))
    # ... but only MANAGE_MEMBERS may change the team
    edit = as_viewer.patch(f"{CABINET}{provider.pk}/members/{viewer_row['id']}/", {"role": "MANAGER"})
    assert edit.status_code == 403
    newcomer = make_user(Role.SERVICE_PROVIDER).phone_number
    add = as_viewer.post(f"{CABINET}{provider.pk}/members/", {"phone_number": newcomer, "role": "VIEWER"})
    assert add.status_code == 403

    owner = client_for(provider_owner)
    added = owner.post(
        f"{CABINET}{provider.pk}/members/", {"phone_number": make_user(Role.USER).phone_number, "role": "MANAGER"}
    )
    assert added.status_code == 400  # only SERVICE_PROVIDER accounts can join
    last_owner = ProviderMembership.objects.get(provider=provider, user=provider_owner)
    demote = owner.patch(f"{CABINET}{provider.pk}/members/{last_owner.pk}/", {"role": "VIEWER"})
    assert demote.status_code == 400

    provider.is_active = False
    provider.save(update_fields=["is_active"])
    assert owner.get(f"{CABINET}{provider.pk}/").status_code == 200
    assert owner.patch(f"{CABINET}{provider.pk}/", {"name": "Yangi"}).status_code == 403


@pytest.mark.django_db
def test_packages_cars_and_gallery(provider_owner, make_provider, client_for):
    provider = make_provider(provider_owner)
    client = client_for(provider_owner)
    pkg = client.post(
        f"{CABINET}{provider.pk}/packages/",
        {"name": " Premium  kortej ", "price": "500000", "price_unit": "HOURLY", "min_hours": 3, "includes": ["Gul"]},
        format="json",
    )
    assert pkg.status_code == 201, pkg.data
    assert pkg.data["name"] == "Premium kortej"
    car = client.post(
        f"{CABINET}{provider.pk}/cars/",
        {"brand": "Mercedes", "model": "S-Class", "hourly_price": "400000", "seats": 4, "image": image_file()},
        format="multipart",
    )
    assert car.status_code == 201, car.data
    assert car.data["image"]
    assert client.patch(f"{CABINET}{provider.pk}/cars/{car.data['id']}/", {"color": "Oq"}).data["color"] == "Oq"
    assert client.delete(f"{CABINET}{provider.pk}/cars/{car.data['id']}/").status_code == 204
    assert client.get(f"{CABINET}{provider.pk}/cars/").data == []
    assert client.delete(f"{CABINET}{provider.pk}/packages/{pkg.data['id']}/").status_code == 204

    img = client.post(f"{CABINET}{provider.pk}/images/", {"image": image_file()}, format="multipart")
    assert img.status_code == 201
    assert client.delete(f"{CABINET}{provider.pk}/images/{img.data['id']}/").status_code == 204

    decor = make_provider(provider_owner, category="HOME_DECOR")
    no_cars = client.post(f"{CABINET}{decor.pk}/cars/", {"brand": "A", "model": "B", "hourly_price": "1"})
    assert no_cars.status_code == 400


# -------------------------------------------------------------------- panel
@pytest.mark.django_db
def test_admin_provider_rights_come_only_from_granted_codes(provider_owner, make_user, make_provider, client_for):
    provider = make_provider(provider_owner, approved=False)
    nobody = client_for(make_user(Role.ADMIN, admin_permissions=[]))
    assert nobody.get(PANEL).status_code == 403

    viewer = client_for(make_user(Role.ADMIN, admin_permissions=["services.view"]))
    listed = viewer.get(PANEL)
    assert listed.status_code == 200 and listed.data["count"] == 1
    assert listed.data["results"][0]["members"][0]["role"] == "OWNER"
    assert viewer.get(f"{PANEL}{provider.pk}/bookings/").status_code == 200
    assert viewer.patch(f"{PANEL}{provider.pk}/", {"is_active": False}).status_code == 403

    editor = client_for(make_user(Role.ADMIN, admin_permissions=["services.update"]))
    assert editor.patch(f"{PANEL}{provider.pk}/", {"is_active": False}).status_code == 200
    denied = editor.patch(f"{PANEL}{provider.pk}/", {"publication_status": "APPROVED"})
    assert denied.status_code == 403
    assert editor.post(f"{PANEL}{provider.pk}/packages/", {"name": "P", "price": "10"}).status_code == 201

    publisher = client_for(make_user(Role.ADMIN, admin_permissions=["services.update", "services.publish"]))
    assert publisher.patch(f"{PANEL}{provider.pk}/", {"publication_status": "APPROVED"}).status_code == 200

    sa = client_for(make_user(Role.SUPER_ADMIN))
    created = sa.post(PANEL, {**PROVIDER_DATA, "category": "BIRTHDAY_DECOR", "owner_id": str(provider_owner.pk)})
    assert created.status_code == 201, created.data
    assert sa.post(PANEL, {**PROVIDER_DATA, "owner_id": str(make_user(Role.USER).pk)}).status_code == 400
    assert sa.delete(f"{PANEL}{created.data['id']}/").status_code == 204
    assert ServiceProvider.objects.get(pk=created.data["id"]).deleted_at is not None


@pytest.mark.django_db
def test_panel_controls_every_provider_schedule(provider_owner, make_user, make_provider, client_for):
    provider = make_provider(provider_owner)
    pkg = add_package(provider)
    couple = make_user(Role.USER)
    req = client_for(couple).post(MINE, {"provider": str(provider.pk), "date": in_days(5), "package": str(pkg.pk)})
    assert req.status_code == 201, req.data

    viewer = client_for(make_user(Role.ADMIN, admin_permissions=["services.view"]))
    assert viewer.post(f"{PANEL}{provider.pk}/bookings/{req.data['id']}/confirm/").status_code == 403
    scheduler = client_for(make_user(Role.ADMIN, admin_permissions=["services.view", "services.schedule"]))
    done = scheduler.post(f"{PANEL}{provider.pk}/bookings/{req.data['id']}/confirm/")
    assert done.status_code == 200 and done.data["status"] == "CONFIRMED"
    cal = scheduler.get(f"{PANEL}{provider.pk}/calendar/", {"from": in_days(0), "to": in_days(10)})
    assert cal.status_code == 200 and len(cal.data["bookings"]) == 1


# ---------------------------------------------------------- catalog / orders
@pytest.mark.django_db
def test_catalog_shows_only_approved_active_providers(provider_owner, make_provider, anon):
    shown = make_provider(provider_owner, name="Ko'rinadi")
    make_provider(provider_owner, approved=False, name="Yopiq")
    blocked = make_provider(provider_owner, name="Bloklangan")
    blocked.is_active = False
    blocked.save(update_fields=["is_active"])
    decor = make_provider(provider_owner, name="Dekor", category="HOME_DECOR")

    rows = anon.get(CATALOG).data
    assert {r["name"] for r in rows} == {"Ko'rinadi", "Dekor"}
    assert [r["name"] for r in anon.get(CATALOG, {"category": "HOME_DECOR"}).data] == ["Dekor"]
    assert anon.get(f"{CATALOG}{blocked.pk}/").status_code == 404
    detail = anon.get(f"{CATALOG}{shown.pk}/")
    assert detail.status_code == 200
    assert "memberships" not in detail.data["provider"]
    assert decor.pk  # silence unused


@pytest.mark.django_db
def test_booking_scope_is_own(provider_owner, make_user, make_provider, client_for):
    provider = make_provider(provider_owner)
    pkg = add_package(provider)
    alice, bob = make_user(Role.USER), make_user(Role.USER)
    res = client_for(alice).post(MINE, {"provider": str(provider.pk), "date": in_days(3), "package": str(pkg.pk)})
    assert res.status_code == 201
    assert res.data["quoted_price"] == "1500000.00"
    assert client_for(bob).get(f"{MINE}{res.data['id']}/").status_code == 404
    assert client_for(bob).post(f"{MINE}{res.data['id']}/cancel/").status_code == 404
    assert client_for(bob).get(MINE).data == []
    assert client_for(alice).post(f"{MINE}{res.data['id']}/cancel/").data["status"] == "CANCELLED"
    # a provider account cannot place customer orders
    other = client_for(make_user(Role.SERVICE_PROVIDER))
    assert other.post(MINE, {"provider": str(provider.pk), "date": in_days(3)}).status_code == 403


@pytest.mark.django_db
def test_daily_capacity_and_leftover_requests_are_rejected(provider_owner, make_user, make_provider, client_for):
    provider = make_provider(provider_owner, category="HOME_DECOR", daily_capacity=1)
    pkg = add_package(provider)
    day = in_days(10)
    first, second = make_user(Role.USER), make_user(Role.USER)
    body = {"provider": str(provider.pk), "date": day, "package": str(pkg.pk), "address": "Chilonzor 5"}
    a = client_for(first).post(MINE, body)
    b = client_for(second).post(MINE, body)
    assert a.status_code == b.status_code == 201
    assert client_for(first).post(MINE, body).status_code == 400  # one request per day

    owner = client_for(provider_owner)
    ok = owner.post(f"{CABINET}{provider.pk}/bookings/{a.data['id']}/confirm/")
    assert ok.status_code == 200
    assert ServiceBooking.objects.get(pk=b.data["id"]).status == BookingStatus.REJECTED
    assert client_for(make_user(Role.USER)).post(MINE, body).status_code == 409

    avail = client_for(first).get(f"{CATALOG}{provider.pk}/availability/", {"from": day, "to": day})
    assert avail.data["days"] == {}
    listed = client_for(first).get(CATALOG, {"date": day})
    assert listed.data == []

    # closing a day with a confirmed order is refused; a free day can be closed
    assert owner.post(f"{CABINET}{provider.pk}/bookings/", {"date": day, "status": "BLOCKED"}).status_code == 400
    other_day = in_days(11)
    pending = client_for(second).post(MINE, {**body, "date": other_day})
    closed = owner.post(f"{CABINET}{provider.pk}/bookings/", {"date": other_day, "status": "BLOCKED"})
    assert closed.status_code == 201
    assert ServiceBooking.objects.get(pk=pending.data["id"]).status == BookingStatus.REJECTED
    again = owner.post(f"{CABINET}{provider.pk}/bookings/", {"date": other_day, "status": "BLOCKED"})
    assert again.status_code == 409


@pytest.mark.django_db
def test_kortej_cars_are_quoted_hourly_and_ride_once_a_day(provider_owner, make_user, make_provider, client_for):
    provider = make_provider(provider_owner, daily_capacity=3)
    limo = add_car(provider, hourly_price=Decimal("300000"), min_hours=3)
    sedan = add_car(provider, hourly_price=Decimal("100000"), min_hours=2)
    hourly = add_package(provider, name="Video + bezak", price=Decimal("50000"), price_unit=PriceUnit.HOURLY)
    day = in_days(7)

    quote = client_for(make_user(Role.USER)).post(
        f"{CATALOG}{provider.pk}/quote/",
        {"cars": [str(limo.pk), str(sedan.pk)], "package": str(hourly.pk), "hours": 2},
        format="json",
    )
    assert quote.status_code == 200
    assert quote.data["hours"] == 3  # the limo's minimum wins
    assert Decimal(quote.data["price"]) == Decimal("300000") * 3 + Decimal("100000") * 3 + Decimal("50000") * 3

    first, second = make_user(Role.USER), make_user(Role.USER)
    a = client_for(first).post(MINE, {"provider": str(provider.pk), "date": day, "cars": [str(limo.pk)]}, format="json")
    b = client_for(second).post(
        MINE, {"provider": str(provider.pk), "date": day, "cars": [str(limo.pk), str(sedan.pk)]}, format="json"
    )
    c = client_for(make_user(Role.USER)).post(
        MINE, {"provider": str(provider.pk), "date": day, "cars": [str(sedan.pk)]}, format="json"
    )
    assert a.status_code == b.status_code == c.status_code == 201
    assert a.data["hours"] == 3 and a.data["quoted_price"] == "900000.00"

    owner = client_for(provider_owner)
    assert owner.post(f"{CABINET}{provider.pk}/bookings/{a.data['id']}/confirm/").status_code == 200
    # a kortej group rides in one order a day (user decision 2026-12-14): daily_capacity is forced to 1,
    # so once one order is confirmed the day's other requests are rejected and the day is gone
    provider.refresh_from_db()
    assert provider.daily_capacity == 1
    assert ServiceBooking.objects.get(pk=b.data["id"]).status == BookingStatus.REJECTED
    assert ServiceBooking.objects.get(pk=c.data["id"]).status == BookingStatus.REJECTED
    taken = client_for(make_user(Role.USER)).post(
        MINE, {"provider": str(provider.pk), "date": day, "cars": [str(sedan.pk)]}, format="json"
    )
    assert taken.status_code == 409
    avail = client_for(first).get(f"{CATALOG}{provider.pk}/availability/", {"from": day, "to": day})
    assert day.isoformat() not in avail.data["days"]

    # nothing selected, or a car of another provider
    empty = client_for(first).post(MINE, {"provider": str(provider.pk), "date": in_days(8)}, format="json")
    assert empty.status_code == 400
    foreign = add_car(make_provider(provider_owner))
    wrong = client_for(first).post(
        MINE, {"provider": str(provider.pk), "date": in_days(8), "cars": [str(foreign.pk)]}, format="json"
    )
    assert wrong.status_code == 400


@pytest.mark.django_db
def test_past_and_unpublished_dates_are_refused(provider_owner, make_user, make_provider, client_for):
    provider = make_provider(provider_owner, approved=False)
    pkg = add_package(provider)
    client = client_for(make_user(Role.USER))
    assert (
        client.post(MINE, {"provider": str(provider.pk), "date": in_days(3), "package": str(pkg.pk)}).status_code == 400
    )
    provider.publication_status = PublicationStatus.APPROVED
    provider.save(update_fields=["publication_status"])
    assert (
        client.post(MINE, {"provider": str(provider.pk), "date": in_days(-1), "package": str(pkg.pk)}).status_code
        == 400
    )


# ------------------------------------------------------------ galichka / fee
@pytest.mark.django_db
def test_provider_buys_service_galichka(provider_owner, make_user, make_provider, client_for):
    provider = make_provider(provider_owner)
    client = client_for(provider_owner)
    targets = client.get("/api/v1/me/subscriptions/targets/")
    assert targets.data == [{"id": str(provider.pk), "name": provider.name, "kind": "provider"}]
    status_res = client.get("/api/v1/me/subscriptions/status/", {"provider": str(provider.pk)})
    assert status_res.status_code == 200
    assert {p["code"] for p in status_res.data["plans"]} == {"SERVICE_M1", "SERVICE_Y1"}
    billing = client.get("/api/v1/me/subscriptions/billing/")
    assert billing.data[0]["kind"] == "provider" and billing.data[0]["monthly_fee"] == 150_000

    plan = SubscriptionPlan.objects.get(code="SERVICE_M1")
    venue_plan = SubscriptionPlan.objects.get(code="VENUE_M1")
    wrong = client.post("/api/v1/me/subscriptions/", {"plan": str(venue_plan.pk), "provider": str(provider.pk)})
    assert wrong.status_code == 400
    req = client.post("/api/v1/me/subscriptions/", {"plan": str(plan.pk), "provider": str(provider.pk)})
    assert req.status_code == 201, req.data
    assert req.data["provider_name"] == provider.name

    stranger = client_for(make_user(Role.SERVICE_PROVIDER))
    assert (
        stranger.post("/api/v1/me/subscriptions/", {"plan": str(plan.pk), "provider": str(provider.pk)}).status_code
        == 400
    )

    sa = client_for(make_user(Role.SUPER_ADMIN))
    assert sa.post(f"/api/v1/admin/subscriptions/{req.data['id']}/approve/", {}).status_code == 200
    assert client.get(f"{CABINET}{provider.pk}/").data["is_verified"] is True
    assert client_for(make_user(Role.USER)).get(f"{CATALOG}{provider.pk}/").data["provider"]["is_verified"] is True


# ------------------------------------------------- kortej car features / team notifications
NOTIFICATIONS = "/api/v1/service-provider/notifications/"


@pytest.mark.django_db
def test_kortej_car_features(provider_owner, make_user, make_provider, client_for):
    provider = make_provider(provider_owner)
    client = client_for(provider_owner)
    car = client.post(
        f"{CABINET}{provider.pk}/cars/",
        {"brand": "Chevrolet", "model": "Malibu", "hourly_price": "200000", "features": ["SIREN", "BEACON", "SIREN"]},
        format="json",
    )
    assert car.status_code == 201, car.data
    assert car.data["features"] == ["SIREN", "BEACON"]  # duplicates dropped
    bad = client.patch(f"{CABINET}{provider.pk}/cars/{car.data['id']}/", {"features": ["ROCKET"]}, format="json")
    assert bad.status_code == 400
    patched = client.patch(
        f"{CABINET}{provider.pk}/cars/{car.data['id']}/", {"features": ["LED_LIGHTS"]}, format="json"
    )
    assert patched.data["features"] == ["LED_LIGHTS"]
    # couples see the features in the catalog
    public = client_for(make_user(Role.USER)).get(f"{CATALOG}{provider.pk}/")
    assert public.data["cars"][0]["features"] == ["LED_LIGHTS"]
    # every member adds their own car (user decision 2026-12-14); they may change only their own,
    # the leader may change every car
    partner = make_user(Role.SERVICE_PROVIDER)
    services.add_member(None, provider, partner, MembershipRole.VIEWER)
    pc = client_for(partner)
    own = pc.post(
        f"{CABINET}{provider.pk}/cars/",
        {"brand": "Lexus", "model": "LX", "hourly_price": "1", "features": ["SIREN"]},
        format="json",
    )
    assert own.status_code == 201, own.data
    assert own.data["owner_name"] == partner.full_name and own.data["can_edit"] is True
    assert KortejCar.objects.get(pk=own.data["id"]).owner == partner
    mine_url = f"{CABINET}{provider.pk}/cars/{own.data['id']}/"
    leaders_url = f"{CABINET}{provider.pk}/cars/{car.data['id']}/"
    assert pc.patch(mine_url, {"color": "Qora"}, format="json").status_code == 200
    assert pc.patch(leaders_url, {"color": "Oq"}, format="json").status_code == 403
    assert pc.delete(leaders_url).status_code == 403
    listed = {c["id"]: c["can_edit"] for c in pc.get(f"{CABINET}{provider.pk}/cars/").data}
    assert listed == {car.data["id"]: False, own.data["id"]: True}
    assert client.patch(mine_url, {"seats": 6}, format="json").status_code == 200
    # a provider blocked by an admin: members only look
    provider.is_active = False
    provider.save(update_fields=["is_active"])
    denied = pc.post(f"{CABINET}{provider.pk}/cars/", {"brand": "A", "model": "B", "hourly_price": "1"}, format="json")
    assert denied.status_code == 403


@pytest.mark.django_db
def test_kortej_is_booked_by_car_count_and_features(provider_owner, make_user, make_provider, client_for):
    """The couple says how many cars and which extras; the group decides which of its cars ride."""
    provider = make_provider(provider_owner)
    add_car(provider, hourly_price=Decimal("500000"), min_hours=3, features=["SIREN", "BEACON"])
    add_car(provider, hourly_price=Decimal("100000"), min_hours=2)
    add_car(provider, hourly_price=Decimal("150000"), min_hours=2, features=["FLAGS"])
    add_car(provider, hourly_price=Decimal("90000"), is_active=False)  # hidden: not counted
    couple = client_for(make_user(Role.USER))
    day = in_days(9)

    # estimate: cars carrying the wanted extras first, then the cheapest
    q = couple.post(
        f"{CATALOG}{provider.pk}/quote/", {"cars_needed": 2, "required_features": ["SIREN"], "hours": 2}, format="json"
    )
    assert q.status_code == 200, q.data
    assert q.data["hours"] == 3
    assert Decimal(q.data["price"]) == (Decimal("500000") + Decimal("100000")) * 3

    too_many = couple.post(MINE, {"provider": str(provider.pk), "date": day, "cars_needed": 4}, format="json")
    assert too_many.status_code == 400 and "cars_needed" in too_many.data["error"]["details"]
    missing = couple.post(
        MINE,
        {"provider": str(provider.pk), "date": day, "cars_needed": 2, "required_features": ["CONVERTIBLE"]},
        format="json",
    )
    assert missing.status_code == 400 and "required_features" in missing.data["error"]["details"]
    no_count = couple.post(
        MINE, {"provider": str(provider.pk), "date": day, "required_features": ["SIREN"]}, format="json"
    )
    assert no_count.status_code == 400 and "cars_needed" in no_count.data["error"]["details"]

    res = couple.post(
        MINE,
        {"provider": str(provider.pk), "date": day, "cars_needed": 3, "required_features": ["SIREN", "FLAGS", "SIREN"]},
        format="json",
    )
    assert res.status_code == 201, res.data
    assert res.data["cars_needed"] == 3 and res.data["required_features"] == ["SIREN", "FLAGS"]
    assert res.data["cars"] == []
    assert res.data["quoted_price"] == str((Decimal("500000") + Decimal("150000") + Decimal("100000")) * 3) + ".00"

    listed = client_for(provider_owner).get(f"{CABINET}{provider.pk}/bookings/").data
    seen = next(b for b in listed if b["id"] == res.data["id"])
    assert seen["cars_needed"] == 3 and seen["required_features"] == ["SIREN", "FLAGS"]

    # decor providers take no car count
    decor = make_provider(make_user(Role.SERVICE_PROVIDER), category="HOME_DECOR")
    add_package(decor)
    wrong = couple.post(MINE, {"provider": str(decor.pk), "date": day, "cars_needed": 1}, format="json")
    assert wrong.status_code == 400


@pytest.mark.django_db
def test_every_team_member_is_notified_of_orders(
    provider_owner, make_user, make_provider, client_for, django_capture_on_commit_callbacks
):
    provider = make_provider(provider_owner)
    car = add_car(provider)
    partner, gone, stranger = (make_user(Role.SERVICE_PROVIDER) for _ in range(3))
    services.add_member(None, provider, partner, MembershipRole.VIEWER)
    left = services.add_member(None, provider, gone, MembershipRole.VIEWER)
    services.update_member(None, left, is_active=False)
    couple = client_for(make_user(Role.USER))

    with django_capture_on_commit_callbacks(execute=True):
        res = couple.post(
            MINE, {"provider": str(provider.pk), "date": in_days(5), "cars": [str(car.pk)]}, format="json"
        )
    assert res.status_code == 201, res.data
    for member in (provider_owner, partner):
        rows = client_for(member).get(NOTIFICATIONS).data
        assert [r["title"] for r in rows] == [f"Yangi buyurtma: {provider.name}"]
        assert str(provider.pk) in rows[0]["link"]
    assert client_for(gone).get(NOTIFICATIONS).data == []
    assert client_for(stranger).get(NOTIFICATIONS).data == []

    with django_capture_on_commit_callbacks(execute=True):
        assert couple.post(f"{MINE}{res.data['id']}/cancel/").status_code == 200
    partner_client = client_for(partner)
    rows = partner_client.get(NOTIFICATIONS).data
    assert rows[0]["title"] == f"Buyurtma bekor qilindi: {provider.name}"

    # ownership: a member reads only their own notifications
    assert client_for(stranger).post(f"{NOTIFICATIONS}{rows[0]['id']}/read/").status_code == 404
    assert partner_client.post(f"{NOTIFICATIONS}{rows[0]['id']}/read/").data["read_at"]
    assert partner_client.post(f"{NOTIFICATIONS}read-all/").status_code == 204
    assert all(r["read_at"] for r in partner_client.get(NOTIFICATIONS).data)
    # couples use their own endpoint, not the team one
    assert couple.get(NOTIFICATIONS).status_code == 403


# --------------------------------------------------- decorators offering both decor kinds
@pytest.mark.django_db
def test_decorator_offers_wedding_and_birthday_decor(provider_owner, make_user, make_provider, client_for):
    client = client_for(provider_owner)
    both = make_provider(provider_owner, category="HOME_DECOR")
    res = client.patch(f"{CABINET}{both.pk}/", {"extra_category": "BIRTHDAY_DECOR"}, format="json")
    assert res.status_code == 200, res.data
    assert res.data["categories"] == ["HOME_DECOR", "BIRTHDAY_DECOR"]
    # kortej never combines with decor; the second kind must differ from the first
    kortej = make_provider(provider_owner)
    assert client.patch(f"{CABINET}{kortej.pk}/", {"extra_category": "HOME_DECOR"}, format="json").status_code == 400
    assert client.patch(f"{CABINET}{both.pk}/", {"extra_category": "HOME_DECOR"}, format="json").status_code == 400

    # packages name the kind they are for (blank = both)
    wedding = client.post(
        f"{CABINET}{both.pk}/packages/", {"name": "Kelin uyi", "price": "2000000", "category": "HOME_DECOR"}
    )
    birthday = client.post(
        f"{CABINET}{both.pk}/packages/", {"name": "Jannatim onam", "price": "800000", "category": "BIRTHDAY_DECOR"}
    )
    common = client.post(f"{CABINET}{both.pk}/packages/", {"name": "Sharlar", "price": "300000"})
    assert {wedding.status_code, birthday.status_code, common.status_code} == {201}
    only_home = make_provider(provider_owner, category="HOME_DECOR")
    wrong = client.post(f"{CABINET}{only_home.pk}/packages/", {"name": "X", "price": "1", "category": "BIRTHDAY_DECOR"})
    assert wrong.status_code == 400

    # the catalog finds the business under both kinds; the detail can show one kind's packages
    couple = client_for(make_user(Role.USER))
    for kind in ("HOME_DECOR", "BIRTHDAY_DECOR"):
        assert str(both.pk) in [row["id"] for row in couple.get(f"{CATALOG}?category={kind}").data]
    assert str(both.pk) not in [row["id"] for row in couple.get(f"{CATALOG}?category=KORTEJ").data]
    detail = couple.get(f"{CATALOG}{both.pk}/?category=BIRTHDAY_DECOR").data
    assert sorted(p["name"] for p in detail["packages"]) == ["Jannatim onam", "Sharlar"]
    assert detail["provider"]["categories"] == ["HOME_DECOR", "BIRTHDAY_DECOR"]

    # a kind with packages cannot be dropped until the packages move
    dropped = client.patch(f"{CABINET}{both.pk}/", {"extra_category": ""}, format="json")
    assert dropped.status_code == 400
    client.delete(f"{CABINET}{both.pk}/packages/{birthday.data['id']}/")
    assert client.patch(f"{CABINET}{both.pk}/", {"extra_category": ""}, format="json").data["categories"] == [
        "HOME_DECOR"
    ]


# ------------------------------------------------- team ID, join requests, leadership
JOIN = "/api/v1/service-provider/join-requests/"


@pytest.mark.django_db
def test_join_codes_are_six_digit_unique_and_renewable(provider_owner, make_user, make_provider, client_for):
    providers = [make_provider(provider_owner) for _ in range(30)]
    codes = [p.join_code for p in providers]
    assert len(set(codes)) == 30
    assert all(len(c) == 6 and c.isdigit() and c[0] != "0" for c in codes)
    client = client_for(provider_owner)
    first = providers[0]
    assert client.get(f"{CABINET}{first.pk}/").data["join_code"] == first.join_code
    renewed = client.post(f"{CABINET}{first.pk}/join-code/")
    assert renewed.status_code == 200 and renewed.data["join_code"] != first.join_code
    # the old ID stops working at once
    partner = client_for(make_user(Role.SERVICE_PROVIDER))
    assert partner.post(JOIN, {"code": first.join_code}).status_code == 400
    assert partner.post(JOIN, {"code": renewed.data["join_code"]}).status_code == 201
    # a VIEWER cannot renew the ID; strangers do not even see the team
    viewer = make_user(Role.SERVICE_PROVIDER)
    services.add_member(None, first, viewer, MembershipRole.VIEWER)
    assert client_for(viewer).post(f"{CABINET}{first.pk}/join-code/").status_code == 403


@pytest.mark.django_db
def test_partner_joins_a_kortej_by_its_id_and_the_leader_decides(
    provider_owner, make_user, make_provider, client_for, django_capture_on_commit_callbacks
):
    team = make_provider(provider_owner)
    partner_user = make_user(Role.SERVICE_PROVIDER)
    partner = client_for(partner_user)
    leader = client_for(provider_owner)

    for bad in ("000000", "12345", "abcdef"):
        assert partner.post(JOIN, {"code": bad}).status_code == 400
    with django_capture_on_commit_callbacks(execute=True):
        sent = partner.post(JOIN, {"code": team.join_code})
    assert sent.status_code == 201, sent.data
    assert sent.data["provider"]["name"] == team.name and sent.data["status"] == "PENDING"
    assert partner.post(JOIN, {"code": team.join_code}).status_code == 400  # one open request per team
    assert leader.get(NOTIFICATIONS).data[0]["title"].startswith("Guruhga qo'shilish so'rovi")
    # the partner does not see the team yet
    assert partner.get(f"{CABINET}{team.pk}/").status_code == 404

    pending = leader.get(f"{CABINET}{team.pk}/join-requests/").data
    assert [r["user"]["id"] for r in pending] == [str(partner_user.pk)]
    owner_only = leader.post(f"{CABINET}{team.pk}/join-requests/{sent.data['id']}/approve/", {"role": "OWNER"})
    assert owner_only.status_code == 400
    with django_capture_on_commit_callbacks(execute=True):
        ok = leader.post(f"{CABINET}{team.pk}/join-requests/{sent.data['id']}/approve/", {})
    assert ok.status_code == 200 and ok.data["status"] == "APPROVED" and ok.data["role"] == "VIEWER"
    assert leader.post(f"{CABINET}{team.pk}/join-requests/{sent.data['id']}/approve/", {}).status_code == 400
    assert partner.get(f"{CABINET}{team.pk}/").data["membership_role"] == "VIEWER"
    assert "qabul qilindi" in partner.get(NOTIFICATIONS).data[0]["title"]
    assert partner.post(JOIN, {"code": team.join_code}).status_code == 400  # already a member

    # rejection, cancellation, and the open-request limit
    other = client_for(make_user(Role.SERVICE_PROVIDER))
    r1 = other.post(JOIN, {"code": team.join_code}).data
    assert leader.post(f"{CABINET}{team.pk}/join-requests/{r1['id']}/reject/").data["status"] == "REJECTED"
    r2 = other.post(JOIN, {"code": team.join_code}).data  # may ask again after a rejection
    assert other.post(f"{JOIN}{r2['id']}/cancel/").data["status"] == "CANCELLED"
    extra_teams = [make_provider(make_user(Role.SERVICE_PROVIDER)) for _ in range(4)]
    answers = [other.post(JOIN, {"code": t.join_code}).status_code for t in extra_teams]
    assert answers == [201, 201, 201, 400]
    # scope: nobody else's requests, other teams' requests invisible to this leader
    assert partner.post(f"{JOIN}{r2['id']}/cancel/").status_code == 404
    assert leader.post(f"{CABINET}{team.pk}/join-requests/{r2['id']}/approve/", {}).status_code == 400
    foreign = other.get(JOIN).data[0]["id"]
    assert leader.post(f"{CABINET}{team.pk}/join-requests/{foreign}/approve/", {}).status_code == 404
    assert client_for(make_user(Role.USER)).post(JOIN, {"code": team.join_code}).status_code == 403

    # a blocked team accepts no requests
    team.is_active = False
    team.save(update_fields=["is_active"])
    newcomer = client_for(make_user(Role.SERVICE_PROVIDER))
    assert newcomer.post(JOIN, {"code": team.join_code}).status_code == 400


@pytest.mark.django_db
def test_one_team_at_a_time(provider_owner, make_user, make_provider, client_for):
    team_a = make_provider(provider_owner)
    leader_b = make_user(Role.SERVICE_PROVIDER)
    team_b = make_provider(leader_b)
    team_c = make_provider(make_user(Role.SERVICE_PROVIDER))
    partner_user = make_user(Role.SERVICE_PROVIDER)
    partner = client_for(partner_user)

    # open requests to two teams; approving one withdraws the other
    to_a = partner.post(JOIN, {"code": team_a.join_code}).data
    to_b = partner.post(JOIN, {"code": team_b.join_code}).data
    ok = client_for(provider_owner).post(f"{CABINET}{team_a.pk}/join-requests/{to_a['id']}/approve/", {})
    assert ok.status_code == 200
    statuses = {r["id"]: r["status"] for r in partner.get(JOIN).data}
    assert statuses == {to_a["id"]: "APPROVED", to_b["id"]: "CANCELLED"}
    assert client_for(leader_b).get(f"{CABINET}{team_b.pk}/join-requests/").data == []

    # a member cannot ask another team (nor own a team and ask one)
    refused = partner.post(JOIN, {"code": team_c.join_code})
    assert refused.status_code == 400 and "avval" in refused.data["error"]["details"]["code"][0]
    assert client_for(leader_b).post(JOIN, {"code": team_a.join_code}).status_code == 400

    # a request decided after the user joined elsewhere is refused
    late_user = make_user(Role.SERVICE_PROVIDER)
    late = client_for(late_user).post(JOIN, {"code": team_c.join_code}).data
    services.add_member(None, team_b, late_user, MembershipRole.VIEWER)
    leader_c = team_c.memberships.get().user
    assert client_for(leader_c).post(f"{CABINET}{team_c.pk}/join-requests/{late['id']}/approve/", {}).status_code == 400

    # after leaving, joining is possible again
    assert partner.post(f"{CABINET}{team_a.pk}/leave/").status_code == 204
    assert partner.post(JOIN, {"code": team_c.join_code}).status_code == 201


@pytest.mark.django_db
def test_leadership_transfer_and_leaving(provider_owner, make_user, make_provider, client_for):
    team = make_provider(provider_owner)
    partner_user = make_user(Role.SERVICE_PROVIDER)
    partner_m = services.add_member(None, team, partner_user, MembershipRole.VIEWER)
    leader, partner = client_for(provider_owner), client_for(partner_user)

    # the last OWNER cannot just leave; a VIEWER cannot hand over the team
    assert leader.post(f"{CABINET}{team.pk}/leave/").status_code == 400
    assert (
        partner.post(f"{CABINET}{team.pk}/transfer-ownership/", {"membership_id": str(partner_m.pk)}).status_code == 403
    )
    stranger_team = make_provider(make_user(Role.SERVICE_PROVIDER))
    stranger_m = stranger_team.memberships.get()
    foreign = leader.post(f"{CABINET}{team.pk}/transfer-ownership/", {"membership_id": str(stranger_m.pk)})
    assert foreign.status_code == 404

    moved = leader.post(
        f"{CABINET}{team.pk}/transfer-ownership/", {"membership_id": str(partner_m.pk), "my_new_role": "VIEWER"}
    )
    assert moved.status_code == 200, moved.data
    roles = {row["user"]["id"]: row["role"] for row in moved.data}
    assert roles == {str(partner_user.pk): "OWNER", str(provider_owner.pk): "VIEWER"}
    assert partner.get(f"{CABINET}{team.pk}/").data["membership_role"] == "OWNER"
    # the old leader may now leave; the team keeps its owner
    assert leader.post(f"{CABINET}{team.pk}/leave/").status_code == 204
    assert leader.get(f"{CABINET}{team.pk}/").status_code == 404
    assert ProviderMembership.objects.filter(provider=team, role="OWNER", is_active=True).count() == 1


@pytest.mark.django_db
def test_load_services_fills_catalog_once_without_public_phones(anon, settings):
    import io

    from django.core.management import call_command

    from apps.accounts.models import User
    from apps.event_services import catalog_data

    call_command("load_services", stdout=io.StringIO())
    call_command("load_services", stdout=io.StringIO())  # idempotent
    assert ServiceProvider.objects.count() == len(catalog_data.PROVIDERS)
    for kind in ("KORTEJ", "HOME_DECOR", "BIRTHDAY_DECOR"):
        rows = anon.get(f"/api/v1/services/?category={kind}").json()
        assert rows and all(r["cover_image"] and not r["phone_number"] for r in rows)
    owner = User.objects.get(phone_number=catalog_data.OWNERS["oq"][0])
    assert not owner.has_usable_password()  # no --password: nobody can sign in as a demo owner
    oq = ServiceProvider.objects.get(name="Oq Limuzin Kortej")
    assert oq.cars.count() == 4 and oq.images.count() == 3 and oq.packages.count() == 1

    settings.DEBUG = True
    call_command("seed_services", "--password", "Test-pass-1", stdout=io.StringIO())
    assert oq.memberships.filter(is_active=True).count() == 2 and oq.bookings.count() == 2
