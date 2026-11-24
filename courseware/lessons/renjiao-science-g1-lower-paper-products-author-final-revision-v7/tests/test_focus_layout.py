"""Original-pixel provenance and unchanged-narration boundaries."""
import importlib.util
import json
from pathlib import Path
import unittest
from PIL import Image

ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('focus_layout',ROOT/'diagrams/focus_layout.py')
layout=importlib.util.module_from_spec(spec)
spec.loader.exec_module(layout)


class FocusLayoutTests(unittest.TestCase):
    def test_small_original_samples_fill_their_picture_regions_without_distortion(self):
        _, intro = layout.render_panel(ROOT/'assets', 'paper-intro-wide')
        for paper in intro[1:]:
            with self.subTest(paper=paper['crop']):
                x, y, width, height = paper['placed']
                self.assertGreaterEqual(width, 170)
                self.assertGreaterEqual(height, 390)
                source = paper['crop']
                self.assertAlmostEqual(width / height,
                    (source[2] - source[0]) / (source[3] - source[1]), delta=.004)
        _, methods = layout.render_panel(ROOT/'assets', 'paper-methods-wide')
        self.assertGreaterEqual(methods[-1]['placed'][2], 640)
        self.assertGreaterEqual(methods[-1]['placed'][3], 400)
        _, water = layout.render_panel(ROOT/'assets', 'paper-water-wide')
        for marker in water[1:]:
            self.assertGreaterEqual(marker['placed'][2], 130)
            self.assertGreaterEqual(marker['placed'][3], 170)

    def test_individual_details_are_exact_integer_crops_of_registered_original_pixels(self):
        for source,box in layout.DETAILS.items():
            with self.subTest(source=source),Image.open(ROOT/'assets'/(source+'.png')) as original:
                self.assertTrue(0<=box[0]<box[2]<=original.width)
                self.assertTrue(0<=box[1]<box[3]<=original.height)
                with Image.open(ROOT/'assets'/(source+'-detail.png')) as shown:
                    self.assertEqual(shown.mode,original.mode)
                    self.assertEqual(shown.tobytes(),original.crop(box).tobytes())

    def test_compositions_reproduce_their_declared_original_crop_reflow(self):
        for key in layout.PANELS:
            generated,_=layout.render_panel(ROOT/'assets',key)
            with Image.open(ROOT/'assets'/(key+'.png')) as shown:
                self.assertEqual(shown.size,(1000,440))
                self.assertEqual(shown.tobytes(),generated.tobytes())

    def test_ten_complete_teaching_frames_keep_all_original_narration_in_order(self):
        current=json.loads((ROOT/'lesson.json').read_bytes())
        prior=json.loads((ROOT.with_name('renjiao-science-g1-lower-paper-products-author-final-revision-v5')/'lesson.json').read_bytes())
        speeches=lambda value:[(s['key'],i,a['say']) for s in value['scenes']
            for i,a in enumerate(s.get('script',[]),1) if 'say' in a]
        self.assertEqual(len(current['scenes']),10)
        self.assertEqual(speeches(current),speeches(prior))
        for scene in current['scenes']:
            if scene['type']=='interactive':
                release=next(a for a in scene['script'] if a.get('setState')=={'pause':False})
                self.assertIs(release['waitForDemoResult'],True)


if __name__=='__main__':
    unittest.main()
