"""Resized copies of public catalog images: ``GET /media/_w<width>/<path>``.

Cards in the mobile app and the user cabinet show a venue cover at ~400 CSS px, yet the originals are up to 1024 px
(120-220 KB). On a slow mobile link those time out; a 480 px copy is a quarter of the bytes.

* Only files under ``MEDIA_ROOT`` (already public through ``/media/``) — never ``PRIVATE_MEDIA_ROOT``.
* Only a fixed set of widths, so the cache cannot be filled with arbitrary sizes.
* Generated once, written next to the cache root (``MEDIA_ROOT/_thumbs/<w>/…``) and regenerated when
  the original is newer. Answers with a week of cache so Cloudflare keeps it at the edge.
* If the original is not an image or cannot be read, it answers 404 and the app falls back to the original.
"""

import io
import logging
import os
from pathlib import Path

from django.conf import settings
from django.core.exceptions import SuspiciousFileOperation
from django.http import FileResponse, Http404
from django.utils._os import safe_join
from django.views.decorators.http import require_safe
from django.views.static import serve
from PIL import Image, ImageOps, UnidentifiedImageError

logger = logging.getLogger("apps.core")

WIDTHS = (320, 480, 720)
IMAGE_SUFFIXES = {".webp", ".jpg", ".jpeg", ".png"}
CACHE_DIR = "_thumbs"
MAX_AGE = 7 * 24 * 3600
QUALITY = 80
#: Public catalog folders. Uploads get a new random name, so a changed photo is a new URL.
CATALOG_DIRS = ("venues/", "studios/", "services/", "tryon/")


def _source(path: str) -> Path:
    if path.startswith(f"{CACHE_DIR}/") or Path(path).suffix.lower() not in IMAGE_SUFFIXES:
        raise Http404
    try:
        source = Path(safe_join(settings.MEDIA_ROOT, path))
    except SuspiciousFileOperation:  # ../ outside MEDIA_ROOT
        raise Http404 from None
    if not source.is_file():
        raise Http404
    return source


def _render(source: Path, target: Path, width: int) -> None:
    try:
        with Image.open(source) as image:
            image = ImageOps.exif_transpose(image)
            image = image.convert("RGBA" if image.mode in ("RGBA", "LA", "P") else "RGB")
            if image.width > width:
                image.thumbnail((width, width * 4), Image.LANCZOS)
            buffer = io.BytesIO()
            image.save(buffer, format="WEBP", quality=QUALITY, method=4)
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        logger.warning("thumbnail_failed", extra={"path": str(source), "error": type(exc).__name__})
        raise Http404 from None
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_suffix(f".{os.getpid()}.tmp")
    tmp.write_bytes(buffer.getvalue())
    os.replace(tmp, target)  # atomic: a parallel request never reads half a file


@require_safe
def media_thumbnail(request, width: str, path: str):
    width = int(width)
    if width not in WIDTHS:
        raise Http404
    source = _source(path)
    target = Path(settings.MEDIA_ROOT) / CACHE_DIR / str(width) / f"{path}.webp"
    if not target.is_file() or target.stat().st_mtime < source.stat().st_mtime:
        _render(source, target, width)
    response = FileResponse(target.open("rb"), content_type="image/webp")
    response["Cache-Control"] = f"public, max-age={MAX_AGE}"
    return response


def media_file(request, path: str):
    """The original file. Catalog images may be cached for a week; other uploads keep the default."""
    response = serve(request, path, document_root=settings.MEDIA_ROOT)
    if path.startswith(CATALOG_DIRS) and Path(path).suffix.lower() in IMAGE_SUFFIXES:
        response["Cache-Control"] = f"public, max-age={MAX_AGE}"
    return response
