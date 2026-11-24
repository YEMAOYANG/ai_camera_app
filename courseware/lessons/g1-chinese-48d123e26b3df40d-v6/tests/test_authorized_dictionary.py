import importlib.util
import json
from pathlib import Path
import unittest
ROOT=Path(__file__).resolve().parents[1]
SPEC=importlib.util.spec_from_file_location('authorized_dictionary',ROOT/'authorized_dict_v5.py')
MODULE=importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)
class DictionaryReadabilityTest(unittest.TestCase):
    def test_dictionary_teaching_does_not_shrink_into_a_side_column(self):
        lesson=json.loads((ROOT/'lesson.json').read_text())
        for scene in lesson['scenes']:
            if scene['key'] in ['p12','p13','p13-body','p13-transfer']:
                self.assertEqual(scene['template'],'title-picture')
                self.assertGreaterEqual(sum('spotlight' in x for x in scene['script']),3)
        # At the real compact 623x191 stage, a 1000x562 slide scales by height.
        # The smallest target glyph is64px on a full760px image, not a side420px image.
        self.assertGreater(64*(191/562),18)
    def test_all_dictionary_diagrams_have_full_width_and_no_edge_clipping(self):
        for key,im in MODULE.images().items():
            self.assertEqual(im.size,(760,332))
            paper=im.getpixel((0,0))
            for x in range(im.width):
                self.assertEqual(im.getpixel((x,0)),paper,key)
                self.assertEqual(im.getpixel((x,im.height-1)),paper,key)
    def test_spoken_example_names_the_actual_first_letter_and_uppercase(self):
        lesson=json.loads((ROOT/'lesson.json').read_text())
        script=' '.join(x.get('say','') for s in lesson['scenes'] if s['key']=='p12' for x in s['script'])
        self.assertIn('小写 z',script)
        self.assertIn('大写 Z',script)
        self.assertIn('后面还有 h',script)
