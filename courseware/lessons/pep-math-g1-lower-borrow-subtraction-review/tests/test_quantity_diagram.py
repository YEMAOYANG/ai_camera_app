"""The question must show the relevant quantities, never answer-shaped holes."""
from pathlib import Path
import subprocess
import unittest
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]

class PlantQuestionDiagramTest(unittest.TestCase):
    def test_all_seventeen_plants_and_four_unrelated_scissors_are_visible(self):
        svg = subprocess.check_output(['node', str(ROOT / 'art-source/fourth-version-plants.mjs'), '--svg'], text=True)
        tree = ET.fromstring(svg)
        images = tree.findall('{http://www.w3.org/2000/svg}image')
        plants = [x for x in images if x.get('data-kind') == 'one-potted-plant']
        scissors = [x for x in images if x.get('data-kind') == 'one-scissors']
        self.assertEqual(len(plants), 17)
        self.assertEqual(sum(float(x.get('x')) < 300 for x in plants), 8)
        self.assertEqual(len(scissors), 4)
        for image in images:
            self.assertLessEqual(float(image.get('x')) + float(image.get('width')), 700)
            self.assertLessEqual(float(image.get('y')) + float(image.get('height')), 340)
        # Only the background and two beds are rectangles, not nine empty cells.
        self.assertEqual(len(tree.findall('{http://www.w3.org/2000/svg}rect')), 3)
