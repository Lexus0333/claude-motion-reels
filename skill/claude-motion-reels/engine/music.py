"""Extends the song fragment with an echo-out so the film does not stop abruptly."""
import json
import subprocess
from pathlib import Path
import sys
import wave
import numpy as np

SR = 48000
_DATA = json.loads((Path(__file__).resolve().parent / 'events.json').read_text(encoding='utf-8'))
LENGTH = _DATA['length']
# songEnd is the moment the supplied song really goes silent; the echo starts just before it.
FADE_START, SONG_END = _DATA['music']['fadeStart'], _DATA['music']['songEnd']
BEAT = 60 / _DATA['music']['bpm']

source, target = sys.argv[1], sys.argv[2]
raw = subprocess.run(["ffmpeg", "-v", "error", "-i", source, "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
song = np.frombuffer(raw, np.float32).reshape(-1, 2).astype(float)
n = int(SR * LENGTH)
song = np.pad(song, ((0, max(0, n - len(song))), (0, 0)))[:n]
t = np.arange(n) / SR


def ramp(a, b):
    return np.clip((t - a) / (b - a), 0, 1)


def lowpass(x, cutoff):
    spectrum = np.fft.rfft(x, axis=0)
    freqs = np.fft.rfftfreq(len(x), 1 / SR)[:, None]
    return np.fft.irfft(spectrum / np.sqrt(1 + (freqs / cutoff) ** 4), len(x), axis=0)


# The direct sound fades along an equal-power curve while a copy is sent into the effects.
dry = song * np.cos(ramp(FADE_START, SONG_END) * np.pi / 2)[:, None]
send = song * (ramp(SONG_END - 0.72, SONG_END - 0.6) * (1 - ramp(SONG_END - 0.05, SONG_END)))[:, None]

echo = np.zeros_like(song)
for repeat in range(1, 11):
    shift = int(SR * BEAT * repeat)
    # Every repeat is quieter and darker than the one before.
    tap = lowpass(send, 3200 * 0.84 ** repeat) * 0.68 ** repeat
    echo[shift:] += tap[: n - shift]

rng = np.random.default_rng(3)
ir_time = np.arange(int(SR * 2.2)) / SR
reverb_ir = lowpass(rng.standard_normal((len(ir_time), 2)) * np.exp(-ir_time / 0.65)[:, None], 3800)
reverb_ir /= np.sqrt((reverb_ir ** 2).sum(axis=0))
size = 1 << int(np.ceil(np.log2(n + len(reverb_ir))))
reverb = np.fft.irfft(np.fft.rfft(send + echo, size, axis=0) * np.fft.rfft(reverb_ir, size, axis=0), size, axis=0)[:n]

mix = dry + echo * 0.36 + lowpass(reverb, 2200) * 0.17
mix *= np.cos(ramp(LENGTH - 0.8, LENGTH - 0.02) * np.pi / 2)[:, None]
mix *= min(1.0, 0.98 / np.abs(mix).max())
with wave.open(target, "wb") as out:
    out.setnchannels(2)
    out.setsampwidth(2)
    out.setframerate(SR)
    out.writeframes((mix * 32767).astype("<i2").tobytes())
print("echo ending written:", target)
