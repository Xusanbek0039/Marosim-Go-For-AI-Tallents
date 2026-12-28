"""Public catalog thumbnails: /media/_w<width>/<path> (apps.core.thumbnails)."""

import io

import pytest
from django.test import override_settings
from django.urls import clear_url_caches
from PIL import Image


@pytest.fixture
def media(tmp_path, settings):
    settings.MEDIA_ROOT = tmp_path
    (tmp_path / "venues").mkdir()
    Image.new("RGB", (1024, 640), "red").save(tmp_path / "venues" / "cover.webp", "WEBP")
    (tmp_path / "venues" / "notes.txt").write_text("x")
    return tmp_path


@pytest.fixture
def client_media(client):
    import importlib

    import config.urls

    with override_settings(SERVE_MEDIA=True):
        importlib.reload(config.urls)
        clear_url_caches()
        yield client
    importlib.reload(config.urls)
    clear_url_caches()


def body(response) -> bytes:
    return b"".join(response.streaming_content)


@pytest.mark.django_db
def test_thumbnail_is_resized_cached_and_long_lived(media, client_media):
    res = client_media.get("/media/_w480/venues/cover.webp")
    assert res.status_code == 200 and res["Content-Type"] == "image/webp"
    assert "max-age=604800" in res["Cache-Control"]
    assert Image.open(io.BytesIO(body(res))).size == (480, 300)
    assert (media / "_thumbs" / "480" / "venues" / "cover.webp.webp").is_file()
    assert client_media.get("/media/_w480/venues/cover.webp").status_code == 200  # served from the cache


@pytest.mark.django_db
@pytest.mark.parametrize(
    "url",
    [
        "/media/_w500/venues/cover.webp",  # width not allowed
        "/media/_w480/venues/missing.webp",
        "/media/_w480/venues/notes.txt",  # not an image
        "/media/_w480/../settings.py",
        "/media/_w480/_thumbs/480/venues/cover.webp.webp",  # no thumbnails of thumbnails
    ],
)
def test_thumbnail_refuses_everything_else(media, client_media, url):
    assert client_media.get(url).status_code == 404


@pytest.mark.django_db
def test_small_original_is_not_upscaled(media, client_media):
    Image.new("RGB", (200, 100), "blue").save(media / "venues" / "small.png", "PNG")
    res = client_media.get("/media/_w720/venues/small.png")
    assert Image.open(io.BytesIO(body(res))).size == (200, 100)


@pytest.mark.django_db
def test_original_catalog_image_is_long_lived_but_other_uploads_are_not(media, client_media):
    (media / "avatars").mkdir()
    Image.new("RGB", (50, 50), "red").save(media / "avatars" / "me.webp", "WEBP")
    assert client_media.get("/media/venues/cover.webp")["Cache-Control"] == "public, max-age=604800"
    assert not client_media.get("/media/avatars/me.webp").has_header("Cache-Control")
    assert client_media.get("/media/venues/missing.webp").status_code == 404
