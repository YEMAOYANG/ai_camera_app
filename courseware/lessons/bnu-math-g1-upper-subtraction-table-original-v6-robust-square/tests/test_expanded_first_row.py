from pathlib import Path
import importlib.util
import unittest
from PIL import ImageColor

renderer = Path(__file__).resolve().parents[1] / 'assets/code/render_subtraction_diagrams.py'
spec = importlib.util.spec_from_file_location('subtraction_visuals', renderer)
visuals = importlib.util.module_from_spec(spec)
spec.loader.exec_module(visuals)


class ExpandedFirstRowTests(unittest.TestCase):
    def test_link_joins_four_head_to_real_first_row_intersection(self):
        image = visuals.expanded_table_axes()
        dark = ImageColor.getrgb(visuals.DARK)
        self.assertEqual(image.size, (1200, 425))
        for point in ((397, 118), (397, 140), (520, 126)):
            self.assertEqual(image.getpixel(point), dark)
        self.assertEqual(visuals.subtraction_cells()[10, 4], '10−6')
        self.assertEqual(image.getpixel((812, 225)), ImageColor.getrgb(visuals.ORANGE))


if __name__ == '__main__':
    unittest.main()
