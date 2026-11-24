import importlib.util
from pathlib import Path
import unittest

from PIL import Image


LESSON = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("shadow_diagrams", LESSON / "diagrams.py")
diagrams = importlib.util.module_from_spec(spec)
spec.loader.exec_module(diagrams)


class ShadowDiagramsTest(unittest.TestCase):
    def test_paper_figure_turn_moves_its_left_side_to_the_top(self):
        self.assertEqual(diagrams.offset("front", "up"), (0, -1))
        self.assertEqual(diagrams.offset("front", "right"), (1, 0))
        self.assertEqual(diagrams.offset("left", "right"), (0, -1))
        self.assertEqual(diagrams.offset("right", "right"), (0, 1))

    def test_written_forms_keep_the_verified_number_of_strokes(self):
        self.assertEqual([len(diagrams.STROKES[glyph]) for glyph in "左右在我"], [5, 5, 6, 7])
        start, *_, hook_base, hook_tip = diagrams.STROKES["我"][4]
        self.assertGreater(hook_base[0], start[0])
        self.assertGreater(hook_base[1], start[1])
        self.assertLess(hook_tip[1], hook_base[1])

    def test_quiz_uses_three_distinct_highlights_on_the_same_character(self):
        for name, stroke in zip("abc", (1, 3, 5)):
            with Image.open(LESSON / "assets" / ("stroke-choice-" + name + ".png")) as saved:
                self.assertEqual(saved.tobytes(), diagrams.write_choice(stroke).tobytes())

    def test_left_lamp_question_keeps_the_lamp_fixed_and_marks_the_right_shadow(self):
        size = (0, 171, 420, 290)
        with Image.open(LESSON / "assets/lamp-choice-a.png") as middle:
            scene = middle.crop(size).tobytes()
            self.assertNotEqual(middle.getpixel((91, 254)), middle.getpixel((329, 254)))
        for option, shadow_x in zip("abc", (210, 118, 302)):
            with Image.open(LESSON / "assets" / ("lamp-choice-" + option + ".png")) as saved:
                self.assertEqual(saved.crop(size).tobytes(), scene)
                self.assertEqual(saved.getpixel((shadow_x, 96)), (35, 63, 53, 255))

    def test_left_torch_rays_reach_both_sides_of_the_right_hand_shadow(self):
        with Image.open(LESSON / "assets/lamp-choice-a.png") as example:
            self.assertEqual(example.getpixel((268, 109)), (187, 116, 47, 255))
            self.assertEqual(example.getpixel((335, 109)), (187, 116, 47, 255))
            self.assertEqual(example.getpixel((302, 109)), (255, 245, 220, 255))

    def test_paper_actor_turn_keeps_its_front_marker_aligned_with_the_door(self):
        actor = diagrams.paper_actor()
        self.assertEqual(actor.getpixel((56, 5)), (225, 172, 112, 255))
        self.assertEqual(actor.getpixel((56, 81)), (255, 245, 220, 255))
        for heading, key, direction, item in (
            ("up", "front-choice-c", "back", "bell"),
            ("right", "left-choice-b", "right", "leaf"),
        ):
            with Image.open(LESSON / "assets" / (item + ".png")) as sprite:
                expected = diagrams.room_diagram(actor, sprite.convert("RGBA"), direction, heading)
            with Image.open(LESSON / "assets" / (key + ".png")) as saved:
                self.assertEqual(saved.tobytes(), expected.tobytes())
