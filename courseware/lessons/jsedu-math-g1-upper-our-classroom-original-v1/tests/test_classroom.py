"""Check the real configured directions against each game's cue sequence."""

import json
import re
import unittest
from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]


def config(page):
    code = (ROOT / 'pages' / f'{page}.js').read_text()
    return json.loads(code.split('const config = ', 1)[1].split(';\nK.game', 1)[0])


class ClassroomTests(unittest.TestCase):
    def test_delivery_neighbor_directions_match_each_cue(self):
        game = config('board-delivery')
        self.assertEqual(len(game['levels']), 3)
        for level, cues in zip(game['levels'], game['cues'], strict=True):
            [[pickup, drop]] = level['orders']
            lower, upper = map(dict, (level['pickup'], level['drop']))
            expected = []
            for labels, target, verb in ((lower, pickup, 'take'), (upper, drop, 'send')):
                delta = labels[target] - labels['clock']
                self.assertIn(delta, (-1, 1))
                expected.append(f'{verb}-' + ('left' if delta == -1 else 'right'))
            self.assertEqual(cues['steps'], expected)
            self.assertEqual(cues['goal'], expected[0])

    def test_marble_targets_give_one_picture_per_cue(self):
        game = config('wall-bay')
        self.assertEqual(len(game['levels']), 3)
        for level, cues in zip(game['levels'], game['cues'], strict=True):
            self.assertEqual(level['queue'], cues['steps'])
            self.assertEqual(cues['goal'], cues['steps'][0])
            self.assertEqual(len({target['value'] for target in level['targets']}), 3)
            self.assertGreaterEqual(level['targetWidth'] * 212 / 1280, 32)
        for name in ('above','below','level'):
            with Image.open(ROOT / 'assets' / f'relation-{name}.png') as picture:
                self.assertGreater(picture.width, picture.height)

    def test_teacher_cues_and_assets_refer_to_local_source(self):
        source = json.loads((ROOT / 'lesson.json').read_text())
        for scene in source['scenes']:
            if scene['type'] != 'interactive':
                continue
            ids = {f"{scene['key']}-{i}" for i, action in enumerate(scene['script'], 1) if 'say' in action}
            self.assertTrue(set(scene['gameAudio'].values()) <= ids)
            script = (ROOT / 'pages' / f"{scene['page']}.js").read_text()
            for image in re.findall(r'__IMG:([^_]+)__', script):
                self.assertIn(image, source['images'])
