import importlib.util
from pathlib import Path
import unittest

from PIL import ImageColor


renderer_path = Path(__file__).resolve().parents[1] / 'assets/code/render_recess_diagrams.py'
spec = importlib.util.spec_from_file_location('recess_diagrams', renderer_path)
diagrams = importlib.util.module_from_spec(spec)
spec.loader.exec_module(diagrams)


class RecessDiagramTests(unittest.TestCase):
    def test_eight_pairs_have_two_given_and_six_new_tiles(self):
        image = diagrams.pair_and_fill_eight()
        for slot in range(8):
            x = 75 + slot * 86
            given = slot < 2
            with self.subTest(slot=slot):
                self.assertEqual(image.getpixel((x, 49)), ImageColor.getrgb(diagrams.GREEN if given else diagrams.PAPER))
                self.assertEqual(image.getpixel((x, 92)), ImageColor.getrgb(diagrams.INK))
                self.assertEqual(image.getpixel((x, 151)), ImageColor.getrgb(diagrams.GREEN if given else diagrams.ORANGE))

    def test_nine_box_keeps_five_given_tiles_and_four_empty_positions(self):
        image = diagrams.open_nine_box()
        self.assertEqual([image.getpixel((53 + slot * 81, 49)) for slot in range(9)],
                         [ImageColor.getrgb(diagrams.GREEN)] * 5 + [ImageColor.getrgb(diagrams.PAPER)] * 4)
        for x in (236, 580):
            with self.subTest(x=x):
                self.assertEqual(image.getpixel((x, 140)), ImageColor.getrgb(diagrams.PAPER))
                self.assertEqual(image.getpixel((x, 107)), ImageColor.getrgb(diagrams.INK))


if __name__ == '__main__':
    unittest.main()
