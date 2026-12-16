"""Security sweep (Roadmap V4.1-G): what no request may ever do, checked across the whole API.

* Every anonymous GET endpoint in the reviewed contract is called against a database seeded with
  real-looking personal data; none may echo a person's phone, JSHSHIR (PINFL), email or a token.
* Business owners and customers cannot set the fields only staff or the system decide
  (publication status, activity, booking status and price, card status and counters, review moderation).
"""

import json
import re
from decimal import Decimal
from pathlib import Path

import pytest
from django.conf import settings

from apps.accounts.models import Role
from apps.event_services.models import PublicationStatus as ProviderPublication
from apps.invitation_cards.models import InvitationCard
from apps.reviews.models import Review
from apps.studios.models import Studio
from apps.venues.models import HallBooking, PublicationStatus, Venue

from .test_event_services import CABINET, make_provider, provider_owner  # noqa: F401  (fixtures)
from .test_venue_bookings import MINE, OWNER, in_days, make_venue, session_named, venue_owner  # noqa: F401

CONTRACT = Path(settings.BASE_DIR) / "contracts" / "api_access_contract.json"
CUSTOMER_PINFL = "31234567890123"
SECRET_WORDS = ("password", "pinfl", "refresh", "access_token", "drive_file_id", "upload_session")


def public_get_paths() -> list[str]:
    ops = json.loads(CONTRACT.read_text(encoding="utf-8"))["operations"]
    return sorted(
        key.split(" ", 1)[1] for key, op in ops.items() if key.startswith("GET ") and "PUBLIC" in op["allowed_roles"]
    )


def test_contract_lists_the_public_catalog():
    paths = public_get_paths()
    assert "/api/v1/venues/" in paths and "/api/v1/public/studios/" in paths and "/api/v1/services/" in paths
    # nothing under /me/ or a cabinet may ever be public
    leaked = [p for p in paths if re.match(r"/api/v1/(me|venue-owner|service-provider|studio-panel)/", p)]
    assert leaked == []


@pytest.fixture
def seeded(make_user, client_for, venue_owner, make_venue, provider_owner, make_provider, make_studio):
    """A venue, a studio and a service, each with an owner, a customer review and a booking."""
    customer = make_user(Role.USER, first_name="Malika", last_name="Yusupova", pinfl=CUSTOMER_PINFL)
    venue = make_venue(venue_owner)
    provider = make_provider(provider_owner)
    studio_owner = make_user(Role.STUDIO)
    studio = make_studio(studio_owner, phone_number="+998712000001")
    client = client_for(customer)
    for base in (f"/api/v1/venues/{venue.pk}/", f"/api/v1/services/{provider.pk}/"):
        assert client.put(f"{base}reviews/mine/", {"rating": 5, "text": "Zo'r"}, format="json").status_code == 200
    client.put(f"/api/v1/public/studios/{studio.pk}/reviews/mine/", {"rating": 4}, format="json")
    res = client.post(MINE, {"session": session_named(venue).pk, "date": in_days(9), "guest_count": 120}, format="json")
    assert res.status_code == 201, res.content
    people = [customer, venue_owner, provider_owner, studio_owner]
    return {"venue": venue, "provider": provider, "studio": studio, "people": people, "pinfls": [CUSTOMER_PINFL]}


def fill(path: str, seeded) -> str:
    ids = {
        "/venues/": seeded["venue"].pk,
        "/services/": seeded["provider"].pk,
        "/public/studios/": seeded["studio"].pk,
    }
    for prefix, pk in ids.items():
        if prefix in path:
            return re.sub(r"\{(id|target_id|studio_id)\}", str(pk), path)
    return path


@pytest.mark.django_db
def test_public_endpoints_never_expose_personal_data(seeded, anon):
    secrets = []
    for person in seeded["people"]:
        secrets += [person.phone_number, person.phone_number[4:], person.email]
    secrets += seeded["pinfls"]
    checked = 0
    for path in public_get_paths():
        if "{" in fill(path, seeded) or "callback" in path:
            continue  # needs ids this sweep does not create (portfolio items) / an OAuth browser redirect
        url = fill(path, seeded)
        params = {"date": in_days(9).isoformat()} if path.endswith(("search/", "quote/", "availability/")) else {}
        if path.endswith("quote/"):
            hall = seeded["venue"].halls.get()
            params = {"hall": hall.pk, "date": in_days(9).isoformat()}
        res = anon.get(url, params)
        assert res.status_code < 500, (url, res.status_code)
        body = res.content.decode("utf-8", "replace")
        for secret in filter(None, secrets):
            assert secret not in body, f"{url} leaks personal data"
        lowered = body.lower()
        for word in SECRET_WORDS:
            assert f'"{word}' not in lowered, f"{url} exposes a field named {word}"
        checked += 1
    assert checked >= 15


# ------------------------------------------------------------ mass assignment
@pytest.mark.django_db
def test_venue_owner_cannot_publish_or_reactivate_itself(venue_owner, make_venue, client_for):
    venue = make_venue(venue_owner, approved=False)
    Venue.objects.filter(pk=venue.pk).update(is_active=False)
    body = {"publication_status": "APPROVED", "is_active": True, "currency": "USD", "is_verified": True}
    client_for(venue_owner).patch(f"{OWNER}{venue.pk}/", body, format="json")
    venue.refresh_from_db()
    assert venue.publication_status == PublicationStatus.PRIVATE
    assert venue.is_active is False and venue.currency == "UZS"


@pytest.mark.django_db
def test_provider_owner_cannot_publish_itself(provider_owner, make_provider, client_for):
    provider = make_provider(provider_owner, approved=False)
    before = provider.publication_status
    body = {"publication_status": "APPROVED", "is_active": False, "currency": "USD", "is_verified": True}
    client_for(provider_owner).patch(f"{CABINET}{provider.pk}/", body, format="json")
    provider.refresh_from_db()
    assert provider.publication_status == before != ProviderPublication.APPROVED
    assert provider.is_active is True and provider.currency == "UZS"


@pytest.mark.django_db
def test_customer_cannot_confirm_or_price_own_booking(venue_owner, make_venue, make_user, client_for):
    venue = make_venue(venue_owner)
    body = {
        "session": session_named(venue).pk,
        "date": in_days(9),
        "status": "CONFIRMED",
        "quoted_price": "1.00",
        "source": "VENUE",
    }
    res = client_for(make_user(Role.USER)).post(MINE, body, format="json")
    assert res.status_code == 201, res.content
    booking = HallBooking.objects.get(pk=res.data["id"])
    assert booking.status == "REQUESTED"
    assert booking.quoted_price != Decimal("1.00") and booking.quoted_price > 0


@pytest.mark.django_db
def test_card_owner_cannot_publish_or_inflate_counters_by_field(plain_user, client_for):
    from .test_invitation_cards import BASE, WEDDING

    client = client_for(plain_user)
    res = client.post(BASE, {**WEDDING, "status": "PUBLISHED", "view_count": 999, "slug": "admin"}, format="json")
    assert res.status_code == 201
    card = InvitationCard.objects.get(pk=res.data["id"])
    assert card.status == "DRAFT" and card.view_count == 0 and card.slug != "admin"
    client.patch(f"{BASE}{card.pk}/", {"status": "PUBLISHED", "view_count": 5}, format="json")
    card.refresh_from_db()
    assert card.status == "DRAFT" and card.view_count == 0


@pytest.mark.django_db
def test_author_cannot_unhide_a_moderated_review(venue_owner, make_venue, make_user, client_for):
    venue = make_venue(venue_owner)
    author = make_user(Role.USER)
    url = f"/api/v1/venues/{venue.pk}/reviews/mine/"
    client_for(author).put(url, {"rating": 1, "text": "Spam"}, format="json")
    Review.objects.filter(venue=venue).update(is_hidden=True)
    client_for(author).put(url, {"rating": 2, "text": "Spam", "is_hidden": False}, format="json")
    assert Review.objects.get(venue=venue).is_hidden is True


@pytest.mark.django_db
def test_studio_account_cannot_edit_studios_through_the_admin_api(studio_user, make_studio, client_for):
    studio = make_studio(studio_user)
    res = client_for(studio_user).patch(f"/api/v1/studios/{studio.pk}/", {"is_active": False}, format="json")
    assert res.status_code in (403, 404)
    assert Studio.objects.get(pk=studio.pk).is_active is True
