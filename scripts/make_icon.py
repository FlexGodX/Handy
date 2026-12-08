"""Draws the Handy Pro app icon: a dark macOS squircle with a white waveform.
Usage: python3 scripts/make_icon.py out.png && bun run tauri icon out.png"""
import sys
from PIL import Image, ImageDraw

S = 4  # supersampling factor for smooth edges
N = 1024 * S
img = Image.new("RGBA", (N, N), (0, 0, 0, 0))

# macOS Big Sur grid: 824px body inset 100px, ~185px corner radius.
body = Image.new("RGBA", (N, N), (0, 0, 0, 0))
d = ImageDraw.Draw(body)
x0, x1 = 100 * S, 924 * S
for i in range(x1 - x0):  # vertical gradient, top #2c2c2e -> bottom #141416
    t = i / (x1 - x0)
    c = tuple(round(a + (b - a) * t) for a, b in zip((44, 44, 46), (20, 20, 22)))
    d.line([(x0, x0 + i), (x1, x0 + i)], fill=c + (255,))
mask = Image.new("L", (N, N), 0)
ImageDraw.Draw(mask).rounded_rectangle([x0, x0, x1, x1], radius=185 * S, fill=255)
img.paste(body, (0, 0), mask)

# Waveform: five rounded bars, centered.
d = ImageDraw.Draw(img)
heights = [180, 330, 470, 330, 180]
w, gap = 64 * S, 46 * S
total = len(heights) * w + (len(heights) - 1) * gap
x = (N - total) // 2
for h in heights:
    h *= S
    d.rounded_rectangle([x, (N - h) // 2, x + w, (N + h) // 2], radius=w // 2, fill=(245, 245, 247, 255))
    x += w + gap

img.resize((1024, 1024), Image.LANCZOS).save(sys.argv[1])
