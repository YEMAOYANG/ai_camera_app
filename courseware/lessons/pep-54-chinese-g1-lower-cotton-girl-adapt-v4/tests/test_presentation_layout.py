import json
from pathlib import Path
import unittest

from PIL import Image
from courseware.kit.slides import render

SOURCE = Path(__file__).resolve().parents[1]
LESSON = json.loads((SOURCE / 'lesson.json').read_text())
PARENT = json.loads((SOURCE.parent / 'pep-54-chinese-g1-lower-cotton-girl-adapt-v1/lesson.json').read_text())


class PresentationLayoutTests(unittest.TestCase):
    def setUp(self):
        self.urls = {k: v['file'] for k, v in LESSON['images'].items()}
        self.aspects = {}
        for key, spec in LESSON['images'].items():
            with Image.open(SOURCE / spec['file']) as image:
                self.aspects[key] = image.width / image.height

    def test_all_ordinary_slides_use_the_public_layout_and_keep_full_image_aspect(self):
        for scene in LESSON['scenes']:
            if scene['type'] != 'slide':
                continue
            result = render(scene['template'], scene['data'], image_urls=self.urls, aspects=self.aspects)
            for element in result['elements']:
                if element['type'] == 'image':
                    key = next(k for k, url in self.urls.items() if url == element['src'])
                    self.assertAlmostEqual(element['width'] / element['height'], self.aspects[key])
            targets = {action['spotlight'] for action in scene['script'] if 'spotlight' in action}
            self.assertTrue(targets <= result['names'].keys())

    def test_primary_character_targets_are_large_and_the_original_pinyin_stays_visible(self):
        for scene in LESSON['scenes']:
            if scene['key'] not in ('looking-at-cotton', 'who-can-help', 'swallow-in-the-sky'):
                continue
            old = next(x for x in PARENT['scenes'] if x['key'] == scene['key'])
            for point in old['data']['points']:
                for word in point.split():
                    if any('a' <= c.lower() <= 'z' for c in word):
                        self.assertIn(word, scene['data']['title'])
            for number, point in enumerate(scene['data']['points'], 1):
                if len(point) == 1:
                    self.assertEqual(scene['data']['presentation']['text'][f'point-{number}']['fontSize'], 140)

    def test_stroke_boards_are_original_complete_images_with_more_picture_area(self):
        for scene in LESSON['scenes']:
            if not scene['key'].startswith('write-'):
                continue
            old = next(x for x in PARENT['scenes'] if x['key'] == scene['key'])
            self.assertEqual(scene['data']['picture'], old['data']['picture'])
            self.assertEqual(scene['script'], old['script'])
            self.assertEqual(scene['data']['presentation']['pictures']['picture']['box'], [20, 102, 960, 350])


if __name__ == '__main__':
    unittest.main()
