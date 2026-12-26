"""Digital invitation cards: owner API, publishing, the public page and guest RSVP."""

import pytest

from apps.accounts.models import Role
from apps.invitation_cards import models as card_models
from apps.invitation_cards.models import CardStatus, InvitationCard

from .conftest import image_file

BASE = "/api/v1/me/invitation-cards/"
WEDDING = {
    "design": "uzbek",
    "event_type": "WEDDING",
    "groom_name": "Jasur",
    "bride_name": "Malika",
    "event_date": "2027-06-12",
    "event_time": "18:00",
    "venue_name": "Navro'z to'yxonasi",
    "venue_address": "Toshkent, Chilonzor",
    "hosts": "Hurmat bilan, Karimovlar oilasi",
}


def rsvp_url(slug):
    return f"/api/v1/public/invitation-cards/{slug}/rsvp/"


def make_card(client, **extra):
    res = client.post(BASE, {**WEDDING, **extra}, format="json")
    assert res.status_code == 201, res.content
    return res.json()


@pytest.mark.django_db
def test_create_publish_view_and_rsvp_flow(plain_user, client_for, anon):
    owner = client_for(plain_user)
    card = make_card(owner)
    assert card["status"] == "DRAFT"
    assert card["slug"].startswith("jasur-malika-")
    assert card["display_names"] == "Jasur & Malika"
    assert card["public_url"].endswith(f"/t/{card['slug']}/")
    assert card["rsvp_summary"] == {"yes": 0, "no": 0, "maybe": 0, "guests": 0}

    # a draft is hidden from guests, but the owner's preview link opens it (and is not counted)
    assert anon.get(f"/t/{card['slug']}/").status_code == 404
    preview_path = card["preview_url"].split("testserver", 1)[1]
    page = anon.get(preview_path)
    assert page.status_code == 200
    assert "Ko'rish rejimi" in page.content.decode()
    assert (
        anon.post(rsvp_url(card["slug"]), {"guest_name": "Ali", "attendance": "YES"}, format="json").status_code == 404
    )

    published = owner.post(f"{BASE}{card['id']}/publish/").json()
    assert published["status"] == "PUBLISHED" and published["published_at"]

    page = anon.get(f"/t/{card['slug']}/")
    html = page.content.decode()
    assert page.status_code == 200
    assert 'class="d-uzbek"' in html and "Jasur" in html and "Malika" in html and "12-iyun, 2027" in html
    assert "frame-ancestors 'self'" in page["Content-Security-Policy"]
    assert page["X-Frame-Options"] == "SAMEORIGIN"
    assert InvitationCard.objects.get(pk=card["id"]).view_count == 1

    ok = anon.post(
        rsvp_url(card["slug"]),
        {"guest_name": " Aziz ", "attendance": "YES", "guests_count": 3, "phone_number": "+998901234567"},
        format="json",
    )
    assert ok.status_code == 201, ok.content
    anon.post(rsvp_url(card["slug"]), {"guest_name": "Dilnoza", "attendance": "NO", "guests_count": 5}, format="json")

    answers = owner.get(f"{BASE}{card['id']}/rsvps/").json()
    assert [(a["guest_name"], a["attendance"], a["guests_count"]) for a in answers] == [
        ("Dilnoza", "NO", 1),  # a "no" never counts extra guests
        ("Aziz", "YES", 3),
    ]
    assert owner.get(f"{BASE}{card['id']}/").json()["rsvp_summary"] == {"yes": 1, "no": 1, "maybe": 0, "guests": 3}

    owner.post(f"{BASE}{card['id']}/unpublish/")
    assert anon.get(f"/t/{card['slug']}/").status_code == 404


@pytest.mark.django_db
def test_cards_are_private_per_owner(plain_user, make_user, client_for):
    mine = make_card(client_for(plain_user))
    other = client_for(make_user(Role.USER))
    assert other.get(BASE).json() == []
    detail = f"{BASE}{mine['id']}/"
    assert other.get(detail).status_code == 404
    assert other.patch(detail, {"groom_name": "X"}, format="json").status_code == 404
    assert other.post(f"{detail}publish/").status_code == 404
    assert other.post(f"{detail}unpublish/").status_code == 404
    assert other.get(f"{detail}rsvps/").status_code == 404
    assert other.delete(detail).status_code == 404
    assert InvitationCard.objects.filter(pk=mine["id"], groom_name="Jasur").exists()

    owner = client_for(plain_user)
    assert [c["id"] for c in owner.get(BASE).json()] == [mine["id"]]
    assert owner.delete(detail).status_code == 204
    assert not InvitationCard.objects.filter(pk=mine["id"]).exists()


@pytest.mark.django_db
def test_only_client_users_have_cards(studio_user, client_for, anon):
    assert client_for(studio_user).get(BASE).status_code == 403
    assert anon.get(BASE).status_code == 401


@pytest.mark.django_db
def test_names_follow_the_event_type(plain_user, client_for):
    client = client_for(plain_user)
    res = client.post(BASE, {**WEDDING, "bride_name": ""}, format="json")
    assert res.status_code == 400 and "bride_name" in res.json()["error"]["details"]

    res = client.post(BASE, {**WEDDING, "event_type": "BIRTHDAY", "celebrant_name": ""}, format="json")
    assert res.status_code == 400 and "celebrant_name" in res.json()["error"]["details"]

    card = make_card(client, event_type="BIRTHDAY", celebrant_name="Laylo", groom_name="", bride_name="")
    assert card["display_names"] == "Laylo" and card["slug"].startswith("laylo-")

    # a later edit is validated against the stored values
    res = client.patch(f"{BASE}{card['id']}/", {"event_type": "WEDDING"}, format="json")
    assert res.status_code == 400


@pytest.mark.django_db
def test_input_is_checked(plain_user, client_for):
    client = client_for(plain_user)
    res = client.post(BASE, {**WEDDING, "map_url": "http://maps.example.com/x"}, format="json")
    assert res.status_code == 400 and "map_url" in res.json()["error"]["details"]
    assert client.post(BASE, {**WEDDING, "design": "nope"}, format="json").status_code == 400
    designs = client.get(f"{BASE}designs/").json()
    assert {d["code"] for d in designs} == {"uzbek", "luxury_gold", "royal", "floral", "islamic", "minimal"}


@pytest.mark.django_db
def test_card_limit_per_user(plain_user, client_for, monkeypatch):
    monkeypatch.setattr("apps.invitation_cards.services.MAX_CARDS_PER_USER", 2)
    client = client_for(plain_user)
    make_card(client)
    make_card(client)
    assert client.post(BASE, WEDDING, format="json").status_code == 400


@pytest.mark.django_db
def test_cover_image_is_reencoded_and_removable(plain_user, client_for, anon):
    client = client_for(plain_user)
    res = client.post(BASE, {**WEDDING, "cover_image": image_file("c.png")}, format="multipart")
    assert res.status_code == 201, res.content
    card = res.json()
    assert card["cover_url"].endswith(".webp")
    client.post(f"{BASE}{card['id']}/publish/")
    html = anon.get(f"/t/{card['slug']}/").content.decode()
    assert 'property="og:image"' in html and ".webp" in html

    res = client.patch(f"{BASE}{card['id']}/", {"remove_cover": True}, format="json")
    assert res.status_code == 200 and res.json()["cover_url"] is None


@pytest.mark.django_db
def test_rsvp_guards(plain_user, client_for, anon, monkeypatch):
    client = client_for(plain_user)
    card = make_card(client)
    client.post(f"{BASE}{card['id']}/publish/")
    url = rsvp_url(card["slug"])

    assert anon.post(url, {"guest_name": "A", "attendance": "YES"}, format="json").status_code == 400  # too short
    bot = anon.post(url, {"guest_name": "Bot", "attendance": "YES", "website": "spam"}, format="json")
    assert bot.status_code == 400
    assert (
        anon.post(url, {"guest_name": "Ali", "attendance": "YES", "guests_count": 50}, format="json").status_code == 400
    )

    monkeypatch.setattr(card_models, "MAX_RSVPS_PER_CARD", 1)
    monkeypatch.setattr("apps.invitation_cards.services.MAX_RSVPS_PER_CARD", 1)
    assert anon.post(url, {"guest_name": "Ali", "attendance": "YES"}, format="json").status_code == 201
    assert anon.post(url, {"guest_name": "Vali", "attendance": "YES"}, format="json").status_code == 403

    client.patch(f"{BASE}{card['id']}/", {"rsvp_enabled": False}, format="json")
    assert anon.post(url, {"guest_name": "Soli", "attendance": "YES"}, format="json").status_code == 403
    assert anon.post(rsvp_url("yoq-slug"), {"guest_name": "Ali", "attendance": "YES"}, format="json").status_code == 404


@pytest.mark.django_db
def test_page_escapes_user_text(plain_user, client_for, anon):
    client = client_for(plain_user)
    card = make_card(client, groom_name="<script>alert(1)</script>", message="</script><img src=x onerror=1>")
    client.post(f"{BASE}{card['id']}/publish/")
    html = anon.get(f"/t/{card['slug']}/").content.decode()
    assert "<script>alert(1)</script>" not in html
    assert "<img src=x" not in html
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in html


@pytest.mark.django_db
def test_wrong_preview_token_is_404(plain_user, client_for, anon):
    card = make_card(client_for(plain_user))
    assert anon.get(f"/t/{card['slug']}/?k=wrong").status_code == 404
    assert InvitationCard.objects.get(pk=card["id"]).status == CardStatus.DRAFT
