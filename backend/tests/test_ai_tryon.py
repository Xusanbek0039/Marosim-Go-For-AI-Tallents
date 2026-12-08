"""AI virtual try-on (Decart lucy-vton): sessions, client tokens, cost limits, references, saved looks.

Decart's HTTP layer is replaced by ``FakeDecart`` using the response shapes verified against the live
API (200 {"apiKey","expiresAt"}, 401 {"error": ...}). No test talks to Decart; the live check is
``tools/smoke-ai-tryon.mjs`` / docs (needs a real DECART_API_KEY).
"""

import io
import logging
from datetime import timedelta
from pathlib import Path

import pytest
import requests
from django.conf import settings as dj_settings
from django.core.files.base import ContentFile
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from PIL import Image, ImageDraw

from apps.accounts.models import Role
from apps.virtual_tryon import decart
from apps.virtual_tryon.models import (
    AiTryOnSession,
    ApprovalStatus,
    Garment,
    GarmentCategory,
    GarmentOrder,
    SavedLook,
)
from tests.conftest import subscribe

BASE = "/api/v1/virtual-tryon"
PERMANENT_KEY = "dk_permanent_secret_never_leaves_server_123"


class FakeResponse:
    def __init__(self, status_code, payload):
        self.status_code, self._payload = status_code, payload

    def json(self):
        if isinstance(self._payload, Exception):
            raise self._payload
        return self._payload


class FakeDecart:
    def __init__(self):
        self.calls = []
        self.response = FakeResponse(200, {"apiKey": "ek_short_lived_token", "expiresAt": "2026-11-25T10:00:00Z"})
        self.raise_exc = None

    def post(self, url, json=None, headers=None, timeout=None):
        self.calls.append({"url": url, "json": json, "headers": headers, "timeout": timeout})
        if self.raise_exc:
            raise self.raise_exc
        return self.response


@pytest.fixture
def fake_decart(monkeypatch):
    fake = FakeDecart()
    monkeypatch.setattr(decart.requests, "post", fake.post)
    return fake


@pytest.fixture
def ai_on(settings):
    settings.AI_TRYON = {**settings.AI_TRYON, "API_KEY": PERMANENT_KEY}
    return settings


@pytest.fixture
def user(make_user):
    return make_user(Role.USER)


def start(client):
    return client.post(f"{BASE}/ai-sessions/", {"consent": True}, format="json")


# ------------------------------------------------------------------ status / sessions
def test_status_reports_not_configured_honestly(user, client_for):
    res = client_for(user).get(f"{BASE}/ai/status/")
    assert res.status_code == 200 and res.data["enabled"] is False
    assert res.data["model"] == "lucy-vton-latest"
    res = start(client_for(user))
    assert res.status_code == 503 and res.data["error"]["code"] == "ai_tryon_not_configured"


def test_session_requires_explicit_consent(ai_on, user, client_for):
    res = client_for(user).post(f"{BASE}/ai-sessions/", {"consent": False}, format="json")
    assert res.status_code == 400 and "consent" in res.data["error"]["details"]
    assert client_for(user).post(f"{BASE}/ai-sessions/", {}, format="json").status_code == 400


@pytest.mark.parametrize("role", [Role.STUDIO, Role.VENUE_OWNER, Role.ADMIN, Role.SUPER_ADMIN])
def test_only_client_users_use_ai_tryon(ai_on, role, make_user, client_for, anon):
    assert start(client_for(make_user(role))).status_code == 403
    assert start(anon).status_code == 401


def test_one_active_session_per_user(ai_on, user, client_for):
    client = client_for(user)
    first = start(client)
    assert first.status_code == 201 and first.data["status"] == "ACTIVE"
    assert first.data["seconds_left"] <= dj_settings.AI_TRYON["MAX_SESSION_SECONDS"]
    second = start(client)
    assert second.status_code == 409 and second.data["error"]["code"] == "ai_session_already_active"
    assert str(client.get(f"{BASE}/ai/status/").data["active_session"]) == first.data["id"]
    client.post(f"{BASE}/ai-sessions/{first.data['id']}/finish/", {"reason": "USER"}, format="json")
    assert start(client).status_code == 201


def test_daily_session_and_time_budgets(ai_on, user, client_for):
    ai_on.AI_TRYON = {**ai_on.AI_TRYON, "DAILY_SESSIONS_PER_USER": 2, "DAILY_SECONDS_PER_USER": 100}
    client = client_for(user)
    s1 = start(client).data
    assert (
        timezone.datetime.fromisoformat(s1["expires_at"]) - timezone.datetime.fromisoformat(s1["started_at"])
    ).total_seconds() <= 100  # cut to the daily budget
    AiTryOnSession.objects.filter(pk=s1["id"]).update(
        started_at=timezone.now() - timedelta(seconds=95), expires_at=timezone.now() - timedelta(seconds=1)
    )
    res = start(client)
    assert res.status_code == 429 and res.data["error"]["code"] == "ai_daily_time_limit"
    ai_on.AI_TRYON = {**ai_on.AI_TRYON, "DAILY_SECONDS_PER_USER": 10_000}
    assert start(client).status_code == 201
    active = client.get(f"{BASE}/ai/status/").data["active_session"]
    client.post(f"{BASE}/ai-sessions/{active}/finish/", {}, format="json")
    res = start(client)
    assert res.status_code == 429 and res.data["error"]["code"] == "ai_daily_session_limit"


def test_global_daily_budget(ai_on, make_user, client_for):
    ai_on.AI_TRYON = {**ai_on.AI_TRYON, "GLOBAL_DAILY_SECONDS": 5}
    res = start(client_for(make_user(Role.USER)))
    assert res.status_code == 429 and res.data["error"]["code"] == "ai_daily_time_limit"


# ------------------------------------------------------------------ client tokens
def test_token_is_short_lived_and_scoped(ai_on, user, client_for, fake_decart):
    ai_on.AI_TRYON = {**ai_on.AI_TRYON, "ALLOWED_ORIGINS": ["https://userlogin.marosimgo.uz"]}
    client = client_for(user)
    session = start(client).data
    res = client.post(f"{BASE}/ai-sessions/{session['id']}/token/")
    assert res.status_code == 200
    assert res.data["api_key"] == "ek_short_lived_token" and res.data["model"] == "lucy-vton-latest"
    assert PERMANENT_KEY not in res.content.decode()

    (call,) = fake_decart.calls
    assert call["url"] == "https://api.decart.ai/v1/client/tokens"
    assert call["headers"] == {"x-api-key": PERMANENT_KEY}
    body = call["json"]
    assert body["allowedModels"] == ["lucy-vton-latest"]
    assert body["allowedOrigins"] == ["https://userlogin.marosimgo.uz"]
    assert 1 <= body["expiresIn"] <= 3600
    assert 10 <= body["constraints"]["realtime"]["maxSessionDuration"] <= session["seconds_left"] + 1
    assert AiTryOnSession.objects.get(pk=session["id"]).token_count == 1


def test_token_only_for_own_active_unexpired_session(ai_on, user, make_user, client_for, fake_decart):
    session = start(client_for(user)).data
    assert client_for(make_user(Role.USER)).post(f"{BASE}/ai-sessions/{session['id']}/token/").status_code == 404

    AiTryOnSession.objects.filter(pk=session["id"]).update(expires_at=timezone.now() - timedelta(seconds=1))
    res = client_for(user).post(f"{BASE}/ai-sessions/{session['id']}/token/")
    assert res.status_code == 410 and res.data["error"]["code"] == "ai_session_ended"
    assert AiTryOnSession.objects.get(pk=session["id"]).status == "EXPIRED"
    assert fake_decart.calls == []


def test_reconnect_token_limit(ai_on, user, client_for, fake_decart):
    ai_on.AI_TRYON = {**ai_on.AI_TRYON, "MAX_TOKENS_PER_SESSION": 2}
    client = client_for(user)
    sid = start(client).data["id"]
    assert [client.post(f"{BASE}/ai-sessions/{sid}/token/").status_code for _ in range(3)] == [200, 200, 429]


@pytest.mark.parametrize(
    "response,exc,code,http",
    [
        (FakeResponse(401, {"error": "Invalid or expired API key"}), None, "provider_auth_failed", 503),
        (FakeResponse(429, {"error": "slow down"}), None, "provider_rate_limited", 503),
        (FakeResponse(500, {"error": "boom"}), None, "provider_unavailable", 503),
        (FakeResponse(200, ValueError("not json")), None, "provider_bad_response", 502),
        (None, requests.Timeout(), "provider_timeout", 504),
        (None, requests.ConnectionError(), "provider_unavailable", 503),
    ],
)
def test_provider_errors_are_mapped_and_never_leak_the_key(
    ai_on, user, client_for, fake_decart, caplog, response, exc, code, http
):
    fake_decart.response, fake_decart.raise_exc = response, exc
    client = client_for(user)
    sid = start(client).data["id"]
    with caplog.at_level(logging.DEBUG):
        res = client.post(f"{BASE}/ai-sessions/{sid}/token/")
    assert res.status_code == http and res.data["error"]["code"] == code
    assert PERMANENT_KEY not in res.content.decode() and PERMANENT_KEY not in caplog.text
    assert AiTryOnSession.objects.get(pk=sid).token_count == 0


def test_client_token_repr_hides_the_token():
    assert "ek_" not in repr(decart.ClientToken(api_key="ek_secret", expires_at="x"))


# ------------------------------------------------------------------ finish / metrics
def test_finish_stores_reason_and_bounded_metrics(ai_on, user, client_for):
    client = client_for(user)
    sid = start(client).data["id"]
    bad = client.post(f"{BASE}/ai-sessions/{sid}/finish/", {"metrics": {"fps": 1000}}, format="json")
    assert bad.status_code == 400
    metrics = {"connect_ms": 1800, "glass_to_glass_ms": 240, "fps": 22.5, "interruptions": 1, "garments_tried": 3}
    res = client.post(f"{BASE}/ai-sessions/{sid}/finish/", {"reason": "PAGE_HIDDEN", "metrics": metrics}, format="json")
    assert res.status_code == 200 and res.data["status"] == "FINISHED" and res.data["end_reason"] == "PAGE_HIDDEN"
    assert AiTryOnSession.objects.get(pk=sid).metrics == metrics
    assert client.post(f"{BASE}/ai-sessions/{sid}/token/").status_code == 410


def test_finish_after_expiry_is_recorded_as_expired(ai_on, user, client_for):
    client = client_for(user)
    sid = start(client).data["id"]
    AiTryOnSession.objects.filter(pk=sid).update(expires_at=timezone.now() - timedelta(seconds=5))
    res = client.post(f"{BASE}/ai-sessions/{sid}/finish/", {"reason": "USER"}, format="json")
    assert res.data["status"] == "EXPIRED" and res.data["end_reason"] == "EXPIRED"


# ------------------------------------------------------------------ catalogue
def reference_png(size=(800, 1000), background=(255, 255, 255), noisy=False) -> bytes:
    img = Image.new("RGB", size, background)
    draw = ImageDraw.Draw(img)
    w, h = size
    draw.rectangle([w * 0.25, h * 0.15, w * 0.75, h * 0.9], fill=(180, 20, 40))
    if noisy:
        import random

        rnd = random.Random(1)
        px = img.load()
        for y in range(h):
            for x in range(w):
                if x < w * 0.2 or x > w * 0.8 or y < h * 0.1 or y > h * 0.95:
                    px[x, y] = (rnd.randrange(256), rnd.randrange(256), rnd.randrange(256))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def make_garment(category_slug="kelinlik-liboslari", ai=True, **extra):
    garment = Garment.objects.create(
        category=GarmentCategory.objects.get(slug=category_slug),
        name=extra.pop("name", "Atlas ko'ylak"),
        approval_status=extra.pop("approval_status", ApprovalStatus.APPROVED),
        is_tryon_enabled=False,
        **extra,
    )
    if ai:
        garment.ai_reference_image.save("ref.jpg", ContentFile(reference_png()), save=True)
    return garment


def test_catalogue_has_men_women_unisex_sections(user, client_for):
    rows = client_for(user).get(f"{BASE}/categories/").data
    audiences = {r["slug"]: r["audience"] for r in rows}
    assert audiences["kelinlik-liboslari"] == "WOMEN" and audiences["kuyovlik-kostyumlari"] == "MEN"
    for slug in ("smokinglar", "chopon", "kechki-liboslar", "atlas-va-adras", "hijob-va-aksessuarlar"):
        assert slug in audiences


def test_garment_list_ai_filter_and_fields(user, client_for):
    ai_garment = make_garment(name="AI")
    make_garment(name="AR only", ai=False)
    make_garment("smokinglar", name="Smoking")
    client = client_for(user)
    rows = client.get(f"{BASE}/garments/?ai=1").data["results"]
    assert {r["name"] for r in rows} == {"AI", "Smoking"}
    row = next(r for r in rows if r["id"] == str(ai_garment.pk))
    assert row["ai_ready"] is True and row["ai_reference_image"].endswith(".jpg")
    assert row["category"]["audience"] == "WOMEN"
    men = client.get(f"{BASE}/garments/?ai=1&audience=MEN").data["results"]
    assert [r["name"] for r in men] == ["Smoking"]


# ------------------------------------------------------------------ admin: reference images
def upload_ref(client, garment, content, name="ref.png", prompt=None):
    data = {"image": SimpleUploadedFile(name, content, "image/png")}
    if prompt is not None:
        data["prompt"] = prompt
    return client.post(f"/api/v1/admin/virtual-tryon/garments/{garment.pk}/ai-reference/", data, format="multipart")


def test_admin_uploads_valid_reference_and_prompt(super_admin, client_for):
    garment = make_garment(ai=False)
    res = upload_ref(
        client_for(super_admin),
        garment,
        reference_png(),
        prompt="  Substitute the current outfit  with a red atlas dress ",
    )
    assert res.status_code == 200, res.data
    assert (
        res.data["ai_ready"] is True and res.data["ai_prompt"] == "Substitute the current outfit with a red atlas dress"
    )
    garment.refresh_from_db()
    assert garment.approval_status == ApprovalStatus.PENDING  # an approved garment goes back to review
    with Image.open(garment.ai_reference_image) as stored:
        assert stored.format == "JPEG" and max(stored.size) <= 2048


@pytest.mark.parametrize(
    "content,needle",
    [
        (reference_png(size=(400, 400)), "512"),
        (reference_png(size=(600, 2000)), "nisbat"),
        (reference_png(noisy=True), "Fon"),
        (b"not an image at all", None),
    ],
)
def test_admin_reference_validation(super_admin, client_for, content, needle):
    res = upload_ref(client_for(super_admin), make_garment(ai=False), content)
    assert res.status_code == 400
    if needle:
        assert needle in str(res.data["error"]["details"])


def test_large_reference_is_downscaled(super_admin, client_for):
    garment = make_garment(ai=False)
    assert upload_ref(client_for(super_admin), garment, reference_png(size=(3000, 3000))).status_code == 200
    garment.refresh_from_db()
    with Image.open(garment.ai_reference_image) as stored:
        assert stored.size == (2048, 2048)


def test_reference_upload_permissions(make_user, client_for):
    garment = make_garment(ai=False)
    admin_without = make_user(Role.ADMIN, admin_permissions=["tryon.view"])
    assert upload_ref(client_for(admin_without), garment, reference_png()).status_code == 403
    assert upload_ref(client_for(make_user(Role.USER)), garment, reference_png()).status_code == 403
    admin_with = make_user(Role.ADMIN, admin_permissions=["tryon.view", "tryon.update"])
    assert upload_ref(client_for(admin_with), garment, reference_png()).status_code == 200


def test_ai_only_garment_can_be_approved_and_reference_deleted(super_admin, client_for):
    garment = make_garment(ai=False, approval_status=ApprovalStatus.DRAFT)
    Garment.objects.filter(pk=garment.pk).update(is_tryon_enabled=True)
    client = client_for(super_admin)
    upload_ref(client, garment, reference_png())
    garment.cover_image.save("c.jpg", ContentFile(reference_png()), save=True)
    assert client.post(f"/api/v1/admin/virtual-tryon/garments/{garment.pk}/approve/").status_code == 200
    res = client.delete(f"/api/v1/admin/virtual-tryon/garments/{garment.pk}/ai-reference/")
    assert res.status_code == 200 and res.data["ai_ready"] is False


# ------------------------------------------------------------------ saved looks
def look_upload(client, **extra):
    data = {"image": SimpleUploadedFile("frame.png", reference_png(size=(640, 960)), "image/png"), **extra}
    return client.post(f"{BASE}/looks/", data, format="multipart")


def test_saved_looks_are_private_files(ai_on, user, make_user, client_for):
    client = client_for(user)
    garment = make_garment()
    sid = start(client).data["id"]
    res = look_upload(client, garment=str(garment.pk), session=sid)
    assert res.status_code == 201 and res.data["garment"]["name"] == garment.name
    look = SavedLook.objects.get(pk=res.data["id"])
    stored = Path(look.image.path)
    assert stored.is_relative_to(Path(dj_settings.PRIVATE_MEDIA_ROOT))
    assert not stored.is_relative_to(Path(dj_settings.MEDIA_ROOT)) or Path(
        dj_settings.PRIVATE_MEDIA_ROOT
    ).is_relative_to(Path(dj_settings.MEDIA_ROOT))
    assert "/media/" not in res.data["image"]

    image = client.get(res.data["image"])
    assert image.status_code == 200 and "no-store" in image["Cache-Control"]
    assert b"".join(image.streaming_content)[:4] == b"RIFF"  # re-encoded WEBP, EXIF stripped

    stranger = client_for(make_user(Role.USER))
    assert stranger.get(res.data["image"]).status_code == 404
    assert stranger.get(f"{BASE}/looks/").data["results"] == []
    assert stranger.delete(f"{BASE}/looks/{look.pk}/").status_code == 404

    assert [r["id"] for r in client.get(f"{BASE}/looks/").data["results"]] == [str(look.pk)]
    assert client.delete(f"{BASE}/looks/{look.pk}/").status_code == 204
    assert client.get(f"{BASE}/looks/").data["results"] == []
    assert client.get(res.data["image"]).status_code == 404
    # Kept intact for the admin panel even after the user removes it from their own gallery
    look.refresh_from_db()
    assert look.hidden_by_user is True and stored.exists()


def test_saved_look_limit_and_validation(ai_on, user, client_for):
    ai_on.AI_TRYON = {**ai_on.AI_TRYON, "MAX_SAVED_LOOKS_PER_USER": 1}
    client = client_for(user)
    assert look_upload(client).status_code == 201
    assert look_upload(client).status_code == 400
    bad = client.post(
        f"{BASE}/looks/", {"image": SimpleUploadedFile("x.png", b"nope", "image/png")}, format="multipart"
    )
    assert bad.status_code == 400


# ------------------------------------------------------------------ admin usage dashboard
def test_admin_usage_dashboard(ai_on, user, super_admin, make_user, client_for):
    client = client_for(user)
    sid = start(client).data["id"]
    client.post(f"{BASE}/ai-sessions/{sid}/finish/", {"metrics": {"fps": 20, "connect_ms": 1500}}, format="json")
    res = client_for(super_admin).get("/api/v1/admin/virtual-tryon/ai-usage/?days=1")
    assert res.status_code == 200
    assert res.data["sessions"] == 1 and res.data["users"] == 1 and res.data["end_reasons"] == {"USER": 1}
    assert res.data["measured"]["fps_avg"] == 20 and res.data["estimated_cost_usd"] >= 0
    assert client_for(make_user(Role.USER)).get("/api/v1/admin/virtual-tryon/ai-usage/").status_code == 403
    assert (
        client_for(make_user(Role.ADMIN, admin_permissions=[])).get("/api/v1/admin/virtual-tryon/ai-usage/").status_code
        == 403
    )


# ------------------------------------------------------------------ OpenAI snapshot try-on
def test_openai_snapshot_status_and_render(settings, monkeypatch, user, client_for):
    import base64

    import requests

    settings.AI_TRYON = {**settings.AI_TRYON, "API_KEY": "", "OPENAI_MODEL": "gpt-image-1.5"}
    settings.AI_PLANNER = {**settings.AI_PLANNER, "OPENAI_API_KEY": "sk-test-tryon"}
    client = client_for(user)

    status_res = client.get(f"{BASE}/ai/status/")
    assert status_res.status_code == 200
    assert status_res.data["enabled"] is True
    assert status_res.data["mode"] == "snapshot"
    assert status_res.data["model"] == "gpt-image-1.5"

    garment = make_garment(name="AI Test Dress")
    out_b64 = base64.b64encode(reference_png(size=(512, 512))).decode("ascii")
    captured = {}

    class FakeRes:
        status_code = 200

        def json(self):
            return {"data": [{"b64_json": out_b64}]}

    def fake_post(url, headers=None, files=None, data=None, timeout=None):
        captured["url"] = url
        captured["data"] = data
        captured["files"] = [name for name, _ in files]
        return FakeRes()

    monkeypatch.setattr(requests, "post", fake_post)
    res = client.post(
        f"{BASE}/ai/render/",
        {
            "garment": str(garment.pk),
            "photo": SimpleUploadedFile("cam.png", reference_png(size=(600, 800)), "image/png"),
        },
        format="multipart",
    )
    assert res.status_code == 200, res.data
    assert res.data["image"].startswith("data:image/jpeg;base64,")
    assert res.data["model"] == "gpt-image-1.5"
    assert res.data["garment"] == str(garment.pk)
    assert res.data["look_id"]
    assert captured["url"].endswith("/images/edits")
    assert captured["files"] == ["image[]", "image[]"]
    assert captured["data"]["input_fidelity"] == "high"

    # Admin can see the tried-on look, fetch its image, and list categories
    from apps.virtual_tryon.models import SavedLook

    look = SavedLook.objects.get(pk=res.data["look_id"])
    assert look.user_id == user.pk and look.garment_id == garment.pk


def test_admin_tryon_looks_and_categories(super_admin, user, client_for, monkeypatch):
    from apps.virtual_tryon import drive_sync

    garment = make_garment(name="Admin Visible Suit")
    look = SavedLook.objects.create(user=user, garment=garment, width=600, height=800)
    look.image.save("worn.jpg", ContentFile(reference_png(size=(600, 800))), save=True)

    sa = client_for(super_admin)
    cats = sa.get("/api/v1/admin/virtual-tryon/categories/")
    assert cats.status_code == 200 and len(cats.data) >= 3

    looks = sa.get("/api/v1/admin/virtual-tryon/looks/")
    assert looks.status_code == 200 and looks.data["count"] == 1
    row = looks.data["results"][0]
    assert row["garment"]["name"] == "Admin Visible Suit"
    assert row["user"]["id"] == str(user.pk)

    img_res = sa.get(row["image"])
    assert img_res.status_code == 200

    def fake_upload(obj):
        obj.drive_file_id = "drv_123"
        obj.drive_web_url = "https://drive.google.com/file/d/drv_123/view"
        obj.save(update_fields=["drive_file_id", "drive_web_url"])
        return True

    monkeypatch.setattr(drive_sync, "upload_look_to_drive", fake_upload)
    synced = sa.post(f"/api/v1/admin/virtual-tryon/looks/{look.pk}/sync-drive/")
    assert synced.status_code == 200 and synced.data["drive_file_id"] == "drv_123"
    assert synced.data["drive_web_url"].endswith("/drv_123/view")

    # Regular USER cannot access admin try-on looks or categories
    assert client_for(user).get("/api/v1/admin/virtual-tryon/looks/").status_code == 403
    assert client_for(user).get("/api/v1/admin/virtual-tryon/categories/").status_code == 403


def test_download_watermark_free_vs_premium_and_orders(super_admin, user, client_for, monkeypatch):
    from apps.virtual_tryon import watermark

    garment = make_garment(name="Buyable Suit", price=4500000, sizes=["46", "48", "50"], brand="MarosimGo")
    look = SavedLook.objects.create(user=user, garment=garment, width=600, height=800)
    look.image.save("worn.jpg", ContentFile(reference_png(size=(600, 800))), save=True)

    u_client = client_for(user)
    # Non-premium download gets watermarked JPEG
    monkeypatch.setattr(watermark, "is_premium_user", lambda u: False)
    dl_free = u_client.get(f"{BASE}/looks/{look.pk}/download/")
    assert dl_free.status_code == 200
    assert dl_free["X-MarosimGo-Watermarked"] == "true"
    assert "attachment" in dl_free["Content-Disposition"]
    assert len(dl_free.content) > 100

    # Premium download gets clean image
    monkeypatch.setattr(watermark, "is_premium_user", lambda u: True)
    dl_prem = u_client.get(f"{BASE}/looks/{look.pk}/download/")
    assert dl_prem.status_code == 200
    assert dl_prem["X-MarosimGo-Watermarked"] == "false"

    # User places a garment order
    order_res = u_client.post(
        f"{BASE}/orders/",
        {
            "garment": str(garment.pk),
            "look": str(look.pk),
            "size": "48",
            "color": "Qora",
            "quantity": 2,
            "customer_name": "Jasur Aliyev",
            "customer_phone": "+998901112233",
            "delivery_type": "DELIVERY",
            "delivery_address": "Toshkent, Chilonzor 5",
            "payment_method": "CARD",
            "notes": "Bo'yim 180 sm",
        },
        format="json",
    )
    assert order_res.status_code == 201, order_res.data
    assert order_res.data["size"] == "48" and order_res.data["quantity"] == 2
    assert float(order_res.data["total_price"]) == 9000000.0
    order_id = order_res.data["id"]

    # Admin sees order and updates status
    sa = client_for(super_admin)
    admin_orders = sa.get("/api/v1/admin/virtual-tryon/orders/")
    assert admin_orders.status_code == 200 and admin_orders.data["count"] == 1
    assert admin_orders.data["results"][0]["customer_name"] == "Jasur Aliyev"
    assert admin_orders.data["results"][0]["look_image"]

    upd = sa.patch(f"/api/v1/admin/virtual-tryon/orders/{order_id}/", {"status": "CONFIRMED"}, format="json")
    assert upd.status_code == 200 and upd.data["status"] == "CONFIRMED"
    assert u_client.get("/api/v1/admin/virtual-tryon/orders/").status_code == 403


def test_look_files_and_garment_orders_are_own(user, make_user, client_for):
    """Another account gets 404 on someone's look files and orders, and cannot order with their look."""
    garment = make_garment(name="Own Suit", price=1000000, sizes=["48"])
    look = SavedLook.objects.create(user=user, garment=garment, width=600, height=800)
    look.image.save("own.jpg", ContentFile(reference_png(size=(600, 800))), save=True)
    owner = client_for(user)
    order = owner.post(
        f"{BASE}/orders/",
        {
            "garment": str(garment.pk),
            "look": str(look.pk),
            "size": "48",
            "quantity": 1,
            "customer_name": "Egasi",
            "customer_phone": "+998901112233",
            "delivery_type": "PICKUP",
            "payment_method": "CASH",
        },
        format="json",
    )
    assert order.status_code == 201, order.data
    assert owner.get(f"{BASE}/looks/{look.pk}/download/").status_code == 200
    assert [o["id"] for o in owner.get(f"{BASE}/orders/").data["results"]] == [order.data["id"]]

    stranger = client_for(make_user(Role.USER))
    assert stranger.get(f"{BASE}/looks/{look.pk}/download/").status_code == 404
    assert stranger.get(f"{BASE}/looks/{look.pk}/video/").status_code == 404
    assert stranger.get(f"{BASE}/orders/").data["results"] == []
    assert stranger.get(f"{BASE}/orders/{order.data['id']}/").status_code == 404
    theirs = stranger.post(
        f"{BASE}/orders/",
        {
            "garment": str(garment.pk),
            "look": str(look.pk),
            "size": "48",
            "quantity": 1,
            "customer_name": "Begona",
            "customer_phone": "+998901112244",
            "delivery_type": "PICKUP",
            "payment_method": "CASH",
        },
        format="json",
    )
    # someone else's look is never attached to the order
    assert theirs.status_code in (201, 400, 404)
    if theirs.status_code == 201:
        assert GarmentOrder.objects.get(pk=theirs.data["id"]).look_id is None


def test_video_tryon_preserves_motion_sequence(settings, monkeypatch, user, client_for):
    subscribe(user)  # AI video is Premium only
    import shutil
    import subprocess
    import tempfile

    from apps.virtual_tryon import openai_tryon

    if not shutil.which("ffmpeg"):
        pytest.skip("ffmpeg not installed")

    settings.AI_TRYON = {**settings.AI_TRYON, "API_KEY": "", "OPENAI_MODEL": "gpt-image-1.5"}
    settings.AI_PLANNER = {**settings.AI_PLANNER, "OPENAI_API_KEY": "sk-test-video"}
    garment = make_garment(name="Motion Test Suit")

    # Echo each input frame with a colored garment rectangle so motion across frames is preserved
    call_count = 0

    def fake_render(*, photo_bytes, garment, garment_bytes=None, quality=None):
        nonlocal call_count
        call_count += 1
        img = Image.open(io.BytesIO(photo_bytes)).convert("RGB")
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=90)
        return openai_tryon.TryOnRenderResult(
            image_bytes=buf.getvalue(),
            content_type="image/jpeg",
            width=img.width,
            height=img.height,
            model="gpt-image-1.5",
            latency_ms=50,
        )

    monkeypatch.setattr(openai_tryon, "render_tryon", fake_render)

    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp) / "motion.webm"
        # 4-second synthetic moving test video
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-f",
                "lavfi",
                "-i",
                "testsrc=duration=4:size=320x240:rate=12",
                "-c:v",
                "libvpx",
                str(src),
            ],
            check=True,
            capture_output=True,
        )
        upload = SimpleUploadedFile("motion.webm", src.read_bytes(), content_type="video/webm")

    client = client_for(user)
    res = client.post(
        f"{BASE}/ai/render-video/",
        {"garment": str(garment.pk), "video": upload},
        format="multipart",
    )
    assert res.status_code == 200, res.data
    assert res.data["frames"] == 8
    assert call_count == 8
    assert res.data["video_url"].endswith("/video/")

    vid_res = client.get(res.data["video_url"])
    assert vid_res.status_code == 200 and vid_res["Content-Type"] == "video/mp4"
    mp4_bytes = b"".join(vid_res.streaming_content)
    assert len(mp4_bytes) > 1000

    dl_res = client.get(res.data["download_url"])
    assert dl_res.status_code == 200 and "attachment" in dl_res["Content-Disposition"]


def test_video_tryon_replicate_kling_omni(settings, monkeypatch, user, client_for):
    subscribe(user)  # AI video is Premium only
    import shutil
    import subprocess
    import tempfile

    import requests

    if not shutil.which("ffmpeg"):
        pytest.skip("ffmpeg not installed")

    settings.AI_TRYON = {
        **settings.AI_TRYON,
        "REPLICATE_API_TOKEN": "r8_test_token",
        "REPLICATE_VIDEO_MODEL": "kwaivgi/kling-v3-omni-video",
        "REPLICATE_VIDEO_MODE": "standard",
    }
    garment = make_garment(name="Kling Video Suit")

    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp) / "clip.webm"
        out_sample = Path(tmp) / "sample_out.mp4"
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-f",
                "lavfi",
                "-i",
                "testsrc=duration=3:size=320x240:rate=12",
                "-c:v",
                "libvpx",
                str(src),
            ],
            check=True,
            capture_output=True,
        )
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-f",
                "lavfi",
                "-i",
                "color=c=navy:s=720x960:d=3",
                "-c:v",
                "libx264",
                "-pix_fmt",
                "yuv420p",
                str(out_sample),
            ],
            check=True,
            capture_output=True,
        )
        src_bytes = src.read_bytes()
        out_mp4_bytes = out_sample.read_bytes()

    captured = {}

    class FakeRes:
        def __init__(self, status_code=200, data=None, content=b""):
            self.status_code = status_code
            self._data = data or {}
            self.content = content
            self.text = str(data or "")

        def json(self):
            return self._data

    def fake_post(url, headers=None, files=None, json=None, timeout=None):
        if url.endswith("/files"):
            fname = files["content"][0]
            return FakeRes(201, {"urls": {"get": f"https://api.replicate.com/v1/files/{fname}"}})
        captured["pred_url"] = url
        captured["input"] = json["input"]
        return FakeRes(
            201,
            {
                "id": "pred_1",
                "status": "processing",
                "urls": {"get": "https://api.replicate.com/v1/predictions/pred_1"},
            },
        )

    def fake_get(url, headers=None, timeout=None):
        if "predictions/pred_1" in url:
            return FakeRes(200, {"id": "pred_1", "status": "succeeded", "output": "https://replicate.delivery/out.mp4"})
        return FakeRes(200, content=out_mp4_bytes)

    monkeypatch.setattr(requests, "post", fake_post)
    monkeypatch.setattr(requests, "get", fake_get)

    client = client_for(user)
    res = client.post(
        f"{BASE}/ai/render-video/",
        {"garment": str(garment.pk), "video": SimpleUploadedFile("clip.webm", src_bytes, content_type="video/webm")},
        format="multipart",
    )
    assert res.status_code == 200, res.data
    assert res.data["model"] == "kwaivgi/kling-v3-omni-video"
    assert captured["input"]["video_reference_type"] == "base"
    assert captured["input"]["reference_video"].endswith("input_720p.mp4")
    assert len(captured["input"]["reference_images"]) == 1
    assert client.get(res.data["video_url"]).status_code == 200


def test_video_tryon_falls_back_to_openai_when_replicate_has_no_credits(settings, monkeypatch, user, client_for):
    subscribe(user)  # AI video is Premium only
    import shutil
    import subprocess
    import tempfile

    import requests

    from apps.virtual_tryon import openai_tryon

    if not shutil.which("ffmpeg"):
        pytest.skip("ffmpeg not installed")

    settings.AI_TRYON = {
        **settings.AI_TRYON,
        "REPLICATE_API_TOKEN": "r8_no_credit_token",
        "OPENAI_MODEL": "gpt-image-1.5",
    }
    settings.AI_PLANNER = {**settings.AI_PLANNER, "OPENAI_API_KEY": "sk-test-fallback"}
    garment = make_garment(name="Fallback Video Suit")

    class FakeRes:
        def __init__(self, status_code=200, data=None):
            self.status_code = status_code
            self._data = data or {}
            self.text = str(data or "")

        def json(self):
            return self._data

    def fake_post(url, headers=None, files=None, json=None, timeout=None):
        if url.endswith("/files"):
            fname = files["content"][0]
            return FakeRes(201, {"urls": {"get": f"https://api.replicate.com/v1/files/{fname}"}})
        return FakeRes(402, {"title": "Insufficient credit", "status": 402})

    def fake_render(*, photo_bytes, garment, garment_bytes=None, quality=None):
        img = Image.open(io.BytesIO(photo_bytes)).convert("RGB")
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=90)
        return openai_tryon.TryOnRenderResult(
            image_bytes=buf.getvalue(),
            content_type="image/jpeg",
            width=img.width,
            height=img.height,
            model="gpt-image-1.5",
            latency_ms=40,
        )

    monkeypatch.setattr(requests, "post", fake_post)
    monkeypatch.setattr(openai_tryon, "render_tryon", fake_render)

    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp) / "clip.webm"
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-f",
                "lavfi",
                "-i",
                "testsrc=duration=3:size=320x240:rate=12",
                "-c:v",
                "libvpx",
                str(src),
            ],
            check=True,
            capture_output=True,
        )
        src_bytes = src.read_bytes()

    client = client_for(user)
    res = client.post(
        f"{BASE}/ai/render-video/",
        {"garment": str(garment.pk), "video": SimpleUploadedFile("clip.webm", src_bytes, content_type="video/webm")},
        format="multipart",
    )
    assert res.status_code == 200, res.data
    assert res.data["model"] == "gpt-image-1.5"
    assert res.data["frames"] == 8
    assert client.get(res.data["video_url"]).status_code == 200


def test_fal_photo_and_video_tryon_and_admin_video_gallery(settings, monkeypatch, user, make_user, client_for):
    subscribe(user)  # AI video is Premium only
    import shutil
    import subprocess
    import tempfile

    import requests

    if not shutil.which("ffmpeg"):
        pytest.skip("ffmpeg not installed")

    settings.AI_TRYON = {
        **settings.AI_TRYON,
        "FAL_KEY": "fal_test_secret_key",
        "FAL_PHOTO_MODEL": "fal-ai/fashn/tryon/v1.6",
        "FAL_VIDEO_MODEL": "fal-ai/kling-video/o3/standard/video-to-video/edit",
        "FAL_VIDEO_PIPELINE": "kling",
    }
    garment = make_garment(name="Fal Atlas Dress")

    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp) / "clip.webm"
        out_sample = Path(tmp) / "fal_out.mp4"
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-f",
                "lavfi",
                "-i",
                "testsrc=duration=3:size=320x240:rate=12",
                "-c:v",
                "libvpx",
                str(src),
            ],
            check=True,
            capture_output=True,
        )
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-f",
                "lavfi",
                "-i",
                "color=c=maroon:s=720x960:d=3",
                "-c:v",
                "libx264",
                "-pix_fmt",
                "yuv420p",
                str(out_sample),
            ],
            check=True,
            capture_output=True,
        )
        src_bytes = src.read_bytes()
        out_mp4_bytes = out_sample.read_bytes()

    out_png_bytes = reference_png(size=(512, 640))
    captured = {"photo_input": None, "video_input": None}

    class FakeRes:
        def __init__(self, status_code=200, data=None, content=b""):
            self.status_code = status_code
            self._data = data or {}
            self.content = content
            self.text = str(data or "")

        def json(self):
            return self._data

        def raise_for_status(self):
            if self.status_code >= 400:
                raise requests.HTTPError(f"HTTP {self.status_code}")

    def fake_post(url, headers=None, json=None, timeout=None):
        if "storage/upload/initiate" in url:
            fname = json["file_name"]
            return FakeRes(
                200,
                {
                    "upload_url": f"https://v3b.fal.media/upload/{fname}",
                    "file_url": f"https://v3b.fal.media/files/{fname}",
                },
            )
        if "fashn/tryon" in url:
            captured["photo_input"] = json
            return FakeRes(
                200,
                {
                    "request_id": "req_photo_1",
                    "status": "COMPLETED",
                    "status_url": "https://queue.fal.run/photo/status",
                    "response_url": "https://queue.fal.run/photo/result",
                },
            )
        if "kling-video" in url:
            captured["video_input"] = json
            fal_state["video_submits"] += 1
            return FakeRes(
                200,
                {
                    "request_id": "req_video_1",
                    "status": "IN_QUEUE",
                    "status_url": "https://queue.fal.run/video/status",
                    "response_url": "https://queue.fal.run/video/result",
                },
            )
        raise AssertionError(f"Unexpected POST {url}")

    def fake_put(url, data=None, headers=None, timeout=None):
        return FakeRes(200)

    fal_state = {"video_status": "IN_PROGRESS", "video_submits": 0, "video_downloads_fail": 1}

    def fake_get(url, headers=None, timeout=None):
        if url == "https://queue.fal.run/video/status":
            return FakeRes(200, {"status": fal_state["video_status"]})
        if url == "https://queue.fal.run/photo/result":
            return FakeRes(200, {"images": [{"url": "https://v3b.fal.media/out_photo.jpg"}]})
        if url == "https://v3b.fal.media/out_photo.jpg":
            return FakeRes(200, content=out_png_bytes)
        if url == "https://queue.fal.run/video/result":
            return FakeRes(200, {"video": {"url": "https://v3b.fal.media/out_video.mp4"}})
        if url == "https://v3b.fal.media/out_video.mp4":
            if fal_state["video_downloads_fail"]:
                fal_state["video_downloads_fail"] -= 1
                return FakeRes(503)
            return FakeRes(200, content=out_mp4_bytes)
        raise AssertionError(f"Unexpected GET {url}")

    monkeypatch.setattr(requests, "post", fake_post)
    monkeypatch.setattr(requests, "put", fake_put)
    monkeypatch.setattr(requests, "get", fake_get)

    client = client_for(user)
    # 1. Status reports fal.ai snapshot mode
    st = client.get(f"{BASE}/ai/status/")
    assert st.status_code == 200 and st.data["enabled"] is True and st.data["mode"] == "snapshot"
    assert st.data["model"] == "fal-ai/fashn/tryon/v1.6"

    # 2. Photo try-on via fal.ai FASHN
    photo_res = client.post(
        f"{BASE}/ai/render/",
        {"garment": str(garment.pk), "photo": SimpleUploadedFile("me.png", out_png_bytes, content_type="image/png")},
        format="multipart",
    )
    assert photo_res.status_code == 200, photo_res.data
    assert photo_res.data["model"] == "fal-ai/fashn/tryon/v1.6"
    assert captured["photo_input"]["model_image"].endswith("person.png")
    assert captured["photo_input"]["garment_image"].endswith("garment.png")

    # 3. Video try-on via fal.ai Kling O3 runs as a background job: submit answers 202 at once
    start_res = client.post(
        f"{BASE}/ai/render-video/",
        {"garment": str(garment.pk), "video": SimpleUploadedFile("clip.webm", src_bytes, content_type="video/webm")},
        format="multipart",
    )
    assert start_res.status_code == 202, start_res.data
    assert start_res.data["status"] == "PENDING"
    assert "@Image1" in captured["video_input"]["prompt"]
    assert captured["video_input"]["video_url"].endswith("input_720p.mp4")
    job_url = f"{BASE}/ai/render-video/{start_res.data['job_id']}/"

    # still rendering on fal
    assert client.get(job_url).data["status"] == "PENDING"
    # fal finished, but the first MP4 download fails: the paid render is kept and retried
    fal_state["video_status"] = "COMPLETED"
    assert client.get(job_url).data["status"] == "PENDING"
    vid_res = client.get(job_url)
    assert vid_res.status_code == 200 and vid_res.data["status"] == "DONE", vid_res.data
    assert vid_res.data["model"] == "fal-ai/kling-video/o3/standard/video-to-video/edit"
    assert vid_res.data["video_url"].endswith("/video/")
    # polling again returns the same look, and fal was billed exactly once
    again = client.get(job_url)
    assert again.data["look_id"] == vid_res.data["look_id"]
    assert fal_state["video_submits"] == 1
    # another user cannot see the job
    assert client_for(make_user(Role.USER)).get(job_url).status_code == 404

    # 4. User saved looks includes video URL
    user_looks = client.get(f"{BASE}/looks/").data["results"]
    video_look = next(r for r in user_looks if r["id"] == vid_res.data["look_id"])
    assert video_look["video"].endswith("/video/")

    # 5. Admin panel gallery exposes both photo and video + streams MP4
    sa = client_for(make_user(Role.SUPER_ADMIN))
    admin_looks = sa.get("/api/v1/admin/virtual-tryon/looks/").data["results"]
    admin_vid = next(r for r in admin_looks if r["id"] == vid_res.data["look_id"])
    assert admin_vid["video"] and admin_vid["video"].endswith("/video/")
    stream_res = sa.get(admin_vid["video"])
    assert stream_res.status_code == 200 and stream_res["Content-Type"] == "video/mp4"
    assert stream_res["Accept-Ranges"] == "bytes"
    assert len(b"".join(stream_res.streaming_content)) > 1000
    range_res = client.get(video_look["video"], HTTP_RANGE="bytes=0-1023")
    assert range_res.status_code == 206 and range_res["Content-Range"].startswith("bytes 0-1023/")
    assert len(b"".join(range_res.streaming_content)) == 1024


def test_fast_video_pipeline_shows_the_photo_first_then_the_video(settings, monkeypatch, user, client_for):
    """FASHN photo (shown at once) → LTX video: about a minute instead of Kling's 5–12."""
    import shutil
    import subprocess
    import tempfile

    if not shutil.which("ffmpeg"):
        pytest.skip("ffmpeg not installed")
    settings.AI_TRYON = {**settings.AI_TRYON, "FAL_KEY": "fal_test", "API_KEY": "", "FAL_VIDEO_PIPELINE": "fast"}
    subscribe(user)
    garment = make_garment(name="Oq libos")
    with tempfile.TemporaryDirectory() as tmp:
        src, out = Path(tmp) / "clip.webm", Path(tmp) / "out.mp4"
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-f",
                "lavfi",
                "-i",
                "testsrc=duration=2:size=320x240:rate=12",
                "-c:v",
                "libvpx",
                str(src),
            ],
            check=True,
            capture_output=True,
        )
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-f",
                "lavfi",
                "-i",
                "color=c=white:s=720x960:d=2",
                "-c:v",
                "libx264",
                "-pix_fmt",
                "yuv420p",
                str(out),
            ],
            check=True,
            capture_output=True,
        )
        clip, mp4 = src.read_bytes(), out.read_bytes()

    state = {"photo": "IN_PROGRESS", "video": "IN_QUEUE", "submitted": []}

    class Res:
        def __init__(self, code=200, data=None, content=b""):
            self.status_code, self._data, self.content, self.text = code, data or {}, content, ""

        def json(self):
            return self._data

    def post(url, headers=None, json=None, timeout=None):
        if "storage/upload/initiate" in url:
            return Res(200, {"upload_url": "https://up/x", "file_url": f"https://files/{json['file_name']}"})
        kind = "video" if "ltx" in url else "photo"
        state["submitted"].append((kind, json))
        return Res(
            200,
            {
                "request_id": f"req_{kind}",
                "status": "IN_QUEUE",
                "status_url": f"https://q/{kind}/status",
                "response_url": f"https://q/{kind}/result",
            },
        )

    def get(url, headers=None, timeout=None):
        return {
            "https://q/photo/status": lambda: Res(200, {"status": state["photo"]}),
            "https://q/video/status": lambda: Res(200, {"status": state["video"]}),
            "https://q/photo/result": lambda: Res(200, {"images": [{"url": "https://cdn/photo.png"}]}),
            "https://cdn/photo.png": lambda: Res(200, content=reference_png(size=(300, 400))),
            "https://q/video/result": lambda: Res(200, {"video": {"url": "https://cdn/video.mp4"}}),
            "https://cdn/video.mp4": lambda: Res(200, content=mp4),
        }[url]()

    monkeypatch.setattr(requests, "post", post)
    monkeypatch.setattr(requests, "put", lambda *a, **k: Res(200))
    monkeypatch.setattr(requests, "get", get)

    client = client_for(user)
    start = client.post(
        f"{BASE}/ai/render-video/",
        {"garment": str(garment.pk), "video": SimpleUploadedFile("c.webm", clip, content_type="video/webm")},
        format="multipart",
    )
    assert start.status_code == 202 and start.data["stage"] == "PHOTO"
    photo_req = state["submitted"][0][1]
    assert photo_req["image_urls"][0].endswith("frame.jpg")  # one frame of the clip + the garment photo
    assert "bow tie" in photo_req["prompt"]  # small accessories must be kept (user report)
    url = f"{BASE}/ai/render-video/{start.data['job_id']}/"

    assert "preview_url" not in client.get(url).data
    state["photo"] = "COMPLETED"
    preview = client.get(url).data
    assert preview["status"] == "PENDING" and preview["stage"] == "VIDEO" and preview["preview_url"].endswith("/image/")
    assert client.get(preview["preview_url"]).status_code == 200  # the dressed photo is viewable right away
    assert state["submitted"][1][1]["image_url"] == "https://cdn/photo.png"

    state["video"] = "COMPLETED"
    done = client.get(url).data
    assert done["status"] == "DONE" and done["look_id"] == preview["look_id"]  # same look, video added
    assert client.get(done["video_url"]).status_code == 200
    assert len(state["submitted"]) == 2  # each stage submitted exactly once
    # without an OpenAI key the video still gets a natural default movement
    assert "turns" in state["submitted"][1][1]["prompt"]


def test_admin_can_delete_saved_look_and_files(user, make_user, super_admin, client_for):
    garment = make_garment()
    look = SavedLook.objects.create(user=user, garment=garment, width=640, height=960)
    look.image.save("look.jpg", ContentFile(reference_png(size=(640, 960))), save=False)
    look.video.save("look.mp4", ContentFile(b"\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom"), save=False)
    look.save()
    image_path = Path(look.image.path)
    video_path = Path(look.video.path)
    assert image_path.exists() and video_path.exists()

    url = f"/api/v1/admin/virtual-tryon/looks/{look.pk}/"
    assert client_for(user).delete(url).status_code == 403
    admin_view_only = make_user(Role.ADMIN, admin_permissions=["tryon.view"])
    assert client_for(admin_view_only).delete(url).status_code == 403

    admin_del = make_user(Role.ADMIN, admin_permissions=["tryon.view", "tryon.delete"])
    assert client_for(admin_del).delete(url).status_code == 204
    assert not SavedLook.objects.filter(pk=look.pk).exists()
    assert not image_path.exists()
    assert not video_path.exists()
    assert client_for(super_admin).delete(url).status_code == 404


def test_motion_caption_puts_the_users_real_movement_into_the_video_prompt(settings, monkeypatch, tmp_path):
    import shutil
    import subprocess

    from apps.virtual_tryon import motion_caption

    if not shutil.which("ffmpeg"):
        pytest.skip("ffmpeg not installed")
    settings.AI_PLANNER = {**settings.AI_PLANNER, "OPENAI_API_KEY": "sk-test"}
    clip = tmp_path / "c.mp4"
    subprocess.run(
        ["ffmpeg", "-y", "-f", "lavfi", "-i", "testsrc=duration=4:size=320x240:rate=12", str(clip)],
        check=True,
        capture_output=True,
    )
    sent = {}

    class Res:
        status_code = 200

        def json(self):
            return {"choices": [{"message": {"content": "Raises the right hand above the head, then lowers it."}}]}

    def post(url, headers=None, json=None, timeout=None):
        sent["images"] = [c for c in json["messages"][0]["content"] if c["type"] == "image_url"]
        return Res()

    monkeypatch.setattr(requests, "post", post)
    assert motion_caption.describe(clip, tmp_path) == "Raises the right hand above the head, then lowers it"
    assert len(sent["images"]) >= 4  # frames across the whole clip

    monkeypatch.setattr(requests, "post", lambda *a, **k: (_ for _ in ()).throw(requests.ConnectionError()))
    assert motion_caption.describe(clip, tmp_path) == motion_caption.DEFAULT_MOTION  # never blocks the try-on


def test_sample_garments_can_be_tried_on_but_not_ordered(user, client_for):
    garment = make_garment(name="AI namuna", price=7200000, sizes=["M"], description="Namuna (AI). Taxminiy narx.")
    res = client_for(user).post(
        f"{BASE}/orders/",
        {
            "garment": str(garment.pk),
            "size": "M",
            "quantity": 1,
            "customer_name": "Mijoz",
            "customer_phone": "+998901112233",
            "delivery_type": "PICKUP",
            "payment_method": "CASH",
        },
        format="json",
    )
    assert res.status_code == 400 and "garment" in res.data["error"]["details"]
    assert not GarmentOrder.objects.exists()


def test_import_ai_garments_only_new_keeps_existing_rows(db, tmp_path):
    import json

    from django.core.management import call_command

    (tmp_path / "a.png").write_bytes(reference_png())
    (tmp_path / "b.png").write_bytes(reference_png())
    rows = [
        {"file": "a.png", "name": "Mavjud", "category": "kelinlik-liboslari", "price": 100},
        {"file": "b.png", "name": "Yangi", "category": "kelinlik-liboslari", "price": 200},
    ]
    (tmp_path / "manifest.json").write_text(json.dumps(rows), encoding="utf-8")
    kept = make_garment(name="Mavjud", price=999)
    kept.soft_delete()  # staff removed it: a deploy must not bring it back

    call_command("import_ai_garments", str(tmp_path), "--approve", "--only-new", stdout=io.StringIO())

    kept.refresh_from_db()
    assert kept.price == 999 and kept.deleted_at is not None
    new = Garment.objects.get(name="Yangi")
    assert new.price == 200 and new.approval_status == ApprovalStatus.APPROVED and new.ai_reference_image


def test_import_ai_garments_retires_rows_marked_retired(db, tmp_path):
    import json

    from django.core.management import call_command

    rows = [{"name": "Eski", "category": "kelinlik-liboslari", "retired": True}]
    (tmp_path / "manifest.json").write_text(json.dumps(rows), encoding="utf-8")
    old = make_garment(name="Eski")
    other = make_garment(name="Boshqa")

    out = io.StringIO()
    call_command("import_ai_garments", str(tmp_path), "--approve", "--only-new", stdout=out)
    call_command("import_ai_garments", str(tmp_path), "--approve", "--only-new", stdout=io.StringIO())  # idempotent

    old.refresh_from_db()
    other.refresh_from_db()
    assert old.deleted_at is not None and not old.is_active
    assert other.deleted_at is None
    assert "1 ta kiyim katalogdan olindi" in out.getvalue()
