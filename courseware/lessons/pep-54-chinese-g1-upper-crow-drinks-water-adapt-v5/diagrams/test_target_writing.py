from pathlib import Path
import unittest

from PIL import Image, ImageColor

from render import INK, RUST
from render_target_writing import BAN_STROKES, ROW_HEIGHT, ban_row, compose


class TargetWritingTest(unittest.TestCase):
    def test_writing_sheet_preserves_proven_rows_and_places_ban_between_them(self):
        source = Path(__file__).resolve().parents[1] / 'assets' / 'stroke-last.png'
        with Image.open(source) as original:
            result = compose(original)
            self.assertEqual(result.size, (900, 3 * ROW_HEIGHT))
            self.assertEqual(result.crop((0, 0, 900, ROW_HEIGHT)).tobytes(),
                             original.crop((0, 0, 900, ROW_HEIGHT)).tobytes())
            self.assertEqual(result.crop((0, ROW_HEIGHT, 900, 2 * ROW_HEIGHT)).tobytes(),
                             ban_row().tobytes())
            self.assertEqual(result.crop((0, 2 * ROW_HEIGHT, 900, 3 * ROW_HEIGHT)).tobytes(),
                             original.crop((0, ROW_HEIGHT, 900, 2 * ROW_HEIGHT)).tobytes())

    def test_four_frames_highlight_the_new_stroke_at_each_step(self):
        row = ban_row().convert('RGB')
        for index, stroke in enumerate(BAN_STROKES):
            x, y = stroke[-1]
            left = 119 + 128 * index
            self.assertEqual(row.getpixel((left + round(x * 1.12), 15 + round(y * 1.12))),
                             ImageColor.getrgb(RUST))
            if index:
                x, y = BAN_STROKES[index - 1][-1]
                self.assertEqual(row.getpixel((left + round(x * 1.12), 15 + round(y * 1.12))),
                                 ImageColor.getrgb(INK))


if __name__ == '__main__':
    unittest.main()
