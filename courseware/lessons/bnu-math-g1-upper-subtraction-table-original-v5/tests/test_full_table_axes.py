import importlib.util
from pathlib import Path
import unittest

from PIL import ImageColor


renderer = Path(__file__).resolve().parents[1] / 'assets/code/render_subtraction_diagrams.py'
spec = importlib.util.spec_from_file_location('subtraction_diagrams', renderer)
diagram = importlib.util.module_from_spec(spec)
spec.loader.exec_module(diagram)


class SubtractionTableAxesTests(unittest.TestCase):
    def test_complete_triangle_has_only_valid_differences(self):
        cells = diagram.subtraction_cells()
        self.assertEqual(len(cells), 66)
        for (minuend, difference), expression in cells.items():
            a, b = (int(n) for n in expression.split('−'))
            self.assertEqual(a, minuend)
            self.assertEqual(a-b, difference)
            self.assertGreaterEqual(b, 0)
        self.assertEqual(cells[10,4], '10−6')
        self.assertEqual(cells[9,4], '9−5')

    def test_local_highlight_down_left_is_constant_subtrahend(self):
        cells = diagram.subtraction_cells()
        self.assertEqual([cells[a,d] for a,d in [(9,5),(8,4),(7,3)]], ['9−4','8−4','7−4'])
        image = diagram.whole_table_axes()
        self.assertEqual(image.getpixel((215,90)), ImageColor.getrgb(diagram.ORANGE))
        self.assertEqual(image.getpixel((215,125)), ImageColor.getrgb(diagram.GREEN))
        self.assertEqual(image.getpixel((1090,125)), ImageColor.getrgb(diagram.CREAM))


if __name__ == '__main__':
    unittest.main()
