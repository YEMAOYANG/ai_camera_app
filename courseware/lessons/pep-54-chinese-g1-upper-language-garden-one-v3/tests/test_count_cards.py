import importlib.util
from pathlib import Path
import unittest

from PIL import Image


SOURCE = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("garden_diagrams", SOURCE / "art/render_diagrams.py")
DIAGRAMS = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(DIAGRAMS)


def ink_components(image):
    ink = {(x, y) for y in range(image.height) for x in range(image.width)
           if image.getpixel((x, y))[0] < 160}
    while ink:
        component = {ink.pop()}
        pending = list(component)
        while pending:
            x, y = pending.pop()
            for point in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if point in ink:
                    ink.remove(point)
                    component.add(point)
                    pending.append(point)
        yield component


class CountCardsTest(unittest.TestCase):
    def test_saved_cards_keep_exact_separate_counts_at_student_projection(self):
        for count in range(6, 11):
            with self.subTest(count=count):
                with Image.open(SOURCE / f"assets/snow-{count}.png") as saved:
                    self.assertEqual(saved.tobytes(), DIAGRAMS.board_snow_card(count).tobytes())
                    token_width = 83
                    student_scale = 300 / 720
                    width = round(token_width * student_scale)
                    height = round(width * saved.height / saved.width)
                    projected = saved.resize((width, height), Image.Resampling.BILINEAR)
                    self.assertEqual(len(list(ink_components(projected))), count)
