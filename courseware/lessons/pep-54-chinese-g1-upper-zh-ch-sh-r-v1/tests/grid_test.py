import runpy
import unittest
from pathlib import Path

from PIL import ImageColor


DATA = runpy.run_path(str(Path(__file__).parents[1] / "assets-source" / "writing_grid.py"))


class WritingGeometryTest(unittest.TestCase):
    def test_exact_grid_positions(self):
        self.assertEqual(DATA["LINES"], (32, 78, 124, 170))
        strokes = DATA["STROKES"]
        for letter, start in (("z", 78), ("c", 78), ("s", 78), ("h", 32), ("r", 78)):
            points = [y for stroke in strokes[letter] for _, y in stroke]
            self.assertTrue(all(start <= y <= 124 for y in points))
        self.assertEqual(strokes["h"][0], [(6, 32), (6, 124)])
        self.assertEqual(strokes["r"][0], [(6, 78), (6, 124)])

    def test_choice_moves_same_token_by_exactly_one_space(self):
        rendered = [DATA["render"](("r",), offset=o) for o in (-46, 0, 46)]
        points = []
        for image in rendered:
            ink = DATA["INK"]
            rgb = ImageColor.getrgb(ink)
            image_pixels = image.load()
            coordinates = [y for y in range(image.height) for x in range(image.width)
                           if image_pixels[x, y] == rgb]
            points.append((min(coordinates), max(coordinates)))
        self.assertEqual([b[0] - a[0] for a, b in zip(points, points[1:])], [92, 92])
        self.assertEqual(len({end - start for start, end in points}), 1)


if __name__ == "__main__":
    unittest.main()
