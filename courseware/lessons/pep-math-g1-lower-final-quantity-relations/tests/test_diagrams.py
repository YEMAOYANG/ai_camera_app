import importlib.util
from pathlib import Path
import unittest


SOURCE=Path(__file__).resolve().parents[1]/'diagrams.py'
SPEC=importlib.util.spec_from_file_location('quantity_diagrams',SOURCE)
ART=importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(ART)


class QuantityDiagramsTest(unittest.TestCase):
    def test_comparison_keeps_the_unknown_in_three_distinct_places(self):
        cards=[ART.comparison(32,14,target) for target in ('large','small','gap')]
        self.assertEqual(len({image.tobytes() for image in cards}),3)
        self.assertTrue(all(image.size==(800,420) for image in cards))
        icons=[ART.comparison_token(target) for target in ('large','small','gap')]
        self.assertEqual(len({image.tobytes() for image in icons}),3)
        self.assertTrue(all(image.size==(224,224) for image in icons))

    def test_price_rules_include_equal_above_and_below_the_threshold(self):
        equal=ART.shop(18,22,40,6)
        above=ART.shop(23,24,40,6)
        below=ART.shop(17,21,40,6)
        self.assertEqual(len({im.tobytes() for im in (equal,above,below)}),3)
        self.assertNotEqual(ART.number_token(8).tobytes(),ART.number_token(12).tobytes())

    def test_quiz_checks_use_new_values_and_distinct_option_images(self):
        images=ART.images()
        for number in range(1,7):
            choices=[images[f'quiz-{number}-{letter}'] for letter in 'abc']
            self.assertEqual(len({image.tobytes() for image in choices}),3)


if __name__=='__main__':
    unittest.main()
