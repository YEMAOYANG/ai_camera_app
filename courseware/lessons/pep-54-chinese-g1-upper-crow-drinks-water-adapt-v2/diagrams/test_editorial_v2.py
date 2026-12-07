import unittest

from PIL import Image

from render_editorial_v2 import ASSETS, STONE


class EditorialDiagramTests(unittest.TestCase):
    def test_small_stone_follows_clearance_path(self):
        diagram = Image.open(ASSETS / "stone-fits-bottle-five-four.png").convert("RGB")
        stone = tuple(bytes.fromhex(STONE[1:]))
        row = [x for x in range(diagram.width) if diagram.getpixel((x, 65)) == stone]
        self.assertLess(max(row) - min(row), 65)
        self.assertGreater(min(row), 204)
        self.assertLess(max(row), 336)
        self.assertEqual((161, 72, 48), diagram.getpixel((270, 101)))

    def test_many_stones_have_eight_separate_centres(self):
        diagram = Image.open(ASSETS / "dry-and-many-stones-five-four.png").convert("RGB")
        stone = tuple(bytes.fromhex(STONE[1:]))
        for centre in [(329, 199), (365, 229), (408, 204), (448, 229),
                       (491, 196), (514, 232), (396, 252), (469, 258)]:
            with self.subTest(centre=centre):
                self.assertEqual(stone, diagram.getpixel(centre))
        self.assertNotEqual(stone, diagram.getpixel((350, 211)))
