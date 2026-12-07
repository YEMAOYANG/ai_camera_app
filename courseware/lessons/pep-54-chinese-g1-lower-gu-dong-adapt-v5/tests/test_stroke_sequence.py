import importlib.util
from pathlib import Path
import unittest

SOURCE = Path(__file__).resolve().parents[1]/'diagrams.py'
SPEC = importlib.util.spec_from_file_location('gudong_stroke_sequence',SOURCE)
ART = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(ART)


class StrokeSequenceTests(unittest.TestCase):
    def test_all_seven_standard_characters_have_every_prefix_once_in_true_order(self):
        by_char = {}
        for _,(char,groups) in ART.SEQUENCE_GROUPS.items():
            for group in groups:
                by_char.setdefault(char,[]).extend(group)
                self.assertTrue(1 <= len(group) <= 3)
        self.assertEqual(set(by_char),set(ART.STROKES))
        for char,prefixes in by_char.items():
            self.assertEqual(prefixes,list(range(1,len(ART.STROKES[char])+1)))

    def test_current_stroke_is_red_with_earlier_ink_and_future_tracing_separate(self):
        for char in ART.STROKES:
            for count in range(1,len(ART.STROKES[char])+1):
                image=ART.sequence_group(char,(count,))
                colors={color:number for number,color in image.getcolors(image.width*image.height)}
                self.assertGreater(colors.get((183,79,46),0),50)
                if count==1:
                    self.assertEqual(colors.get((40,73,60),0),0)
                else:
                    self.assertGreater(colors.get((40,73,60),0),50)
                if count==len(ART.STROKES[char]):
                    self.assertEqual(colors.get((210,208,197),0),0)
        for invalid in (0,12,True):
            with self.assertRaises(ValueError):
                ART.sequence_group('象',(invalid,))
        for invalid in ((1,3),(2,1)):
            with self.assertRaises(ValueError):
                ART.sequence_group('为',invalid)


if __name__=='__main__':
    unittest.main()
