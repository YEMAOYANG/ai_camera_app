"""Verify encoded shape options contain their distinctive intersections."""
import importlib.util
import unittest
from pathlib import Path

ASSETS = Path(__file__).parents[1] / "assets"
SPEC = importlib.util.spec_from_file_location("quiz_shapes", ASSETS / "draw-quiz-shapes.py")
SHAPES = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(SHAPES)


class ShapeTest(unittest.TestCase):
    def test_only_cross_has_a_center_intersection(self):
        for name in SHAPES.SHAPES:
            with self.subTest(shape=name):
                diagram = SHAPES.render_shape(name)
                self.assertEqual(diagram.size, (320, 240))
                self.assertEqual(diagram.getpixel((160, 120))[0] < 130, name == "cross")

    def test_parallel_marks_stay_separate(self):
        diagram = SHAPES.render_shape("parallel")
        for y in (80, 120, 160):
            self.assertLess(diagram.getpixel((115, y))[0], 130)
            self.assertLess(diagram.getpixel((205, y))[0], 130)
            self.assertGreater(diagram.getpixel((160, y))[0], 240)


if __name__ == "__main__":
    unittest.main()
