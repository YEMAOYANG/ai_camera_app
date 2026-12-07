"""Reproduce the approved art crops without changing the generated original."""
from collections import deque
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent
CROPS = {
    'depot-cart': (25, 2, 825, 478),
    'delivery-truck': (854, 3, 1661, 478),
    'traffic-car': (25, 503, 821, 938),
    'depots-background': (850, 493, 1662, 922),
}


def mask_connected_background(image):
    pixels = image.load()
    width, height = image.size
    pending = deque()
    for x in range(width):
        pending.extend(((x, 0), (x, height - 1)))
    for y in range(1, height - 1):
        pending.extend(((0, y), (width - 1, y)))
    seen = set()
    while pending:
        x, y = pending.popleft()
        if not (0 <= x < width and 0 <= y < height) or (x, y) in seen:
            continue
        seen.add((x, y))
        r, g, b, _ = pixels[x, y]
        if min(r, g, b) < 231 or max(r, g, b) - min(r, g, b) > 22:
            continue
        pixels[x, y] = r, g, b, 0
        pending.extend(((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)))
    return image.crop(image.getbbox())


if __name__ == '__main__':
    atlas = Image.open(ROOT / 'first-atlas-original.png')
    for name, box in CROPS.items():
        image = atlas.crop(box)
        if name != 'depots-background':
            image = mask_connected_background(image.convert('RGBA'))
            image.thumbnail((270, 210), Image.Resampling.LANCZOS)
        else:
            image.thumbnail((800, 500), Image.Resampling.LANCZOS)
        image.save(ROOT.parent / 'assets' / f'{name}.png', optimize=True)
