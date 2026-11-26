"""Собирает ролик целиком: python build.py [путь к треку] [имя результата]"""
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
song = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT / "assets" / "song.wav"
out = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else ROOT / "out" / "reel.mp4"
if not song.exists():
    raise SystemExit(f"Нет трека: {song}")
if out.exists():
    raise SystemExit(f"Файл уже есть, дайте другое имя: {out}")
out.parent.mkdir(parents=True, exist_ok=True)


def run(*command):
    subprocess.run([str(c) for c in command], check=True, cwd=ROOT)


run(sys.executable, "prep.py")
(ROOT / "out").mkdir(exist_ok=True)
run("node", "render.mjs", "video", "out/silent.mp4")
run(sys.executable, "sfx.py", "out/sfx.wav")
run(sys.executable, "music.py", song, "out/music_tail.wav")
mix = "[2:a]volume=0.8[s];[1:a][s]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.89:level=false,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]"
run("ffmpeg", "-v", "error", "-y", "-i", "out/silent.mp4", "-i", "out/music_tail.wav", "-i", "out/sfx.wav", "-filter_complex", mix,
    "-map", "0:v", "-map", "[a]", "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-maxrate", "16M", "-bufsize", "32M",
    "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "256k", "-shortest", "-movflags", "+faststart", out)
print("Готово:", out)
