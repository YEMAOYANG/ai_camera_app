import importlib.util
import json
from pathlib import Path
import unittest

from PIL import ImageChops


ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location('wave_visuals', ROOT / 'visuals.py')
VISUALS = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(VISUALS)


class WavesTeachingEvidence(unittest.TestCase):
    def test_one_open_slot_and_filled_slots_are_visibly_distinct(self):
        frames = VISUALS.shots(ROOT)
        left, top, right, bottom = VISUALS.SLOTS[1]
        center = ((left + right) // 2, (top + bottom) // 2)
        for name in ('basket', 'box'):
            with self.subTest(tray=name):
                room = frames[f'{name}-room-v5'][0]
                full = frames[f'{name}-full-v5'][0]
                self.assertEqual(room.getpixel(center), (228, 188, 120))
                self.assertNotEqual(full.getpixel(center), room.getpixel(center))

    def test_outside_shell_is_the_same_size_as_shell_in_the_first_slot(self):
        picture = VISUALS.shots(ROOT)['gift-capacity-v5'][0]

        def inner(rect):
            left, top, right, bottom = rect
            return picture.crop((left + 12, top + 12, right - 12, bottom - 12))

        self.assertIsNone(ImageChops.difference(inner(VISUALS.SLOTS[0]), inner(VISUALS.EXTRA)).getbbox())

    def test_games_wait_for_the_first_visible_result_before_explaining_it(self):
        document = json.loads((ROOT / 'lesson.json').read_bytes())
        games = [scene for scene in document['scenes'] if scene['type'] == 'interactive']
        self.assertEqual([scene['key'] for scene in games], ['shore-route', 'capacity-depot'])
        for scene in games:
            with self.subTest(game=scene['key']):
                opening = scene['script'][0]
                release = scene['script'][8]
                self.assertEqual(opening['setState'], {'demo': True, 'pause': True, 'level': 1})
                self.assertEqual(release, {'setState': {'pause': False}, 'waitForDemoResult': True})
                self.assertIn('say', scene['script'][9])
                self.assertEqual(scene['script'][11]['setState'], {'demo': False, 'pause': False, 'level': 1})


if __name__ == '__main__':
    unittest.main()
