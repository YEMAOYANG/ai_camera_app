import importlib.util
import json
from pathlib import Path
import shutil
import tempfile
import unittest

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location('retelling_diagrams', ROOT / 'diagrams.py')
DIAGRAMS = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(DIAGRAMS)


class RetellingPictureTests(unittest.TestCase):
    def test_four_fields_and_exact_afternoon_three_clock_survive_source_render(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'assets').mkdir()
            shutil.copy2(ROOT / 'diagrams.py', root / 'diagrams.py')
            for name in ['dock-date', 'big-tree', 'exchange-paper']:
                shutil.copy2(ROOT / 'assets' / (name + '.png'), root / 'assets' / (name + '.png'))
            manifest = DIAGRAMS.render_retelling_example(root)
            self.assertEqual(manifest['assets'][0]['authoredScenario']['time'], '下午三点')
            with Image.open(root / 'assets/retelling-example-board.png') as picture:
                self.assertEqual(picture.size, (468, 412))
                # Minute hand points up, hour hand points right. These points
                # would not be covered by an eight-o'clock or nine-o'clock hand.
                for point in [(344, 65), (372, 105)]:
                    red, green, blue = picture.getpixel(point)[:3]
                    self.assertLess(red, 90)
                    self.assertGreater(green, red)
                colors = picture.crop((375, 35, 410, 75)).getdata()
                self.assertTrue(any(r > 190 and 90 < g < 190 and b < 120 for r, g, b, *_ in colors))
                for box in [(30, 25, 215, 185), (30, 225, 215, 385), (255, 225, 440, 385)]:
                    self.assertGreater(len(set(picture.crop(box).getdata())), 100)
            saved = json.loads((root / 'asset-sources-target-v5.json').read_text())
            self.assertEqual(saved, manifest)


if __name__ == '__main__':
    unittest.main()
