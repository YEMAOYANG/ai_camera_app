import itertools
import json
from pathlib import Path
import re
import unittest


SOURCE = Path(__file__).resolve().parents[1]


def game_config(name):
    code = (SOURCE / 'pages' / f'{name}.js').read_text()
    return json.loads(code.split('const config = ', 1)[1].split(';\nconst board', 1)[0])


class ArithmeticBindingTest(unittest.TestCase):
    def setUp(self):
        self.lesson = json.loads((SOURCE / 'lesson.json').read_bytes())
        self.pages = {page['key']: page for page in self.lesson['scenes']}
        self.zh = '零一二三四五六七八九'

    def cue(self, page, name):
        scene = self.pages[page]
        index = int(scene['gameAudio'][name].rsplit('-', 1)[1])
        return scene['script'][index - 1]['say']

    def test_spoken_subtraction_has_one_actual_target(self):
        game = game_config('remainder-targets')
        for level, cues in zip(game['levels'], game['cues'], strict=True):
            self.assertEqual(level['queue'], cues['steps'])
            for cue, target in level['pairs']:
                msg = self.cue('p14', cue)
                known = re.match(r'原来有(.)枚，拿走(.)枚。', msg)
                self.assertIsNotNone(known)
                total, removed = (self.zh.index(n) for n in known.groups())
                self.assertEqual(target, total - removed)
                self.assertEqual(1, sum(t['value'] == target for t in level['targets']))

    def test_every_orchard_round_can_fill_both_spoken_capacities(self):
        game = game_config('add-orchard')
        sums = []
        for level, cues in zip(game['levels'], game['cues'], strict=True):
            left, right = level['capacity']
            msg = self.cue('p15', cues['goal'])
            known = re.match(r'左篮装(.)颗，右篮装(.)颗。', msg)
            self.assertEqual((left, right), tuple(self.zh.index(n) for n in known.groups()))
            batches = [amount for amount, _ in level['batches']]
            self.assertEqual(left + right, sum(batches))
            sums.append(sum(batches))
            self.assertTrue(any(sum(a for a, side in zip(batches, allocation) if side == 0) == left
                                for allocation in itertools.product((0, 1), repeat=len(batches))))
        self.assertEqual([6, 7, 8, 9], sums)

    def test_quiz_all_images_declared_and_distinct(self):
        for item in self.pages['quiz']['questions']:
            options = [choice['visual']['image'] for choice in item['options'].values()]
            self.assertEqual(3, len(set(options)))
            self.assertTrue(all(name in self.lesson['images'] for name in [item['visual']['image'], *options]))
