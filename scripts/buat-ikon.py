"""Membuat ikon aplikasi (PWA, pintasan desktop laptop) dari simbol Gapura di src/app/icon.png.

- icon-192.png dan icon-512.png : ikon biasa (purpose "any").
- icon-maskable-512.png         : simbol diperkecil di atas latar putih (zona aman 80%) supaya tidak terpotong.

Jalankan: python -I scripts/buat-ikon.py
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = Image.open(ROOT / "src" / "app" / "icon.png").convert("RGB")
OUT = ROOT / "public" / "icons"
OUT.mkdir(parents=True, exist_ok=True)


def icon(size: int, ratio: float = 1.0) -> Image.Image:
    canvas = Image.new("RGB", (size, size), (255, 255, 255))
    inner = round(size * ratio)
    logo = SRC.resize((inner, inner), Image.LANCZOS)
    canvas.paste(logo, ((size - inner) // 2, (size - inner) // 2))
    return canvas


icon(192).save(OUT / "icon-192.png", optimize=True)
icon(512).save(OUT / "icon-512.png", optimize=True)
icon(512, 0.72).save(OUT / "icon-maskable-512.png", optimize=True)
print("ikon dibuat di", OUT)
