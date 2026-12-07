import sys
import unittest
from pathlib import Path
from PIL import ImageColor

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from render_diagrams import (COLOR_PASS_A, COLOR_PASS_B, PALETTE, SHAPES,
                             SOURCE_ORDER, draw_assets)


class ClassificationDiagrams(unittest.TestCase):
    def test_both_examples_match_original_cards_and_same_rule(self):
        expected = list(range(len(SHAPES)))
        self.assertEqual(sorted(SOURCE_ORDER), expected)
        self.assertNotEqual(COLOR_PASS_A, COLOR_PASS_B)
        for placement in (COLOR_PASS_A, COLOR_PASS_B):
            self.assertEqual(sorted(item for group in placement for item in group), expected)
            self.assertEqual(len(placement), 3)
            for group in placement:
                features = [SHAPES[index].split('-') for index in group]
                self.assertEqual(len({color for color, _ in features}), 1)
                self.assertEqual({shape for _, shape in features}, {'circle', 'square', 'triangle'})
        self.assertEqual({frozenset(column) for column in COLOR_PASS_A},
                         {frozenset(column) for column in COLOR_PASS_B})
    def test_examples_physically_paint_each_mark_at_its_position(self):
        art = draw_assets()
        for row, groups in enumerate((COLOR_PASS_A, COLOR_PASS_B)):
            for i, group in enumerate(groups):
                for slot, index in enumerate(group):
                    color = SHAPES[index].split('-')[0]
                    coordinate = (i * 300 + 69 + 80 * slot, 130 + 245 * row)
                    self.assertEqual(art['same-standard'].getpixel(coordinate), ImageColor.getrgb(PALETTE[color]))
        for i, index in enumerate(SOURCE_ORDER):
            color = SHAPES[index].split('-')[0]
            coordinate = (229 + 221 * (i % 3), 135 + 120 * (i // 3))
            self.assertEqual(art['shapes-original'].getpixel(coordinate), ImageColor.getrgb(PALETTE[color]))
