"""Regression checks for exact shape counts and diagram bounds."""
import math
import importlib.util
from pathlib import Path
import unittest

from PIL import ImageColor

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location('shape_diagrams', ROOT / 'diagrams.py')
DIAGRAMS = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(DIAGRAMS)


def components(image, color):
    pixels = image.load()
    expected = ImageColor.getrgb(color)
    points = {(x, y) for y in range(image.height) for x in range(image.width)
              if pixels[x, y] == expected}
    count = 0
    while points:
        area = 0
        queue = [points.pop()]
        while queue:
            x, y = queue.pop()
            area += 1
            for adjacent in ((x-1,y), (x+1,y), (x,y-1), (x,y+1)):
                if adjacent in points:
                    points.remove(adjacent)
                    queue.append(adjacent)
        # Ignore subpixel-width tip fragments separated by the thick outline.
        if area >= 10:
            count += 1
    return count


class DiagramTests(unittest.TestCase):
    def test_picture_contains_exactly_eight_separate_pieces(self):
        image = DIAGRAMS.count_picture()
        self.assertEqual([components(image, color) for color in DIAGRAMS.COLORS[:4]],
                         [4, 2, 1, 1])

    def test_each_triangle_pair_preserves_both_material_colors(self):
        image = DIAGRAMS.triangle_joins()
        self.assertEqual(components(image, DIAGRAMS.COLORS[0]), 3)
        self.assertEqual(components(image, DIAGRAMS.COLORS[1]), 3)

    def test_five_pairs_and_six_existing_circles_stay_distinct(self):
        image = DIAGRAMS.missing_circles()
        self.assertEqual(components(image, DIAGRAMS.COLORS[0]), 6)
        self.assertEqual(image.size, (760, 420))

    def test_all_quiz_join_pairs_are_congruent_and_inside_the_picture(self):
        expected=sorted([160,220,math.hypot(160,220)])
        for valid,touching in ((True,False),(False,True),(False,False)):
            pair=DIAGRAMS.quiz_join_triangles(valid,touching)
            for triangle in pair:
                sides=sorted(math.dist(triangle[i],triangle[(i+1)%3]) for i in range(3))
                self.assertEqual(sides,expected)
                self.assertTrue(all(4<x<756 and 4<y<416 for x,y in triangle))

    def test_new_quiz_stems_match_their_material_counts(self):
        image = DIAGRAMS.quiz_materials()
        self.assertEqual(sum(components(image, color) for color in DIAGRAMS.COLORS), 6)
        image = DIAGRAMS.quiz_triangle_materials()
        self.assertEqual(components(image, DIAGRAMS.COLORS[0]), 1)
        self.assertEqual(components(image, DIAGRAMS.COLORS[1]), 1)


if __name__ == '__main__':
    unittest.main()
