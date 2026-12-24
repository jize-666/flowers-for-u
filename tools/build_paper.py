"""Draws the handmade paper of the letters: a seamless grey tile of cloudy pulp and long fibres.

The page lays it over the colour of each letter with soft-light, where middle grey changes nothing.
Run: python tools/build_paper.py   (needs numpy and Pillow)
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SIZE, SCALE = 512, 2
OUT = Path(__file__).resolve().parents[1] / "static/textures/petal-paper.webp"
random = np.random.default_rng(424)


def cloud(cells):
    """Smooth noise that repeats at the edges."""
    grid = random.normal(size=(cells, cells))
    at = np.arange(SIZE) * cells / SIZE
    low, part = at.astype(int), at % 1
    part = part * part * (3 - 2 * part)
    rows = grid[low] * (1 - part)[:, None] + grid[(low + 1) % cells] * part[:, None]
    return rows[:, low] * (1 - part) + rows[:, (low + 1) % cells] * part


def fibres(count, length, width, tone):
    """Long curved hairs, drawn on nine tiles so that they run across the seams."""
    big = SIZE * SCALE
    layer = Image.new("L", (big, big), 0)
    pen = ImageDraw.Draw(layer)
    for _ in range(count):
        x, y = random.uniform(0, big, 2)
        angle, bend = random.uniform(0, 2 * np.pi), random.normal(0, 0.05)
        points = []
        for _ in range(int(random.uniform(*length))):
            points.append((x, y))
            x, y = x + 5 * np.cos(angle), y + 5 * np.sin(angle)
            angle += bend + random.normal(0, 0.09)
        ink = int(random.uniform(0.35, 1) * 255)
        for dx in (-big, 0, big):
            for dy in (-big, 0, big):
                pen.line([(px + dx, py + dy) for px, py in points], fill=ink, width=width, joint="curve")
    soft = layer.filter(ImageFilter.GaussianBlur(0.8)).resize((SIZE, SIZE), Image.LANCZOS)
    return np.asarray(soft, float) / 255 * tone


paper = 128 + 5.5 * cloud(5) + 4.5 * cloud(17) + 3.5 * cloud(64) + random.normal(0, 4.2, (SIZE, SIZE))
paper += fibres(150, (14, 46), 2, 34) - fibres(120, (10, 40), 2, 40) - fibres(26, (5, 14), 4, 46)
Image.fromarray(np.clip(paper, 0, 255).astype("uint8")).convert("RGB").save(OUT, quality=74, method=6)
print(OUT.name, OUT.stat().st_size)
