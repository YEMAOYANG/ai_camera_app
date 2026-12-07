import unittest

from render_literacy import PINE, RUST, STROKES, TONE_PAIRS, glyph_tile, tone_pairs, writing_grid


def color(hex_value):
    return tuple(bytes.fromhex(hex_value[1:]))


class LiteracyDiagramTests(unittest.TestCase):
    def test_textbook_tone_pairs_and_clear_two_marks_per_card(self):
        self.assertEqual(TONE_PAIRS, (("dɑ̌", "dɑ̀"), ("mō", "mǒ"), ("bí", "bǐ"), ("pǔ", "pù")))
        image = tone_pairs()
        for y in (54, 241):
            for x in (35, 224, 385, 574):
                with self.subTest(tile=(x, y)):
                    self.assertIn(color(PINE), image.crop((x, y, x + 100, y + 110)).get_flattened_data())

    def test_nine_changes_color_after_the_first_stroke(self):
        diagram = writing_grid()
        self.assertEqual(tuple(map(len, STROKES.values())), (2, 4))
        self.assertEqual(diagram.getpixel((222, 51)), color(RUST))
        self.assertEqual(diagram.getpixel((371, 51)), color(PINE))

    def test_b_and_d_bowls_project_to_opposite_sides(self):
        for letter, outside, inside in (("b", 74, 211), ("d", 225, 87)):
            with self.subTest(letter=letter):
                image = glyph_tile(letter)
                self.assertNotEqual(image.getpixel((outside, 169)), color(PINE))
                self.assertEqual(image.getpixel((inside, 169)), color(PINE))


if __name__ == "__main__":
    unittest.main()
