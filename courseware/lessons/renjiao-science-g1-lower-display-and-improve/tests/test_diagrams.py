"""Guard the equal-load comparison used by the observation card."""
import unittest

from diagrams.render import GREEN, INK, PENCIL, TAPE, home_layout, side, top


def rgb(color):
    return tuple(bytes.fromhex(color[1:]))


class ExactDiagramsTest(unittest.TestCase):
    def test_top_views_show_the_same_one_ruler_and_two_pencils(self):
        for wide in (False, True):
            with self.subTest(wide=wide):
                image = top(wide)
                self.assertEqual(image.getpixel((290, 184)), rgb(GREEN))
                self.assertEqual(image.getpixel((333, 217)), rgb(PENCIL[0]))
                self.assertEqual(image.getpixel((374, 217)), rgb(PENCIL[1]))
                self.assertEqual(image.getpixel((190, 180)) == rgb(TAPE), wide)

    def test_side_view_after_shows_a_wide_base_touching_the_desk(self):
        before, after = side(False), side(True)
        self.assertEqual(after.getpixel((190, 319)), rgb(TAPE))
        self.assertNotEqual(before.getpixel((190, 319)), rgb(TAPE))
        self.assertEqual(after.getpixel((320, 332)), rgb(INK))

    def test_revised_home_divider_moves_toward_spool(self):
        self.assertEqual(home_layout(False).getpixel((326, 100)), rgb(INK))
        self.assertEqual(home_layout(True).getpixel((407, 100)), rgb(INK))


if __name__ == "__main__":
    unittest.main()
