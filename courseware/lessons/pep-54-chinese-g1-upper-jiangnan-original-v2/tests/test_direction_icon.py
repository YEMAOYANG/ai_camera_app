import importlib.util
from pathlib import Path
import unittest

from PIL import Image


diagrams = Path(__file__).resolve().parents[1] / 'diagrams' / 'education.py'
spec = importlib.util.spec_from_file_location('jiangnan_diagrams', diagrams)
education = importlib.util.module_from_spec(spec)
spec.loader.exec_module(education)


def fish_ink(image):
    card = image.resize((44, 44), Image.Resampling.LANCZOS)
    pixels = []
    for y in range(card.height):
        for x in range(card.width):
            r, g, b = card.getpixel((x, y))
            if r > 130 and r - g > 45 and r - b > 70:
                pixels.append((x, y))
    return pixels


class DirectionIconTest(unittest.TestCase):
    def test_fish_silhouette_at_compact_card_interior_size(self):
        for direction in education.DIRECTIONS:
            with self.subTest(direction=direction):
                ink = fish_ink(education.direction_icon(direction))
                xs, ys = zip(*ink)
                self.assertGreaterEqual(max(xs) - min(xs) + 1, 14)
                self.assertGreaterEqual(max(ys) - min(ys) + 1, 6)
                self.assertGreaterEqual(len(ink), 65)
                self.assertLess(len(fish_ink(education.pond(spot=direction))), 65)


if __name__ == '__main__':
    unittest.main()
