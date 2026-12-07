"""Check the fixed garden counts, motion difference and lookup coordinates."""
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from unittest import TestCase, main

from PIL import ImageChops

ASSETS = Path(__file__).parents[1] / "assets"


def load(name):
    spec = spec_from_file_location(name, ASSETS / f"{name}.py")
    module = module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class GardenPicturesTest(TestCase):
    def test_fixed_positions_do_not_overlap(self):
        module = load("compose-garden-pictures")
        self.assertEqual(module.COUNTS, {"a": (3, 5), "b": (5, 3), "c": (4, 5)})
        for counts in module.COUNTS.values():
            for count in counts:
                boxes = module.row_boxes(count, 30)
                self.assertEqual(len(boxes), count)
                self.assertTrue(all(left[0] + left[2] < right[0] for left, right in zip(boxes, boxes[1:])))
                self.assertLess(boxes[-1][0] + boxes[-1][2], 640)

    def test_same_occupied_boat_only_loses_low_water_marks(self):
        module = load("compose-garden-pictures")
        idle, moving = module.boat_frames()
        self.assertEqual(idle.convert("RGB").tobytes(), moving.convert("RGB").tobytes())
        bounds = ImageChops.difference(idle.getchannel("A"), moving.getchannel("A")).getbbox()
        self.assertIsNotNone(bounds)
        self.assertGreaterEqual(bounds[1], round(idle.height * 0.77))

    def test_schedules_have_distinct_correct_cells(self):
        module = load("draw-schedules")
        self.assertEqual(module.SOURCE["rows"][0]["subjects"][1], "math")
        self.assertEqual(module.QUIZ_ROWS[2]["subjects"][2], "music")
        self.assertNotEqual(module.SOURCE["rows"][2]["subjects"], module.QUIZ_ROWS[2]["subjects"])


if __name__ == "__main__":
    main()
