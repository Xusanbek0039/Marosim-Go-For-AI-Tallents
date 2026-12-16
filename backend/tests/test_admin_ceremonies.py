"""Super Admin ceremony monitoring (V4.1 Phase F): counters, detail, masking, access."""

import datetime
import itertools

import pytest

from apps.accounts.models import Role
from apps.ceremonies.models import AccessRole, Ceremony, CeremonyStatus, IdentifierType, OwnerType
from apps.media.models import CeremonyMedia, MediaKind, MediaStatus

from .test_ceremony_ownership import invitation, own, view

URL = "/api/v1/admin/ceremonies/"


@pytest.fixture
def ceremony(make_user, make_studio):
    studio = make_studio(make_user(Role.STUDIO), name="Oltin kadr")
    return Ceremony.objects.create(
        studio=studio, title="Aziz & Madina", event_date=datetime.date(2026, 9, 12), status=CeremonyStatus.READY
    )


_files = itertools.count(1)


def add_media(ceremony, kind=MediaKind.PHOTO, status=MediaStatus.READY, size=1000):
    return CeremonyMedia.objects.create(
        ceremony=ceremony,
        kind=kind,
        status=status,
        original_name="a.jpg",
        mime_type="image/jpeg",
        size_bytes=size,
        drive_file_id=f"drive-{next(_files)}" if status == MediaStatus.READY else "",
    )


@pytest.mark.django_db
def test_list_shows_counters_without_join_fanout(ceremony, make_user, super_admin, client_for):
    bride, groom, guest = make_user(), make_user(), make_user()
    own(ceremony, bride, OwnerType.BRIDE)
    own(ceremony, groom, OwnerType.GROOM)
    view(ceremony, guest, granted_by=bride)
    invitation(ceremony, "+998901110000", role=AccessRole.VIEWER, by=bride)
    add_media(ceremony, size=1500)
    add_media(ceremony, MediaKind.VIDEO, size=2500)
    add_media(ceremony, status=MediaStatus.DELETED, size=9999)
    res = client_for(super_admin).get(URL, {"search": "Aziz"})
    assert res.status_code == 200
    row = res.data["results"][0]
    assert row["studio"]["name"] == "Oltin kadr"
    assert (row["owners_count"], row["viewers_count"], row["pending_invitations"]) == (2, 1, 1)
    assert (row["media_count"], row["media_bytes"]) == (2, 4000)


@pytest.mark.django_db
def test_detail_masks_personal_data(ceremony, make_user, super_admin, client_for):
    bride = make_user()
    own(ceremony, bride, OwnerType.BRIDE)
    invitation(ceremony, "12345678901234", identifier_type=IdentifierType.PINFL)
    add_media(ceremony, MediaKind.VIDEO)
    add_media(ceremony, status=MediaStatus.FAILED)
    res = client_for(super_admin).get(f"{URL}{ceremony.pk}/")
    assert res.status_code == 200
    owner = res.data["owners"][0]["user"]
    assert owner["phone_masked"] != bride.phone_number and "***" in owner["phone_masked"]
    inv = res.data["invitations"][0]
    assert "12345678901234" not in str(inv) and inv["identifier_type"] == "PINFL"
    assert res.data["media"]["videos"] == 1 and res.data["media"]["failed"] == 1
    assert "drive_folder_id" not in res.data


@pytest.mark.django_db
def test_filters(ceremony, super_admin, client_for):
    client = client_for(super_admin)
    assert client.get(URL, {"status": "DRAFT"}).data["count"] == 0
    assert client.get(URL, {"studio": str(ceremony.studio_id)}).data["count"] == 1
    assert client.get(URL, {"date_from": "2026-10-01"}).data["count"] == 0


@pytest.mark.django_db
@pytest.mark.parametrize("role", [Role.ADMIN, Role.STUDIO, Role.USER, Role.VENUE_OWNER])
def test_only_super_admin(ceremony, make_user, client_for, anon, role):
    assert client_for(make_user(role)).get(URL).status_code == 403
    assert anon.get(URL).status_code == 401


# ------------------------------------------------------------ storage dashboard
@pytest.mark.django_db
def test_storage_stats_and_upload_queue(ceremony, super_admin, client_for):
    from django.utils import timezone

    done = add_media(ceremony, size=4000)
    CeremonyMedia.objects.filter(pk=done.pk).update(completed_at=timezone.now())
    add_media(ceremony, MediaKind.VIDEO, size=6000)
    stuck = add_media(ceremony, status=MediaStatus.UPLOADING, size=10)
    add_media(ceremony, status=MediaStatus.FAILED, size=10)
    client = client_for(super_admin)
    stats = client.get("/api/v1/admin/storage/stats/").data
    assert stats["totals"]["ready_files"] == 2 and stats["totals"]["ready_bytes"] == 10000
    assert stats["totals"]["uploading"] == 1 and stats["failed_last_7_days"] == 1
    assert len(stats["trend"]) == 14 and stats["trend"][-1]["files"] == 1
    assert stats["top_studios"][0]["name"] == "Oltin kadr"
    queue = client.get("/api/v1/admin/storage/uploads/").data
    assert queue["count"] == 2
    only_open = client.get("/api/v1/admin/storage/uploads/", {"status": "UPLOADING"}).data["results"]
    assert [r["id"] for r in only_open] == [str(stuck.pk)]
    assert "upload_session_encrypted" not in only_open[0]


@pytest.mark.django_db
@pytest.mark.parametrize("url", ["/api/v1/admin/storage/stats/", "/api/v1/admin/storage/uploads/"])
def test_storage_dashboard_is_super_admin_only(make_user, client_for, url):
    assert client_for(make_user(Role.ADMIN)).get(url).status_code == 403
