from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from PIL import Image

from render_diagrams import PICTURE_GROUPS, RUST, STROKES, assemble_pictures, writing_grid


class DiagramTests(unittest.TestCase):
    def test_each_stroke_has_one_highlighted_stage(self):
        self.assertEqual({glyph: len(strokes) for glyph, strokes in STROKES.items()},
                         {"女": 3, "开": 4, "关": 6, "先": 6})
        red = tuple(bytes.fromhex(RUST[1:]))
        image = writing_grid()
        for row, strokes in enumerate(STROKES.values()):
            top = 12 + row * 128
            for column in range(7):
                left = 18 + column * 124
                cell = image.crop((left, top, left + 106, top + 106))
                self.assertEqual(red in set(cell.getdata()), 0 < column <= len(strokes))

    def test_montage_preserves_exact_tile_order(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            columns, names = PICTURE_GROUPS["opposites"]
            for index, name in enumerate(names):
                Image.new("RGB", (90, 70), (index, 2, 3)).save(root / f"{name}.png")
            collage = assemble_pictures(root, columns, names)
            for index in range(len(names)):
                point = (index % columns * 340 + 170, index // columns * 238 + 119)
                self.assertEqual(collage.getpixel(point), (index, 2, 3))
