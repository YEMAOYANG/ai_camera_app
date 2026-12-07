from pathlib import Path
from runpy import run_path
from unittest import TestCase

from PIL import Image, ImageChops

LESSON = Path(__file__).resolve().parents[1]


class ForceStartCircleTest(TestCase):
    def test_renders_the_registered_picture_and_preserves_the_other_pixels(self):
        diagrams = LESSON / "diagrams"
        renderer = run_path(str(diagrams / "render-force-start-circles.py"))
        with Image.open(diagrams / "progressive-force-original.png") as original:
            expected = renderer["draw_start_markers"](original)
            patch = ImageChops.difference(original.convert("RGB"), expected)
        with Image.open(LESSON / "assets" / "progressive-force.png") as registered:
            self.assertIsNone(ImageChops.difference(expected, registered.convert("RGB")).getbbox())
        radius = renderer["RADIUS"] + 1
        centers = renderer["CENTERS"]
        self.assertEqual(centers, ((78, 131), (353, 92)))
        for y in range(patch.height):
            for x in range(patch.width):
                if any(patch.getpixel((x, y))):
                    self.assertTrue(any((x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2
                                        for cx, cy in centers))
