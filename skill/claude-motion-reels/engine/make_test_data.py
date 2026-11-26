"""Рисует учебные картинки и синтезирует тестовый трек, чтобы проверить установку. Запуск: python make_test_data.py"""
import wave
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "assets" / "source"
SRC.mkdir(parents=True, exist_ok=True)
if any(SRC.iterdir()):
    raise SystemExit("Папка assets/source не пустая: тестовые данные не перезаписывают ваши файлы.")


def text(draw, xy, value, size, fill="white", anchor="mm"):
    draw.text(xy, value, font=ImageFont.load_default(size=size), fill=fill, anchor=anchor)


def person(size):
    image = Image.new("RGB", (size, size), (238, 236, 235))
    d = ImageDraw.Draw(image)
    d.ellipse((size * .3, size * .18, size * .7, size * .62), fill=(120, 98, 92))
    d.rounded_rectangle((size * .18, size * .66, size * .82, size * 1.2), size * .2, fill=(70, 62, 66))
    return image


shot = Image.new("RGB", (1179, 2556), (12, 15, 20))
d = ImageDraw.Draw(shot)
text(d, (590, 250), "demo_account", 70)
face = person(258)
mask = Image.new("L", face.size, 0)
ImageDraw.Draw(mask).ellipse((0, 0, 257, 257), fill=255)
shot.paste(face, (48, 405), mask)
for x, number, label in [(470, "12", "posts"), (700, "345", "followers"), (970, "67", "following")]:
    text(d, (x, 510), number, 62); text(d, (x, 580), label, 44)
text(d, (48, 800), "Demo profile • test data", 46, anchor="lm")
d.rounded_rectangle((48, 1076, 1131, 1244), 36, fill=(40, 45, 54))
for x0, label in [(48, "Edit profile"), (597, "Share profile")]:
    d.rounded_rectangle((x0, 1271, x0 + 534, 1366), 28, fill=(40, 45, 54)); text(d, (x0 + 267, 1318), label, 42)
for i, colour in enumerate([(196, 16, 47), (232, 165, 32), (60, 96, 160), (70, 130, 90), (130, 70, 150), (90, 90, 100)]):
    x, y = (i % 3) * 394, 1538 + (i // 3) * 524
    d.rectangle((x, y, x + 391, y + 520), fill=colour); text(d, (x + 195, y + 260), f"VIDEO {i + 1}", 56)
shot.save(SRC / "screenshot.png")
person(1024).save(SRC / "avatar.png")

for name, size, value, px in [("logo_short", (900, 900), "LOGO", 270), ("wordmark", (1400, 330), "YOUR BRAND", 170)]:
    image = Image.new("RGBA", size, (0, 0, 0, 0))
    text(ImageDraw.Draw(image), (size[0] / 2, size[1] / 2), value, px)
    image.save(SRC / f"{name}.png")

cake = Image.new("RGBA", (800, 580), (0, 0, 0, 0))
d = ImageDraw.Draw(cake)
d.ellipse((20, 150, 780, 560), fill=(214, 158, 70, 255)); d.ellipse((20, 30, 780, 440), fill=(190, 112, 28, 255))
d.ellipse((120, 90, 680, 380), fill=(232, 178, 90, 255))
cake.save(SRC / "pancake.png")
wheel = Image.new("RGBA", (900, 900), (0, 0, 0, 0))
d = ImageDraw.Draw(wheel)
d.ellipse((0, 0, 899, 899), fill=(28, 28, 30, 255)); d.ellipse((150, 150, 749, 749), fill=(190, 192, 196, 255))
for a in np.linspace(0, 2 * np.pi, 5, endpoint=False):
    d.line((450, 450, 450 + 270 * np.cos(a), 450 + 270 * np.sin(a)), fill=(90, 92, 98, 255), width=60)
wheel.save(SRC / "wheel.png")

# A simple 120 BPM beat of 21 seconds.
sr = 48000
t = np.arange(int(sr * 21)) / sr
beat = (t % 0.5)
kick = np.sin(2 * np.pi * (50 + 90 * np.exp(-beat / 0.03)) * beat) * np.exp(-beat / 0.12)
chord = sum(np.sin(2 * np.pi * f * t) for f in (220, 261.6, 329.6)) / 14
audio = np.clip((kick * 0.6 + chord) * 0.8, -1, 1)
with wave.open(str(ROOT / "assets" / "song.wav"), "wb") as out:
    out.setnchannels(1); out.setsampwidth(2); out.setframerate(sr)
    out.writeframes((audio * 32767).astype("<i2").tobytes())
print("Тестовые данные созданы в assets/")
