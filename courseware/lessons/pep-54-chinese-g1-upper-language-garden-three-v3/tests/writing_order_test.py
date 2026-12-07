"""Check the progressive stages and fresh-stroke highlight of 午 and 下."""
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from unittest import TestCase, main

from PIL import ImageColor

SCRIPT = Path(__file__).parents[1] / "assets" / "draw-writing-order.py"
SPEC = spec_from_file_location("writing_order", SCRIPT)
WRITING = module_from_spec(SPEC)
SPEC.loader.exec_module(WRITING)


class WritingOrderTest(TestCase):
    def test_stage_counts_and_only_latest_stroke_highlighted(self):
        self.assertEqual(tuple(map(len, WRITING.STROKES)), (4, 3))
        image = WRITING.render()
        highlight = ImageColor.getrgb(WRITING.NEW_STROKE)
        for row, strokes in enumerate(WRITING.STROKES):
            for stage, stroke in enumerate(strokes):
                x, y = (sum(a) // 2 for a in zip(*stroke))
                self.assertEqual(image.getpixel((32 + 144 * stage + x, 32 + 144 * row + y)), highlight)
        self.assertEqual(image.getpixel((32 + 144 * 3, 32 + 144)), ImageColor.getrgb("#fff5e2"))


if __name__ == "__main__":
    main()
