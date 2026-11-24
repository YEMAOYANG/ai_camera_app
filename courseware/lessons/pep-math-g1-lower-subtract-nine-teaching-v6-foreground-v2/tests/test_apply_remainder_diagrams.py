import runpy
from collections import Counter
from pathlib import Path
from unittest import TestCase

from PIL import ImageColor


SOURCE = Path(__file__).resolve().parents[1] / "art-source/apply-remainder-diagrams.py"
DIAGRAMS = runpy.run_path(str(SOURCE))


class TestRemainderDiagrams(TestCase):
    def test_the_same_thirteen_counters_split_into_nine_moved_and_four_left(self):
        left, right = DIAGRAMS["LEFT_BOX"], DIAGRAMS["RIGHT_BOX"]
        moved, left_in_board = DIAGRAMS["TAKEN"], DIAGRAMS["REMAINING"]
        destination = DIAGRAMS["TAKEN_POSITIONS"]
        self.assertEqual((len(left), len(right)), (6, 7))
        self.assertEqual((len(moved), len(left_in_board), len(destination)), (9, 4, 9))
        self.assertEqual(set(moved) | set(left_in_board), set(left + right))
        self.assertTrue(set(moved).isdisjoint(left_in_board))
        self.assertEqual(len({(x, y) for x, y, _ in left + right}), 13)
        self.assertEqual(len(set(destination)), 9)

        before, after = DIAGRAMS["two_boxes"](), DIAGRAMS["take_once"]()
        for x, y, color in left + right:
            self.assertEqual(before.getpixel((x, y)), ImageColor.getrgb(color))
        for x, y, color in left_in_board:
            self.assertEqual(after.getpixel((x, y)), ImageColor.getrgb(color))
        for x, y, _ in moved:
            self.assertEqual(after.getpixel((x, y)), ImageColor.getrgb(DIAGRAMS["BOARD"]))
        self.assertEqual(
            Counter(after.getpixel(position) for position in destination),
            Counter(ImageColor.getrgb(color) for _, _, color in moved),
        )
