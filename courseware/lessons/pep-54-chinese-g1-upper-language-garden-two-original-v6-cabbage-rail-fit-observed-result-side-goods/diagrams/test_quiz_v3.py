import unittest

from render_quiz_v3 import SEED, paint_card, plant_seed, seed_box


def rgb(value):
    return tuple(bytes.fromhex(value[1:]))


class QuizIllustrationTest(unittest.TestCase):
    def test_paper_with_painted_flower_has_a_separate_palette_and_brush(self):
        image = paint_card()
        self.assertEqual(image.getpixel((369, 182)), rgb("#234f41"))
        self.assertEqual(image.getpixel((378, 309)), rgb("#ad6376"))
        self.assertNotEqual(image.getpixel((35, 120)), image.getpixel((52, 82)))

    def test_round_seed_cues_match_in_the_box_and_in_the_soil(self):
        for image, center in [(seed_box(), (116, 193)), (plant_seed(), (165, 261))]:
            with self.subTest(center=center):
                x, y = center
                self.assertEqual(image.getpixel(center), rgb(SEED))
                self.assertEqual(image.getpixel((x + 3, y + 3)), rgb(SEED))
                self.assertNotEqual(image.getpixel((x + 13, y)), rgb(SEED))
                self.assertNotEqual(image.getpixel((x, y + 13)), rgb(SEED))
