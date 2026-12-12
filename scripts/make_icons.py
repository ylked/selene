"""Generate the PWA icons (run: uv run --with pillow python scripts/make_icons.py)."""
from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "frontend" / "public" / "icons"
BG = (122, 46, 92)
MOON = (253, 236, 226)


def icon(size: int, scale: float, rounded: bool) -> Image.Image:
    s = size * 4  # supersample
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if rounded:
        d.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.22), fill=BG)
    else:
        d.rectangle([0, 0, s, s], fill=BG)
    r = s * 0.30 * scale
    cx, cy = s / 2, s / 2
    moon = Image.new("L", (s, s), 0)
    md = ImageDraw.Draw(moon)
    md.ellipse([cx - r, cy - r, cx + r, cy + r], fill=255)
    off = r * 0.55
    md.ellipse([cx - r + off, cy - r - off * 0.35, cx + r + off, cy + r - off * 0.35], fill=0)
    img.paste(Image.new("RGBA", (s, s), MOON), (0, 0), moon)
    return img.resize((size, size), Image.LANCZOS)


OUT.mkdir(parents=True, exist_ok=True)
icon(192, 1.0, False).save(OUT / "icon-192.png")
icon(512, 1.0, False).save(OUT / "icon-512.png")
icon(512, 0.8, False).save(OUT / "maskable-512.png")
icon(180, 1.0, False).convert("RGB").save(OUT / "apple-touch-icon.png")
icon(96, 1.0, False).save(OUT / "badge-96.png")
print("icons written to", OUT)
