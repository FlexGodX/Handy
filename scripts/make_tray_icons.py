"""Draws the Handy Pro menu-bar icons (64x64, white for dark menu bars and
black `_dark` twins for light ones) into src-tauri/resources.
Usage: python3 scripts/make_tray_icons.py"""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "src-tauri" / "resources"
S, N = 8, 64 * 8
HEIGHTS = [16, 30, 44, 30, 16]


def bars(d, fill, w=7, gap=5, scale=1.0):
    total = len(HEIGHTS) * w + (len(HEIGHTS) - 1) * gap
    x = (64 - total) / 2
    for h in HEIGHTS:
        h *= scale
        d.rounded_rectangle([x * S, (32 - h / 2) * S, (x + w) * S, (32 + h / 2) * S], radius=w * S / 2, fill=fill)
        x += w + gap


def draw(kind, ink):
    img = Image.new("RGBA", (N, N), ink[:3] + (0,))
    d = ImageDraw.Draw(img)
    if kind == "idle":
        bars(d, ink)
    elif kind == "recording":  # solid disc with the waveform cut out
        d.ellipse([2 * S, 2 * S, 62 * S, 62 * S], fill=ink)
        cut = Image.new("L", (N, N), 0)
        bars(ImageDraw.Draw(cut), 255, w=5, gap=4, scale=0.75)
        img.putalpha(Image.eval(Image.composite(Image.new("L", (N, N), 0), img.getchannel("A"), cut), lambda v: v))
    elif kind == "transcribing":  # three dots
        for cx in (14, 32, 50):
            d.ellipse([(cx - 6) * S, 26 * S, (cx + 6) * S, 38 * S], fill=ink)
    elif kind == "idle_warning":  # waveform plus a corner alert dot
        bars(d, ink, w=6, gap=4, scale=0.85)
        d.ellipse([46 * S, 2 * S, 62 * S, 18 * S], fill=ink)
    return img.resize((64, 64), Image.LANCZOS)


for kind in ("idle", "recording", "transcribing", "idle_warning"):
    draw(kind, (255, 255, 255, 255)).save(OUT / f"tray_{kind}.png")
    draw(kind, (0, 0, 0, 255)).save(OUT / f"tray_{kind}_dark.png")
print("ok")
