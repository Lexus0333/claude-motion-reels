"""Готовит картинки из assets/source/ для анимации. Запуск: python prep.py"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent
SRC, OUT = ROOT / "assets" / "source", ROOT / "assets"


def source(name):
    for ext in (".png", ".jpg", ".jpeg", ".webp", ".PNG", ".JPG"):
        if (SRC / (name + ext)).exists():
            return Image.open(SRC / (name + ext))
    return None


def trim(image, pad=0):
    box = image.getchannel("A").point(lambda v: 255 if v > 128 else 0).getbbox()
    return image.crop((box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad))


def logo(name):
    """A logo on black loses the black; a transparent logo is kept as it is."""
    image = source(name).convert("RGBA")
    rgba = np.array(image)
    if rgba[..., 3].min() == 255:
        rgba[..., 3] = (np.clip((rgba[..., :3].max(axis=2).astype(float) - 10) / 28, 0, 1) * 255).astype(np.uint8)
    return trim(Image.fromarray(rgba), 12)


for required in ("screenshot", "avatar", "logo_short", "wordmark"):
    if source(required) is None:
        raise SystemExit(f"Нет файла assets/source/{required}.png (или .jpg)")

logo("logo_short").save(OUT / "logo_short.png")
logo("wordmark").save(OUT / "wordmark.png")
source("avatar").convert("RGB").save(OUT / "avatar.png")

# The screenshot is brought to the size the layout is measured on; the status bar is painted over.
shot = source("screenshot").convert("RGB").resize((1179, 2556), Image.LANCZOS)
ImageDraw.Draw(shot).rectangle((0, 0, shot.width, 168), fill=shot.getpixel((20, 200)))
shot.save(OUT / "screen.png")

# Optional objects of the 'kitchen' style: transparent PNG files.
for extra in ("pancake", "wheel"):
    if source(extra) is not None:
        image = source(extra).convert("RGBA")
        if image.getchannel("A").getextrema()[0] == 255:
            print(f"Внимание: у {extra} нет прозрачного фона, вырежьте его заранее.")
        trim(image).save(OUT / f"{extra}.png")
print("Картинки готовы:", ", ".join(sorted(p.name for p in OUT.glob("*.png"))))
