import importlib.util
from pathlib import Path
import unittest


SOURCE = Path(__file__).resolve().parents[1] / "diagrams.py"
SPEC = importlib.util.spec_from_file_location("ri_yue_shan_chuan_diagrams", SOURCE)
diagrams = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(diagrams)


class StrokeProgressionTests(unittest.TestCase):
    def test_target_textbook_stroke_counts_and_final_cells(self):
        self.assertEqual({char: len(strokes) for char, strokes in diagrams.STROKES.items()},
                         {"日": 4, "田": 5, "火": 4, "禾": 5})
        for chars in ("日田", "火禾"):
            bitmap = diagrams.draw_progression(chars)
            for row, char in enumerate(chars):
                for step in range(len(diagrams.STROKES[char])):
                    cell = bitmap.crop((65 + step * 148, 19 + row * 149,
                                        182 + step * 148, 136 + row * 149))
                    self.assertIn((174, 56, 41), {color for _, color in cell.getcolors()})

    def test_fields_look_different_at_final_stroke(self):
        picture = diagrams.draw_progression("日田")
        self.assertNotEqual(picture.crop((509, 19, 626, 136)).tobytes(),
                            picture.crop((657, 168, 774, 285)).tobytes())


if __name__ == "__main__":
    unittest.main()
