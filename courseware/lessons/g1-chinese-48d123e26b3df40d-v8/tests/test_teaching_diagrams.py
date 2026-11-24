import json
from pathlib import Path
import sys
import unittest

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import teaching_diagrams


class TeachingDiagramsTest(unittest.TestCase):
    def test_dictionary_steps_focus_the_card_before_it_is_explained(self):
        lesson = json.loads((ROOT / 'lesson.json').read_text())
        scenes = {scene['key']: scene for scene in lesson['scenes']}
        expected = {
            'p12': ['left-picture', 'right-picture', 'right-picture-detail'],
            'p13': ['left-picture', 'right-picture', 'right-picture-detail'],
            'p13-body': ['left-picture', 'right-picture', 'right-body'],
            'p13-transfer': ['left-picture', 'right-picture', 'right-picture-detail'],
        }
        for key, target in expected.items():
            script = scenes[key]['script']
            self.assertEqual([beat['spotlight'] for beat in script if 'spotlight' in beat], target)
            for index, beat in enumerate(script):
                if 'spotlight' in beat:
                    self.assertIn('say', script[index + 1])
        initial = ' '.join(beat.get('say', '') for beat in scenes['p12']['script'])
        self.assertIn('资的拼音也用红框里这个字母打头', initial)
        self.assertIn('字母表最后一个', initial)

    def test_pair_and_index_cards_fit_their_slide_boxes(self):
        for name, image in teaching_diagrams.images().items():
            with Image.open(ROOT / 'assets' / f'v6-{name}.png') as stored:
                self.assertEqual(image.size, stored.size, name)
                self.assertEqual(image.tobytes(), stored.tobytes(), name)
            paper = image.getpixel((0, 0))
            self.assertTrue(all(image.getpixel((x, 0)) == paper for x in range(image.width)), name)

    def test_cutouts_keep_the_sprite_frame_origin_and_an_opaque_subject(self):
        for name, paper in teaching_diagrams.SPRITE_PAPER.items():
            new = teaching_diagrams.sprite_without_paper(name, paper)
            with Image.open(ROOT / 'assets' / f'modern-{name}.png') as original:
                self.assertEqual(new.size, original.size)
            with Image.open(ROOT / 'assets' / f'v8-{name}.png') as stored:
                self.assertEqual(new.tobytes(), stored.tobytes(), name)
            extrema = new.getchannel('A').getextrema()
            self.assertEqual(extrema, (0, 255), name)
            for x, y in ((0, 0), (new.width - 1, 0), (0, new.height - 1), (new.width - 1, new.height - 1)):
                self.assertEqual(new.getpixel((x, y))[3], 0, name)


if __name__ == '__main__':
    unittest.main()
