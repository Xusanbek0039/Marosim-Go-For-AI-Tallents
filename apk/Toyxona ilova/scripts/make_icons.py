"""Generates Android launcher icons and splash images from resources/logo.png."""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
LOGO = ROOT / "resources" / "logo.png"
RES = ROOT / "android" / "app" / "src" / "main" / "res"
BG = (251, 249, 246, 255)  # --background (#FBF9F6)

logo = Image.open(LOGO).convert("RGBA")
bbox = logo.getbbox()
logo = logo.crop(bbox)


def fit(size, scale):
    """Logo centred on a transparent square, occupying `scale` of the side."""
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    target = int(size * scale)
    w, h = logo.size
    r = target / max(w, h)
    im = logo.resize((max(1, int(w * r)), max(1, int(h * r))), Image.LANCZOS)
    canvas.alpha_composite(im, ((size - im.width) // 2, (size - im.height) // 2))
    return canvas


def on_bg(img, round_=False):
    base = Image.new("RGBA", img.size, BG)
    base.alpha_composite(img)
    if round_:
        mask = Image.new("L", img.size, 0)
        from PIL import ImageDraw

        ImageDraw.Draw(mask).ellipse((0, 0, img.width - 1, img.height - 1), fill=255)
        out = Image.new("RGBA", img.size, (0, 0, 0, 0))
        out.paste(base, (0, 0), mask)
        return out
    return base


DENS = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
for name, k in DENS.items():
    d = RES / f"mipmap-{name}"
    d.mkdir(parents=True, exist_ok=True)
    legacy = int(48 * k)
    on_bg(fit(legacy, 0.78)).save(d / "ic_launcher.png")
    on_bg(fit(legacy, 0.66), round_=True).save(d / "ic_launcher_round.png")
    # adaptive foreground: 108dp canvas, safe zone 66dp
    fit(int(108 * k), 0.56).save(d / "ic_launcher_foreground.png")

# adaptive background colour
(RES / "values" / "ic_launcher_background.xml").write_text(
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#FBF9F6</color>\n</resources>\n',
    encoding="utf-8",
)

# splash images (Capacitor launch theme uses @drawable/splash)
for folder in RES.glob("drawable*"):
    splash = folder / "splash.png"
    if splash.exists():
        w, h = Image.open(splash).size
        side = min(w, h)
        canvas = Image.new("RGBA", (w, h), BG)
        mark = fit(int(side * 0.42), 1.0)
        canvas.alpha_composite(mark, ((w - mark.width) // 2, (h - mark.height) // 2))
        canvas.convert("RGB").save(splash)

print("icons + splash generated")
