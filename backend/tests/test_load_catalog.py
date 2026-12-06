"""load_catalog fills an empty install with venues, studios and customers, all with pictures."""

import pytest
from django.core.management import CommandError, call_command

from apps.accounts.models import User
from apps.studios.models import Studio
from apps.venues.models import PublicationStatus, Venue


@pytest.mark.django_db
def test_load_catalog_creates_everything_with_photos_once(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    call_command("load_catalog", password="Kuchli-Parol-2026")
    venues = list(Venue.objects.all())
    assert venues and all(v.cover_image and v.images.count() == 3 for v in venues)
    assert all(v.publication_status == PublicationStatus.APPROVED and v.halls.exists() for v in venues)
    assert all(s.profile_picture and s.images.count() == 4 for s in Studio.objects.all())
    users = User.objects.all()
    assert all(u.profile_picture for u in users)
    assert users.first().check_password("Kuchli-Parol-2026")

    counts = (Venue.objects.count(), Studio.objects.count(), users.count())
    call_command("load_catalog", password="Kuchli-Parol-2026")
    assert (Venue.objects.count(), Studio.objects.count(), User.objects.count()) == counts


@pytest.mark.django_db
def test_load_catalog_refuses_a_short_password():
    with pytest.raises(CommandError):
        call_command("load_catalog", password="short")
