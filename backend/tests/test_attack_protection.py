"""Regressions from the 2026-12-17 security audit: image bombs, playlists sent as videos, lockout abuse, https."""

import io
import json
import os
import subprocess
import sys

import pytest
from django.conf import settings
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from rest_framework.exceptions import ValidationError
from rest_framework.test import APIClient

from apps.accounts import lockout
from apps.core.uploads import save_video_upload
from apps.studios import reels
from apps.virtual_tryon import openai_tryon

from .conftest import PASSWORD, image_file

LOGIN = "/api/v1/auth/login/"
HLS = b"#EXTM3U\n#EXT-X-TARGETDURATION:2\n#EXTINF:2,\n/data/private-media/x.mp4\n#EXT-X-ENDLIST\n"
CONCAT = b"ffconcat version 1.0\nfile private.mp4\n"


def png(side: int) -> SimpleUploadedFile:
    buffer = io.BytesIO()
    Image.new("1", (side, side)).save(buffer, "PNG")
    return SimpleUploadedFile("photo.png", buffer.getvalue(), "image/png")


# ------------------------------------------------------------------ image bomb
@pytest.mark.parametrize("side", [8000, 13000, 20000])
def test_photo_bomb_is_refused_before_decoding(monkeypatch, side):
    def decoded(*args, **kwargs):
        raise AssertionError("the image was decoded")

    upload = png(side)
    monkeypatch.setattr(openai_tryon.ImageOps, "exif_transpose", decoded)
    with pytest.raises(ValidationError):
        openai_tryon.prepare_user_photo(upload)


def test_normal_photo_still_works():
    with Image.open(io.BytesIO(openai_tryon.prepare_user_photo(png(3000)))) as out:
        assert max(out.size) == openai_tryon.MAX_SIDE


# ------------------------------------------------------- playlists sent as video
@pytest.mark.parametrize("name", ["clip.mp4", "clip.m3u8", "clip.webm"])
@pytest.mark.parametrize("content", [HLS, CONCAT])
def test_playlist_never_reaches_ffmpeg(tmp_path, name, content):
    with pytest.raises(ValidationError):
        save_video_upload(SimpleUploadedFile(name, content), tmp_path)
    assert list(tmp_path.iterdir()) == []


def test_video_extension_comes_from_the_content(tmp_path):
    webm = b"\x1a\x45\xdf\xa3" + b"\x00" * 64
    path = save_video_upload(SimpleUploadedFile("clip.m3u8", webm), tmp_path)
    assert path.name == "input.webm" and path.read_bytes() == webm


def test_reel_playlist_is_refused_before_ffprobe(monkeypatch):
    monkeypatch.setattr(reels, "_probe", lambda path: pytest.fail("ffprobe opened the file"))
    with pytest.raises(ValidationError):
        reels.prepare(SimpleUploadedFile("a.mp4", HLS, "video/mp4"), image_file("p.png", size=(360, 640)))


# --------------------------------------------------------------------- lockout
def sign_in(user, password, ip):
    client = APIClient(HTTP_X_CLIENT="mobile", REMOTE_ADDR=ip)
    return client.post(LOGIN, {"phone_number": user.phone_number, "password": password}, format="json")


def test_stranger_cannot_lock_the_owner_out(plain_user):
    for _ in range(settings.LOGIN_LOCKOUT["MAX_FAILURES"]):
        assert sign_in(plain_user, "wrong-password", "203.0.113.5").status_code == 401
    assert sign_in(plain_user, PASSWORD, "203.0.113.5").status_code == 429  # the attacker's network
    assert sign_in(plain_user, PASSWORD, "198.51.100.9").status_code == 200  # the owner's


def test_guessing_from_many_addresses_is_still_stopped(plain_user):
    total = settings.LOGIN_LOCKOUT["MAX_FAILURES_GLOBAL"]
    for i in range(total):
        assert sign_in(plain_user, "wrong-password", f"203.0.113.{i + 1}").status_code == 401
    assert sign_in(plain_user, PASSWORD, "198.51.100.9").status_code == 429


def test_one_ipv6_subscriber_counts_as_one_network():
    for i in range(settings.LOGIN_LOCKOUT["MAX_FAILURES"]):
        lockout.register_failure("+998901112233", f"2001:db8:1:2::{i + 1}")
    assert lockout.is_locked("+998901112233", "2001:db8:1:2:ffff::1")
    assert not lockout.is_locked("+998901112233", "2001:db8:1:3::1")


# ----------------------------------------------------------------------- https
def production_settings(**env) -> dict:
    """The https settings a fresh production process computes (settings are read once per process)."""
    code = (
        "import json; from config import settings as s; print(json.dumps("
        "[s.SECURE_SSL_REDIRECT, s.SECURE_HSTS_SECONDS, s.SECURE_REDIRECT_EXEMPT]))"
    )
    base = {
        **os.environ,
        "DJANGO_DEBUG": "false",
        "SECURE_SSL_REDIRECT": "",
        "SECURE_HSTS_SECONDS": "",
        "PROXY_SSL_HEADER": "",
        "USE_X_FORWARDED_PROTO": "false",
    }
    for name in ("SECURE_SSL_REDIRECT", "SECURE_HSTS_SECONDS"):
        base.pop(name)
    base.update(env)
    out = subprocess.run([sys.executable, "-c", code], env=base, cwd=settings.BASE_DIR, capture_output=True, text=True)
    assert out.returncode == 0, out.stderr
    redirect, hsts, exempt = json.loads(out.stdout.strip().splitlines()[-1])
    return {"redirect": redirect, "hsts": hsts, "exempt": exempt}


@pytest.mark.skipif((settings.BASE_DIR / ".env").exists(), reason="a local .env may set these variables itself")
def test_https_is_on_by_default_behind_a_known_proxy():
    behind = production_settings(PROXY_SSL_HEADER='HTTP_CF_VISITOR={"scheme":"https"}')
    assert behind["redirect"] is True and behind["hsts"] > 0
    unknown = production_settings()  # no proxy header: a redirect would loop
    assert unknown["redirect"] is False and unknown["hsts"] == 0


def test_http_is_redirected_but_the_health_check_is_not(settings, db):
    settings.SECURE_SSL_REDIRECT = True
    settings.SECURE_HSTS_SECONDS = 60
    settings.SECURE_PROXY_SSL_HEADER = ("HTTP_CF_VISITOR", '{"scheme":"https"}')
    http, https = APIClient(), APIClient(HTTP_CF_VISITOR='{"scheme":"https"}')
    res = http.get("/api/v1/venues/")
    assert res.status_code == 301 and res["Location"].startswith("https://")
    assert http.get("/api/v1/health/ready/").status_code == 200
    res = https.get("/api/v1/venues/")
    assert res.status_code == 200 and res["Strict-Transport-Security"].startswith("max-age=60")
