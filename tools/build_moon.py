"""Turn NASA's photograph of the near side of the moon into static/textures/moon.webp.

Usage: python tools/build_moon.py Moon_nearside_LRO.jpg
Source (public domain, NASA/GSFC/Arizona State University):
https://commons.wikimedia.org/wiki/File:Moon_nearside_LRO.jpg
Needs Pillow and NumPy.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

TARGET = Path(__file__).resolve().parents[1] / "static" / "textures" / "moon.webp"
SIZE = 1024


def main(source):
    image = Image.open(source).convert("L")
    side = image.width
    blurred = lambda radius: np.asarray(image.filter(ImageFilter.GaussianBlur(radius))).astype(float)
    y, x = np.mgrid[0:side, 0:side]
    away = np.hypot(x - (side - 1) / 2, y - (side - 1) / 2) / (side / 2 - 1)

    # Dark seas against bright highlands, as under a full moon, then relief at three sizes:
    # the larger ones still read when the moon is small on the screen.
    seas, broad, middle, fine = blurred(16), blurred(9), blurred(3.5), np.asarray(image).astype(float)
    low, high = np.percentile(seas[away < 0.93], [2, 97])
    tone = np.clip((seas - low) / (high - low), 0, 1)
    tone = tone * tone * (3 - 2 * tone) * 0.5 + tone * 0.5
    face = 0.30 + 0.52 * tone + ((broad - seas) * 2.4 + (middle - broad) * 2.0 + (fine - middle) * 0.9) / 255
    # The photograph has low light at the edge, a full moon does not.
    edge = np.clip((away - 0.88) / 0.12, 0, 1) ** 1.5
    face = face * (1 - 0.30 * edge) + 0.30 * edge * 0.62
    face[away > 1] = 0.6
    picture = Image.fromarray((np.clip(face, 0.2, 1) * 255).astype("uint8")).resize((SIZE, SIZE), Image.LANCZOS)
    picture.save(TARGET, quality=76, method=6)
    print(f"{TARGET.name}: {TARGET.stat().st_size} bytes")


if __name__ == "__main__":
    main(sys.argv[1])
