"""Safe image upload handling.

Every uploaded image is fully decoded by Pillow, checked for size/format/pixel count
(decompression-bomb protection), stripped of metadata (EXIF/GPS) and re-encoded as WEBP
under a random file name. The original bytes are never stored.
"""

import io
import uuid
import warnings
from pathlib import Path

from django.conf import settings
from django.core.files.base import ContentFile
from PIL import Image, ImageOps, UnidentifiedImageError
from rest_framework.exceptions import ValidationError


#: Leading bytes of the accepted video containers. ISO BMFF (MP4, M4V, MOV) has a box type at offset 4
#: (``ftyp`` normally; old QuickTime files may start with another top-level box); WebM is EBML.
_BMFF_BOXES = {b"ftyp", b"moov", b"mdat", b"wide", b"free", b"skip", b"pnot"}
_EBML_MAGIC = b"\x1a\x45\xdf\xa3"


def video_container(head: bytes) -> str | None:
    """``".webm"`` / ``".mp4"`` from a file's first 12 bytes, else None.

    Check this before ffmpeg / ffprobe opens an upload: they pick the format from the *content*, and a
    playlist (HLS ``#EXTM3U``, ``ffconcat``) named ``clip.mp4`` would make them read other files.
    """
    if head.startswith(_EBML_MAGIC):
        return ".webm"
    return ".mp4" if len(head) >= 8 and head[4:8] in _BMFF_BOXES else None


def save_video_upload(upload, folder: Path) -> Path:
    """Write an uploaded clip to ``folder/input.<ext>``; the extension comes from its content."""
    upload.seek(0)
    suffix = video_container(upload.read(12))
    if suffix is None:
        raise ValidationError("Fayl yaroqli video emas.")
    target = folder / f"input{suffix}"
    upload.seek(0)
    with open(target, "wb") as out:
        for chunk in upload.chunks():
            out.write(chunk)
    return target


def process_image(upload, max_side: int | None = None) -> ContentFile:
    """Validate, strip metadata (EXIF), re-encode as WEBP. ``max_side`` overrides IMAGE_UPLOAD["MAX_SIDE"]."""
    cfg = settings.IMAGE_UPLOAD
    if upload.size > cfg["MAX_BYTES"]:
        raise ValidationError(f"Rasm hajmi {cfg['MAX_BYTES'] // (1024 * 1024)} MB dan oshmasligi kerak.")

    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            upload.seek(0)
            probe = Image.open(upload)
            if probe.format not in cfg["ALLOWED_FORMATS"]:
                raise ValidationError("Faqat JPG, PNG yoki WEBP formatdagi rasm qabul qilinadi.")
            if probe.width * probe.height > cfg["MAX_PIXELS"]:
                raise ValidationError("Rasm o'lchami juda katta.")
            probe.verify()

            upload.seek(0)
            image = Image.open(upload)
            image.load()
    except ValidationError:
        raise
    except (UnidentifiedImageError, Image.DecompressionBombError, Image.DecompressionBombWarning, OSError, SyntaxError):
        raise ValidationError("Fayl yaroqli rasm emas.") from None

    image = ImageOps.exif_transpose(image)
    image = image.convert("RGBA" if image.mode in ("RGBA", "LA", "P") else "RGB")
    side = max_side or cfg["MAX_SIDE"]
    image.thumbnail((side, side))

    buffer = io.BytesIO()
    image.save(buffer, format="WEBP", quality=85, method=4)
    return ContentFile(buffer.getvalue(), name=f"{uuid.uuid4().hex}.webp")
