import runpy
from pathlib import Path
from unittest import TestCase

from PIL import ImageColor


SOURCE = Path(__file__).resolve().parents[1] / "art-source/display-progress-diagram.py"
DIAGRAM = runpy.run_path(str(SOURCE))


class TestDisplayProgress(TestCase):
    def test_twelve_distinct_slots_show_nine_wood_pieces_and_three_empty_interiors(self):
        image = DIAGRAM["display_progress"]()
        centers = [DIAGRAM["slot_center"](bounds) for bounds in DIAGRAM["SLOT_BOUNDS"]]
        self.assertEqual(len(set(centers)), 12)
        colors = [image.getpixel(point) for point in centers]
        self.assertEqual(colors.count(ImageColor.getrgb(DIAGRAM["WOOD"])), 9)
        self.assertEqual(colors.count(ImageColor.getrgb(DIAGRAM["EMPTY"])), 3)
        self.assertEqual(colors[-3:], [ImageColor.getrgb(DIAGRAM["EMPTY"])] * 3)
        self.assertTrue(all(left > 16 and right < 744 and top > 16 and bottom < 284
                            for left, top, right, bottom in DIAGRAM["SLOT_BOUNDS"]))
