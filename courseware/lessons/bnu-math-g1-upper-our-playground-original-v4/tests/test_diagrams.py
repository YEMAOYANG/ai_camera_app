from pathlib import Path
import sys
import unittest

from PIL import ImageChops, ImageColor

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from render_diagrams import BLUE, GREEN, LINE, ORANGE, all_diagrams, shadow_diagram, shadow_teaching_panel


class DiagramChecks(unittest.TestCase):
    def setUp(self):
        self.art = all_diagrams()

    def test_rope_comparisons_share_start_but_not_all_endpoints(self):
        green, orange = ImageColor.getrgb(GREEN), ImageColor.getrgb(ORANGE)
        cases = {"rope-pair-long": (330, 262), "rope-pair-short": (200, 262),
                 "rope-pair-same": (262, 262)}
        for name, (green_end, orange_end) in cases.items():
            with self.subTest(name=name):
                image = self.art[name]
                self.assertEqual(image.getpixel((72, 102)), green)
                self.assertEqual(image.getpixel((72, 174)), orange)
                self.assertEqual(image.getpixel((green_end, 102)), green)
                self.assertEqual(image.getpixel((orange_end, 174)), orange)
                self.assertNotEqual(image.getpixel((green_end + 10, 102)), green)
                self.assertNotEqual(image.getpixel((orange_end + 10, 174)), orange)

    def test_height_and_jump_keep_the_orange_reference_unchanged(self):
        cases = (
            ("height-pair-tall", "height-pair-short", (226, 30, 321, 234)),
            ("jump-pair-far", "jump-pair-near", (55, 66, 356, 127)),
        )
        for first, second, region in cases:
            self.assertIsNone(ImageChops.difference(self.art[first].crop(region),
                                                     self.art[second].crop(region)).getbbox())
            self.assertIsNotNone(ImageChops.difference(self.art[first], self.art[second]).getbbox())

    def test_shadow_tiles_kiss_exactly_from_tree_to_tip(self):
        orange = ImageColor.getrgb(ORANGE)
        continuous = self.art["shadow-touch"]
        first_only = shadow_diagram("touch", 1)
        for x in (55, 115, 175, 235, 295, 355):
            self.assertEqual(continuous.getpixel((x, 201)), orange)
        self.assertNotEqual(first_only.getpixel((175, 201)), orange)
        self.assertNotEqual(self.art["shadow-gaps"].getpixel((292, 201)), orange)

    def test_measurement_panel_units_align_or_miss_the_same_tip(self):
        line = ImageColor.getrgb(LINE)
        orange = ImageColor.getrgb(ORANGE)
        green = ImageColor.getrgb(GREEN)
        touch = shadow_teaching_panel("touch")
        gap = shadow_teaching_panel("gap")
        mixed = shadow_teaching_panel("different")
        rope = shadow_teaching_panel("rope")
        for panel in (touch, gap, mixed, rope):
            for x in (55, 355):
                self.assertEqual(panel.getpixel((x, 182)), line)
        for x in (55, 115, 175, 235, 295, 355):
            self.assertEqual(touch.getpixel((x, 208)), orange)
        self.assertNotEqual(touch.getpixel((23, 208)), orange)
        self.assertEqual(gap.getpixel((23, 208)), orange)
        self.assertNotEqual(gap.getpixel((291, 208)), orange)
        for x in (55, 111, 155, 237, 279, 355):
            self.assertEqual(mixed.getpixel((x, 208)), orange)
        for x in (55, 130, 205, 280, 355):
            self.assertEqual(rope.getpixel((x, 208)), line)
        self.assertEqual(rope.getpixel((167, 208)), green)

    def test_jump_start_line_exists_only_in_fair_option(self):
        line = ImageColor.getrgb(LINE)
        self.assertEqual(self.art["jump-fair"].getpixel((72, 135)), line)
        for key in ["jump-no-line", "jump-offset"]:
            self.assertNotEqual(self.art[key].getpixel((72, 135)), line)

    def test_tug_counts_have_exact_number_of_participants_each_side(self):
        for key, left, right in [("tug-equal", 3, 3), ("tug-less", 2, 3), ("tug-more", 3, 2)]:
            image = self.art[key]
            for side, count, palette in [(-1, left, BLUE), (1, right, ORANGE)]:
                fill = ImageColor.getrgb(palette)
                for index in range(3):
                    x = 210 + side * (42 + 44 * index)
                    self.assertEqual(image.getpixel((x, 145)) == fill, index < count)


class GeneratedArtChecks(unittest.TestCase):
    def test_frozen_sheets_reproduce_all_seven_bound_pngs(self):
        from tempfile import TemporaryDirectory

        from render_diagrams import render_generated_art

        lesson = Path(__file__).resolve().parents[1]
        expected = {'playground', 'family', 'pond-background', 'depot-background',
                    'bubbles-boat', 'sort-cart', 'play-sticker'}
        with TemporaryDirectory() as temporary:
            assets = Path(temporary)
            render_generated_art(lesson / 'art-source', assets)
            self.assertEqual({path.stem for path in assets.glob('*.png')}, expected)
            for name in expected:
                with self.subTest(name=name):
                    filename = f'{name}.png'
                    self.assertEqual((assets / filename).read_bytes(),
                                     (lesson / 'assets' / filename).read_bytes())
