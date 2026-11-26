"""Synthesizes the interface sound effects listed in events.json (no third-party samples)."""
import json
import sys
import wave
from pathlib import Path
import numpy as np

SR = 48000
ROOT = Path(__file__).resolve().parent
rng = np.random.default_rng(20)


def times(d):
    return np.arange(int(SR * d)) / SR


def env(n, attack=0.004, decay=0.15):
    t = np.arange(n) / SR
    return np.minimum(1, t / attack) * np.exp(-t / decay)


def tone(freq, d, decay=0.15, attack=0.003):
    t = times(d)
    f = np.broadcast_to(freq, t.shape)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * env(len(t), attack, decay)


def band_noise(d, centre, width=1.0):
    """Noise through a band-pass whose centre frequency (octave width) moves over time."""
    n, size, hop = int(SR * d), 1024, 256
    centre = np.broadcast_to(centre, (n,))
    noise = rng.standard_normal(n + size)
    out = np.zeros(n + size)
    window = np.hanning(size)
    freqs = np.fft.rfftfreq(size, 1 / SR)
    for i in range(0, n, hop):
        spectrum = np.fft.rfft(noise[i:i + size] * window)
        gain = np.exp(-0.5 * (np.log2(np.maximum(freqs, 20) / centre[i]) / (width / 2)) ** 2)
        out[i:i + size] += np.fft.irfft(spectrum * gain) * window
    out = out[:n]
    return out / (np.abs(out).max() + 1e-9)


def add(a, b, at=0.0):
    start = int(at * SR)
    if len(a) < start + len(b):
        a = np.pad(a, (0, start + len(b) - len(a)))
    a[start:start + len(b)] += b
    return a


def sweep(d, f0, f1, f2, peak=0.55, width=1.4):
    k = times(d) / d
    centre = np.where(k < peak, f0 * (f1 / f0) ** (k / peak), f1 * (f2 / f1) ** ((k - peak) / (1 - peak)))
    shape = np.where(k < peak, (k / peak) ** 2, (1 - (k - peak) / (1 - peak)) ** 2)
    return band_noise(d, centre, width) * shape


def whoosh():
    return sweep(0.95, 180, 2600, 300) * 0.85


def swoosh():
    return sweep(0.48, 500, 4800, 1200, 0.5, 1.2) * 0.65


def whip():
    return sweep(0.28, 900, 7000, 1500, 0.6) * 0.7


def thud():
    t = times(0.4)
    body = tone(45 + 95 * np.exp(-t / 0.035), 0.4, 0.11)
    return add(body, band_noise(0.05, 1400, 2.5) * env(int(SR * 0.05), 0.001, 0.012) * 0.35)


def impact():
    t = times(1.5)
    sub = tone(34 + 70 * np.exp(-t / 0.07), 1.5, 0.42)
    crack = band_noise(0.5, 2200 * np.exp(-times(0.5) / 0.16) + 150, 2.6) * env(int(SR * 0.5), 0.001, 0.09)
    return add(sub, crack * 0.55)


def pop():
    t = times(0.12)
    return tone(330 + 620 * np.minimum(1, t / 0.045), 0.12, 0.035) * 0.7


def click():
    return add(band_noise(0.035, 3600, 1.2) * env(int(SR * 0.035), 0.0005, 0.006) * 0.7, tone(1900, 0.04, 0.008) * 0.35)


def ding():
    out = np.zeros(1)
    for f, g, d in [(1318.5, 0.42, 0.4), (1975.5, 0.26, 0.3), (2637, 0.12, 0.18)]:
        out = add(out, tone(f, 1.0, d) * g)
    return out


def count():
    out = np.zeros(int(SR * 0.75))
    at, i = 0.0, 0
    while at < 0.68:
        out = add(out, tone(1500 + i * 48, 0.035, 0.007) * 0.45, at)
        at += 0.032 + 0.05 * (at / 0.68) ** 2
        i += 1
    return out


def typing():
    out = np.zeros(int(SR * 0.4))
    for i in range(7):
        key = band_noise(0.03, rng.uniform(2200, 4200), 1.0) * env(int(SR * 0.03), 0.0004, 0.005)
        out = add(out, key * rng.uniform(0.35, 0.6), i * 0.044 + rng.uniform(0, 0.008))
    return out


def sign():
    out = thud() * 0.45
    for f, g in [(523, 0.2), (1187, 0.16), (1871, 0.1), (2933, 0.07)]:
        out = add(out, tone(f, 0.5, 0.1, 0.001) * g)
    return out


def beep():
    out = tone(988, 0.11, 0.3) * 0.4
    out[-480:] *= np.linspace(1, 0, 480)
    return out


def shimmer():
    out = np.zeros(int(SR * 1.2))
    for i in range(22):
        out = add(out, tone(rng.uniform(2600, 7200), 0.3, 0.07) * rng.uniform(0.04, 0.12), i * 0.032 + rng.uniform(0, 0.03))
    return out


def screen_on():
    out = tone(420 + 900 * np.minimum(1, times(0.3) / 0.22), 0.3, 0.09, 0.02) * 0.3
    return add(out, ding() * 0.35, 0.08)


def drop():
    out = impact() * 0.75
    for at, g in [(0.28, 0.4), (0.47, 0.18)]:
        out = add(out, thud() * g, at)
    return add(out, pop() * 0.35)


def riser(d):
    k = times(d) / d
    noise = band_noise(d, 250 * 20 ** k, 1.3) * k ** 2.2
    pitch = np.sin(2 * np.pi * np.cumsum(160 + 900 * k ** 2) / SR) * k ** 3 * 0.25
    out = (noise + pitch) * 0.7
    out[-240:] *= np.linspace(1, 0, 240)
    return out


def lowpass(x, cutoff):
    spectrum = np.fft.rfft(x)
    freqs = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(spectrum / np.sqrt(1 + (freqs / cutoff) ** 4), len(x))


def air():
    """Breathy transition: wide filtered noise with a slow swell."""
    return lowpass(sweep(0.75, 300, 1700, 500, 0.5, 2.2), 3200)


def low_hit():
    t = times(1.1)
    return tone(38 + 40 * np.exp(-t / 0.09), 1.1, 0.3, 0.012)


def soft():
    t = times(0.28)
    return lowpass(tone(55 + 75 * np.exp(-t / 0.03), 0.28, 0.07, 0.006), 900)


def tick():
    return lowpass(band_noise(0.03, 2600, 1.4) * env(int(SR * 0.03), 0.001, 0.005), 5000)


def rise_tone():
    t = times(0.7)
    k = t / 0.7
    pad = sum(np.sin(2 * np.pi * f * t * (1 + 0.02 * k)) / (i + 1) for i, f in enumerate([220, 330, 440]))
    return pad * np.sin(np.pi * k) ** 2 * 0.5 + lowpass(sweep(0.7, 400, 2400, 900, 0.6, 1.8), 3000) * 0.5


# Peak level relative to full scale. Effects sit well under the music.
LEVEL = {"air": 0.075, "sub": 0.2, "soft": 0.14, "tick": 0.045, "rise": 0.05, "riser": 0.07}
MAKE = {"air": air, "sub": low_hit, "soft": soft, "tick": tick, "rise": rise_tone}
LEAD = {"air": 0.04}

def engine():
    """A synthesized sports-car engine: idle blip, revs while the wheel spins, then drives away."""
    d = 1.35
    t = times(d)
    rpm = np.interp(t, [0, 0.2, 0.34, 0.55, 0.82, 1.35], [70, 85, 170, 205, 150, 105])
    phase = 2 * np.pi * np.cumsum(rpm) / SR
    note = sum(np.sin(k * phase + k) / k ** 0.9 for k in range(1, 14))
    growl = 0.65 + 0.35 * np.sin(phase * 0.5) ** 2 + 0.12 * band_noise(d, 90, 2.0)
    exhaust = band_noise(d, 380, 2.4) * 0.5
    sound = np.tanh((note * 0.55 + exhaust) * growl * 1.5)
    shape = np.interp(t, [0, 0.12, 0.3, 0.62, 0.9, 1.35], [0, 0.55, 1.0, 0.95, 0.35, 0])
    return lowpass(sound * shape, 2600)


def tyres():
    """Tyre squeal: a wavering high tone over scrubbing noise."""
    d = 0.55
    t = times(d)
    pitch = 1750 + 130 * np.sin(2 * np.pi * 17 * t) + 260 * t
    tone_part = np.sin(2 * np.pi * np.cumsum(pitch) / SR) + 0.4 * np.sin(2 * np.pi * np.cumsum(pitch * 1.52) / SR)
    scrub = band_noise(d, 2300, 1.1)
    shape = np.interp(t, [0, 0.06, 0.3, 0.55], [0, 1, 0.75, 0])
    return lowpass((tone_part * 0.35 + scrub * 0.8) * shape, 4200)


LEVEL.update({"engine": 0.19, "tyres": 0.065})
MAKE.update({"engine": engine, "tyres": tyres})

data = json.loads((ROOT / "events.json").read_text())
mix = np.zeros((int(SR * data["length"]), 2))
for index, (at, kind, gain, *rest) in enumerate(data["events"]):
    sound = lowpass(riser(rest[0] - at), 4000) if kind == "riser" else MAKE[kind]()
    sound = sound / (np.abs(sound).max() + 1e-9) * LEVEL[kind] * gain
    start = int(SR * max(0, at - LEAD.get(kind, 0)))
    sound = sound[: len(mix) - start]
    pan = 0.22 * (-1) ** index if kind in ("air", "tick") else 0.0
    mix[start:start + len(sound), 0] += sound * (1 - max(0, pan))
    mix[start:start + len(sound), 1] += sound * (1 + min(0, pan))
peak = np.abs(mix).max()
if peak > 0.97:
    mix *= 0.97 / peak
with wave.open(sys.argv[1], "wb") as out:
    out.setnchannels(2)
    out.setsampwidth(2)
    out.setframerate(SR)
    out.writeframes((mix * 32767).astype("<i2").tobytes())
print(f"{len(data['events'])} sound events, peak {min(peak, 0.97):.2f}")
