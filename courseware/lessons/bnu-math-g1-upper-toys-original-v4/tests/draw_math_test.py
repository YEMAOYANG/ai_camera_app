"""Verify exact count positions and the intended tracing stage shapes."""
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from unittest import TestCase, main

from PIL import ImageColor

SPEC = spec_from_file_location("draw_math", Path(__file__).parents[1] / "assets" / "draw-math.py")
DRAW = module_from_spec(SPEC)
SPEC.loader.exec_module(DRAW)


class DrawMathTest(TestCase):
    def test_painted_rows_fill_only_the_requested_number(self):
        ink = ImageColor.getrgb(DRAW.ORANGE)
        for n in (3, 4, 5):
            image = DRAW.draw_count(n, "paint")
            self.assertEqual(sum(image.getpixel((int(x), 102)) == ink for x in DRAW.points(5, 57)), n)

    def test_dot_rows_are_spaced_and_have_the_exact_number(self):
        ink = ImageColor.getrgb(DRAW.PINE)
        for n in range(1, 6):
            image = DRAW.draw_count(n, "dots")
            starts = sum(image.getpixel((x, 102)) == ink and image.getpixel((x-1, 102)) != ink for x in range(1, 420))
            self.assertEqual(starts, n)

    def test_trace_assets_have_a_blank_final_grid(self):
        ink = ImageColor.getrgb(DRAW.ORANGE)
        for digit, paths in DRAW.TRACES.items():
            image = DRAW.trace(digit)
            for stroke in paths:
                x, y = stroke[0]
                self.assertEqual(image.getpixel((30 + x, 55 + y)), ink)
            self.assertNotIn(ink, image.crop((274, 55, 386, 184)).get_flattened_data())


if __name__ == "__main__":
    main()
