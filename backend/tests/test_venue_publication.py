"""Publication workflow (Phase E): owner request → admin decision, re-approval and history."""

import pytest

from apps.accounts.models import Role
from apps.venues.models import (
    MembershipRole,
    PublicationRequestStatus,
    PublicationStatus,
    VenueImage,
    VenueMembership,
    VenuePublicationRequest,
)

from .test_venue_bookings import OWNER, make_venue, venue_owner  # noqa: F401

ADMIN = "/api/v1/admin/venues/"
PS, RS = PublicationStatus, PublicationRequestStatus


@pytest.fixture
def ready_venue(venue_owner, make_venue):
    def factory(**extra):
        venue = make_venue(venue_owner, approved=False, phone_number="+998901112233", **extra)
        VenueImage.objects.create(venue=venue, image="venues/x.webp")
        return venue

    return factory


@pytest.mark.django_db
def test_owner_requests_admin_approves(venue_owner, ready_venue, client_for, super_admin):
    venue = ready_venue()
    owner = client_for(venue_owner)
    res = owner.post(f"{OWNER}{venue.pk}/publication/request/", {"note": "Tayyormiz"})
    assert res.status_code == 201 and res.data["status"] == RS.PENDING
    venue.refresh_from_db()
    assert venue.publication_status == PS.PENDING_APPROVAL
    # a second request while one is open is refused
    assert owner.post(f"{OWNER}{venue.pk}/publication/request/", {}).status_code == 400

    admin = client_for(super_admin)
    ok = admin.patch(
        f"{ADMIN}{venue.pk}/", {"publication_status": "APPROVED", "publication_note": "Zo'r"}, format="json"
    )
    assert ok.status_code == 200 and ok.data["publication_status"] == PS.APPROVED
    history = owner.get(f"{OWNER}{venue.pk}/publication-requests/").data
    assert history[0]["status"] == RS.APPROVED and history[0]["decision_note"] == "Zo'r"
    assert history[0]["requested_by"]["id"] == str(venue_owner.pk)


@pytest.mark.django_db
def test_rejection_reason_reaches_owner_and_they_can_resend(venue_owner, ready_venue, client_for, super_admin):
    venue = ready_venue()
    owner = client_for(venue_owner)
    owner.post(f"{OWNER}{venue.pk}/publication/request/", {})
    client_for(super_admin).patch(
        f"{ADMIN}{venue.pk}/", {"publication_status": "REJECTED", "publication_note": "Rasm sifatsiz"}, format="json"
    )
    history = owner.get(f"{OWNER}{venue.pk}/publication-requests/").data
    assert history[0]["status"] == RS.REJECTED and history[0]["decision_note"] == "Rasm sifatsiz"
    assert owner.post(f"{OWNER}{venue.pk}/publication/request/", {}).status_code == 201


@pytest.mark.django_db
def test_requirements_are_checked(venue_owner, make_venue, client_for):
    venue = make_venue(venue_owner, approved=False, phone_number="")
    res = client_for(venue_owner).post(f"{OWNER}{venue.pk}/publication/request/", {})
    assert res.status_code == 400
    missing = res.data["error"]["details"]["requirements"]
    assert len(missing) == 2  # phone + picture; the default hall is there


@pytest.mark.django_db
def test_withdraw_returns_to_private(venue_owner, ready_venue, client_for):
    venue = ready_venue()
    owner = client_for(venue_owner)
    owner.post(f"{OWNER}{venue.pk}/publication/request/", {})
    res = owner.post(f"{OWNER}{venue.pk}/publication/withdraw/")
    assert res.status_code == 200 and res.data["publication_status"] == PS.PRIVATE
    assert VenuePublicationRequest.objects.get(venue=venue).status == RS.WITHDRAWN
    assert owner.post(f"{OWNER}{venue.pk}/publication/withdraw/").status_code == 400


@pytest.mark.django_db
def test_public_field_change_sends_approved_venue_back_to_review(venue_owner, make_venue, client_for):
    venue = make_venue(venue_owner)  # approved
    owner = client_for(venue_owner)
    same = owner.patch(f"{OWNER}{venue.pk}/", {"description": "Yangi tavsif"}, format="json")
    assert same.data["publication_status"] == PS.APPROVED
    res = owner.patch(f"{OWNER}{venue.pk}/", {"name": "Yangi nom"}, format="json")
    assert res.status_code == 200 and res.data["publication_status"] == PS.PENDING_APPROVAL
    row = VenuePublicationRequest.objects.get(venue=venue)
    assert row.requested_by is None and row.changed_fields == ["name"]


@pytest.mark.django_db
def test_only_owner_role_may_request(venue_owner, ready_venue, make_user, client_for):
    venue = ready_venue()
    manager = make_user(Role.VENUE_OWNER)
    VenueMembership.objects.create(venue=venue, user=manager, role=MembershipRole.MANAGER)
    assert client_for(manager).post(f"{OWNER}{venue.pk}/publication/request/", {}).status_code == 403
    assert client_for(manager).get(f"{OWNER}{venue.pk}/publication-requests/").status_code == 200


@pytest.mark.django_db
def test_suspension_without_request_is_kept_in_history(venue_owner, make_venue, client_for, super_admin):
    venue = make_venue(venue_owner)
    admin = client_for(super_admin)
    admin.patch(
        f"{ADMIN}{venue.pk}/", {"publication_status": "SUSPENDED", "publication_note": "Shikoyat"}, format="json"
    )
    rows = admin.get(f"{ADMIN}{venue.pk}/publication-requests/").data
    assert rows[0]["decision_note"] == "Shikoyat"
