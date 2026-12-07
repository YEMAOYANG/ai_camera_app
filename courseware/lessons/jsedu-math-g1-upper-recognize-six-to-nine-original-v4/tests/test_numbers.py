"""Check current exact counts, handwriting direction and game configuration."""

import importlib.util
import json
import unittest
from itertools import product
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location('six_nine_diagrams', ROOT / 'render_diagrams.py')
DIAGRAMS = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(DIAGRAMS)


def config(name):
    text = (ROOT / 'pages' / (name+'.js')).read_text()
    return json.loads(text.split('const config = ',1)[1].split(';\nconst board',1)[0])


class NumberLessonTests(unittest.TestCase):
    def test_each_frozen_point_target_contains_its_actual_number(self):
        for n in range(6,10):
            with Image.open(ROOT / 'assets' / f'target-{n}.png') as target:
                actual=sum(target.getpixel((25+i%5*36,38+i//5*42)) != (249,239,219) for i in range(10))
                self.assertEqual(actual,n)

    def test_all_orchard_batches_fit_real_baskets(self):
        for level in config('split-orchard')['levels']:
            sizes=[n for n,_ in level['batches']]
            left,right=level['capacity']
            self.assertEqual(sum(sizes),left+right)
            possible={sum(n*x for n,x in zip(sizes,assignment,strict=True))
                      for assignment in product((0,1),repeat=len(sizes))}
            self.assertIn(left,possible)

    def test_known_heading_of_model_strokes(self):
        six,seven=[DIAGRAMS.STROKES[n] for n in (6,7)]
        self.assertLess(six[1][0],six[0][0])
        self.assertGreater(six[1][1],six[0][1])
        self.assertGreater(seven[1][0],seven[0][0])
        self.assertEqual(seven[1][1],seven[0][1])
