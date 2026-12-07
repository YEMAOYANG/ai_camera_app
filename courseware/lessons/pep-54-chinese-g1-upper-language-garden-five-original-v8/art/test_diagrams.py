from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from PIL import Image

from render_diagrams import (
    BOAT_STAGES, BRIDGE_LINE_X, PICTURE_GROUPS, RUST, STROKES, assemble_pictures,
    WRITING_FOCUS_ROWS, opposite_examples, opposites_with_boat_order, two_time_plans,
    writing_focus_grid, writing_grid,
)


class DiagramTests(unittest.TestCase):
    def test_focus_grid_preserves_all_four_models_and_highlights_every_new_stroke(self):
        image = writing_focus_grid()
        self.assertEqual(image.size, (940, 398))
        red = tuple(bytes.fromhex(RUST[1:]))
        self.assertEqual([row[0] for row in WRITING_FOCUS_ROWS], ["女", "开", "关", "先"])
        for glyph, left, top, size, stride in WRITING_FOCUS_ROWS:
            for step in range(len(STROKES[glyph])):
                with self.subTest(glyph=glyph, step=step + 1):
                    x = left + step * stride
                    cell = image.crop((x, top, x + size, top + size))
                    self.assertGreater(sum(cell.getpixel((i, j)) == red
                                           for i in range(size) for j in range(size)), 40)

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

    def test_containers_hold_one_inside_and_one_outside_token(self):
        diagram = opposite_examples("/System/Library/Fonts/Supplemental/Arial Unicode.ttf")
        red = tuple(bytes.fromhex(RUST[1:]))
        self.assertEqual(diagram.getpixel((177, 350)), red)
        self.assertNotEqual(diagram.getpixel((501, 350)), red)
        self.assertEqual(diagram.getpixel((633, 350)), red)

    def test_time_plans_keep_preparation_and_activity_in_each_row(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            Image.new("RGB", (680, 238), (9, 8, 7)).save(root / "time-plan.png")
            Image.new("RGB", (90, 70), (1, 2, 3)).save(root / "spring-seeds.png")
            Image.new("RGB", (90, 70), (4, 5, 6)).save(root / "spring-plot.png")
            diagram = two_time_plans(root)
            self.assertEqual(diagram.getpixel((170, 119)), (9, 8, 7))
            self.assertEqual(diagram.getpixel((170, 357)), (1, 2, 3))
            self.assertEqual(diagram.getpixel((510, 357)), (4, 5, 6))

    def test_boats_cross_the_same_bridge_in_order(self):
        first_green, first_orange = BOAT_STAGES[0]
        later_green, later_orange = BOAT_STAGES[1]
        self.assertLess(first_green, BRIDGE_LINE_X)
        self.assertGreater(first_orange, BRIDGE_LINE_X)
        self.assertLess(BRIDGE_LINE_X, later_green)
        self.assertLess(later_green, later_orange)
        with TemporaryDirectory() as directory:
            root = Path(directory)
            Image.new("RGB", (1020, 612), (9, 8, 7)).save(root / "opposites.png")
            diagram = opposites_with_boat_order(root)
            self.assertEqual(diagram.getpixel((510, 113)), (9, 8, 7))
            self.assertEqual(diagram.getpixel((736 + BRIDGE_LINE_X, 63)), (80, 108, 99))
            self.assertEqual(diagram.getpixel((736 + BRIDGE_LINE_X, 301)), (80, 108, 99))
