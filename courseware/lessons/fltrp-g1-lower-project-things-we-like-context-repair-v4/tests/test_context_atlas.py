"""Bind each teaching target to its selected original-atlas crop."""
import json
import runpy
from pathlib import Path
import unittest
from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parents[1]
LESSON = json.loads((ROOT / 'lesson.json').read_bytes())
SCENES = {s['key']: s for s in LESSON['scenes']}


class ContextAtlasTests(unittest.TestCase):
    def test_selected_images_are_exact_crops_of_the_preserved_generated_atlas(self):
        plan = json.loads((ROOT / 'art-source/context-repair-plan.json').read_bytes())
        with Image.open(ROOT / 'art-source/context-repair-atlas-v1.png') as atlas:
            for key, (x, y, w, h) in plan['batch']['actualCropXYWH'].items():
                with self.subTest(image=key), Image.open(ROOT / 'assets' / (key+'.png')) as selected:
                    self.assertEqual(selected.size, (w, h))
                    self.assertIsNone(ImageChops.difference(selected, atlas.crop((x,y,x+w,y+h))).getbbox())

    def test_one_teacher_demonstrates_each_separately_pointed_picture(self):
        scene = SCENES['my-likes']
        self.assertEqual(scene['template'], 'two-columns')
        self.assertIn('老师', scene['data']['left']['heading'])
        self.assertIn('老师', scene['data']['right']['heading'])
        target = None; speakers = []
        for beat in scene['script']:
            target = beat.get('spotlight', target)
            if beat.get('say') == 'I like kites.':
                speakers.append(target)
                self.assertNotIn('by', beat)
        self.assertEqual(speakers, ['left-picture', 'right-picture'])
        self.assertEqual(scene['data']['left_picture'], 'my-likes-speaker-one-context-v4')
        self.assertEqual(scene['data']['right_picture'], 'my-likes-speaker-two-context-v4')

    def test_the_two_pointing_gestures_and_negative_box_have_distinct_real_targets(self):
        scene = SCENES['show-the-drawing']
        self.assertNotEqual(scene['data']['left_picture'], scene['data']['right_picture'])
        listening = SCENES['listen-to-the-reply']['script']
        negative = next(i for i,b in enumerate(listening) if b.get('say','').startswith('听到否定回答'))
        self.assertEqual(listening[negative-1], {'spotlight':'right-picture-detail'})

    def test_both_liked_colours_are_heard_before_the_favourite_is_selected(self):
        script = SCENES['favourite-colour']['script']
        target = None; heard = []
        for beat in script:
            target = beat.get('spotlight', target)
            if beat.get('say') in ('I like red.', 'I like yellow.', 'Yellow is my favourite colour.'):
                heard.append((beat['say'], target))
        self.assertEqual(heard, [
            ('I like red.', 'right-picture'),
            ('I like yellow.', 'right-picture-detail'),
            ('Yellow is my favourite colour.', 'right-picture-detail'),
        ])
        source = runpy.run_path(str(ROOT / 'art-source/visual-symbols.py'))
        for key, color in [('likes-red-card', source['RED']), ('likes-yellow-card', source['YELLOW'])]:
            with Image.open(ROOT / 'assets' / (key+'.png')) as actual:
                self.assertIsNone(ImageChops.difference(actual, source['liked_colour'](color)).getbbox())


if __name__ == '__main__':
    unittest.main()
