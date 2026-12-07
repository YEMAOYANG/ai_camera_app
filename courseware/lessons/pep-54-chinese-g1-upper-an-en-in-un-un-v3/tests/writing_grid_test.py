import runpy
import unittest
from pathlib import Path

from PIL import ImageColor


GRID = runpy.run_path(str(Path(__file__).parents[1] / "assets-source/writing_grid.py"))


class WritingGridTest(unittest.TestCase):
    def test_marks_belong_to_u_and_a_and_words_are_separated(self):
        positioned = GRID["writing_positions"]()
        self.assertEqual([(group, letter) for group, letter, _, marked in positioned if marked],
                         [(0, "u"), (1, "a")])
        first = [left for group, _, left, _ in positioned if not group]
        second = [left for group, _, left, _ in positioned if group]
        self.assertEqual(second[0] - first[-1] - GRID["ADVANCE"]["n"], 26)

    def test_render_has_exactly_four_guides_and_only_upper_accent_ink(self):
        image = GRID["render"]()
        pixels = image.load()
        guide_rgb = ImageColor.getrgb(GRID["GUIDE_INK"])
        tone_rgb = ImageColor.getrgb(GRID["TONE_INK"])
        guides = []
        tone_rows = []
        for y in range(image.height):
            if pixels[30, y] == guide_rgb and pixels[30, y - 1] != guide_rgb:
                guides.append(y)
            if any(pixels[x, y] == tone_rgb for x in range(image.width)):
                tone_rows.append(y)
        self.assertEqual(guides, [2 * g for g in GRID["GUIDES"]])
        self.assertTrue(tone_rows)
        self.assertLess(max(tone_rows), 2 * GRID["GUIDES"][1])
        self.assertGreater(min(tone_rows), 2 * GRID["GUIDES"][0])


if __name__ == "__main__":
    unittest.main()
