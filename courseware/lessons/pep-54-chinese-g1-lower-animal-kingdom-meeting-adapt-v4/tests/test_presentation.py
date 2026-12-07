import json
from pathlib import Path
import unittest

from PIL import Image
from courseware.kit import slides


ROOT = Path(__file__).resolve().parents[1]


class PresentationTests(unittest.TestCase):
    def test_role_spatial_references_and_large_punctuation_match_original_audio(self):
        lesson = json.loads((ROOT / 'lesson.json').read_text())
        role = next(s for s in lesson['scenes'] if s['key'] == 'voices-in-the-forest')
        self.assertTrue(any('下边右边的两个孩子' in beat.get('say', '') for beat in role['script']))
        images = {key: '/media/' + key + '.png' for key in lesson['images']}
        aspects = {}
        for key, spec in lesson['images'].items():
            with Image.open(ROOT / spec['file']) as image:
                aspects[key] = image.width / image.height
        result = slides.render(role['template'], role['data'], image_urls=images, aspects=aspects)
        elements = {e['id']: e for e in result['elements']}
        upper, lower = (elements[result['names'][name]] for name in ('right-picture', 'right-picture-detail'))
        left = elements[result['names']['left-picture']]
        self.assertGreater(lower['top'], upper['top'] + upper['height'])
        self.assertGreater(lower['left'], left['left'] + left['width'])
        for name, text in [('left-body', '呀？'), ('right-body', '哎呀！')]:
            element = elements[result['names'][name]]
            self.assertIn(text, element['content'])
            self.assertGreaterEqual(role['data']['presentation']['text'][name]['fontSize'], 80)
            self.assertLessEqual(slides.text_box(element)[3], element['top'] + element['height'])


if __name__ == '__main__':
    unittest.main()
