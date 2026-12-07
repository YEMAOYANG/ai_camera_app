import importlib.util
from pathlib import Path
import unittest

SOURCE = Path(__file__).resolve().parents[1] / 'diagrams.py'
SPEC = importlib.util.spec_from_file_location('gudong_display_diagrams', SOURCE)
ART = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(ART)


class DisplayDiagramTests(unittest.TestCase):
    def test_big_examples_keep_complete_standard_characters_and_identify_only_real_strokes(self):
        for chars in ART.BOARDS.values():
            image = ART.display_writing_board(chars)
            self.assertEqual(image.size, (960, 340) if chars == ('象',) else (760, 400))
            pixels = list(image.getdata())
            self.assertGreater(pixels.count((40, 73, 60)), 1000)
            self.assertGreater(pixels.count((183, 79, 46)), 1000)
        for char, focus in ART.DISPLAY_FOCUS.items():
            self.assertTrue(all(0 <= index < len(ART.STROKES[char]) for index in focus))
        with self.assertRaises(ValueError):
            ART.focused_glyph(ART.ImageDraw.Draw(ART.Image.new('RGB',(100,100))),
                              '为', (4,), 0, 0, 80)

    def test_the_original_per_stroke_and_quiz_drawings_remain_available(self):
        self.assertEqual(ART.writing_board(('象',)).size, (750, 265))
        self.assertEqual(ART.last_dot_card('quiz-6-c').size, (300, 300))
        self.assertEqual(''.join(str(kind) for kind,_ in ART.STROKES['象']), '35251353334')


if __name__ == '__main__':
    unittest.main()
